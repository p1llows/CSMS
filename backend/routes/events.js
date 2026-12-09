const express = require('express');
const db = require('../config/database');
const { authenticateToken, requireAdmin, requireAdminOrFaculty } = require('../middleware/auth');
const { paginationSchema, dateRangeSchema } = require('../utils/validation');
const { logActivity } = require('../utils/activityLogger');
const { resolveTerm, assertActiveTermWrite, getTermById } = require('../utils/termContext');

const router = express.Router();

// Helper to map DB event -> frontend expected shape
function mapEvent(e) {
  const toHHMM = (d) => {
    if (!d) return null;
    if (typeof d === 'string') {
      const match = d.match(/^(\d{2}:\d{2})/);
      if (match) return match[1];
    }
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return String(d).slice(0, 5);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const toYMD = (d) => {
    if (!d) return d;
    if (d instanceof Date) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
    return String(d).slice(0, 10);
  };

  return {
    id: e.id,
    name: e.name,
    type: e.type,
    event_date: toYMD(e.event_date),
    start_time: toHHMM(e.start_time),
    end_time: toHHMM(e.end_time),
    location: e.location || '',
    description: e.description || '',
    penalty_hours: e.penalty_hours ?? 0,
    deduction_hours: e.deduction_hours ?? 0,
    is_mandatory: e.is_mandatory ?? true,
    is_multi_session: e.is_multi_session ?? ((e.type || '').toUpperCase() !== 'FRC'),
    allow_half_credit: Boolean(e.allow_half_credit) && (e.is_multi_session ?? ((e.type || '').toUpperCase() !== 'FRC'))
  };
}

// Get events
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { page, limit } = paginationSchema.parse(req.query);
    const { from, to } = dateRangeSchema.parse(req.query);
    const { type, search } = req.query;
    const { term } = await resolveTerm(req);

    const conditions = ['term_id = $1'];
    const params = [term.id];
    let paramIdx = 2;

    if (type) {
      conditions.push(`type = $${paramIdx++}`);
      params.push(type);
    }

    if (from) {
      conditions.push(`event_date >= $${paramIdx++}`);
      params.push(new Date(from));
    }

    if (to) {
      conditions.push(`event_date <= $${paramIdx++}`);
      params.push(new Date(to));
    }

    if (search) {
      conditions.push(`(name ILIKE $${paramIdx} OR type ILIKE $${paramIdx} OR location ILIKE $${paramIdx})`);
      params.push(`%${search}%`);
      paramIdx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const sql = `
      SELECT * FROM events 
      ${whereClause} 
      ORDER BY event_date DESC 
      LIMIT $${paramIdx++} OFFSET $${paramIdx++}
    `;
    params.push(limit, offset);

    const result = await db.query(sql, params);
    res.json(result.rows.map(mapEvent));
  } catch (error) {
    console.error('Get events error:', error);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

// Delete event (Admin/Faculty)
router.delete('/:id', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    await assertActiveTermWrite(req);
    const { id } = req.params;

    const existingResult = await db.query('SELECT name, type, event_date, created_by, term_id FROM events WHERE id = $1', [Number(id)]);
    const existing = existingResult.rows[0];

    if (!existing) {
      return res.status(404).json({ error: 'Event not found' });
    }
    if (existing.term_id) {
      const evTerm = await getTermById(existing.term_id);
      if (evTerm && !evTerm.is_active) {
        return res.status(403).json({ error: 'Cannot delete events in an archived term' });
      }
    }

    // Faculty can delete only their own events
    if (req.user.role === 'FACULTY' && existing.created_by !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await db.query('DELETE FROM events WHERE id = $1', [Number(id)]);
    logActivity({
      user: req.user,
      action: 'event.delete',
      entityType: 'event',
      entityId: Number(id),
      details: {
        name: existing.name,
        type: existing.type,
        event_date: existing.event_date ? String(existing.event_date).slice(0, 10) : null,
      },
    });
    return res.status(204).send();
  } catch (error) {
    console.error('Delete event error:', error);
    res.status(500).json({ error: 'Failed to delete event' });
  }
});

// Get event by ID
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await db.query('SELECT * FROM events WHERE id = $1', [Number(id)]);
    const event = result.rows[0];

    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    res.json(mapEvent(event));
  } catch (error) {
    console.error('Get event error:', error);
    res.status(500).json({ error: 'Failed to fetch event' });
  }
});

// Create event (Admin/Faculty)
router.post('/', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const activeTerm = await assertActiveTermWrite(req);
    const eventData = req.body;

    const eventDate = eventData.eventDate || eventData.event_date;
    const startTime = eventData.startTime ? (eventData.startTime.length === 5 ? `${eventData.startTime}:00` : eventData.startTime) : null;
    const endTime = eventData.endTime ? (eventData.endTime.length === 5 ? `${eventData.endTime}:00` : eventData.endTime) : null;

    const isMandatory = eventData.isMandatory ?? eventData.is_mandatory ?? true;
    const isFrc = (eventData.type || '').toString().toUpperCase() === 'FRC';
    const isMultiSession = isFrc ? false : Boolean(eventData.isMultiSession ?? eventData.is_multi_session ?? true);
    const allowHalfCredit = isMultiSession && Boolean(eventData.allowHalfCredit ?? eventData.allow_half_credit ?? false);
    const penaltyHours = isMandatory
      ? Math.max(0, Number(eventData.penaltyHours ?? eventData.penalty_hours ?? 0) || 0)
      : 0;
    const deductionHours = !isMandatory
      ? Math.max(0, Number(eventData.deductionHours ?? eventData.deduction_hours ?? 0) || 0)
      : 0;

    const insertSql = `
      INSERT INTO events (name, type, description, event_date, start_time, end_time, location, penalty_hours, deduction_hours, is_mandatory, is_multi_session, allow_half_credit, created_by, term_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *
    `;

    const result = await db.query(insertSql, [
      eventData.name,
      eventData.type,
      eventData.description || null,
      eventDate,
      startTime,
      endTime,
      eventData.location || null,
      penaltyHours,
      deductionHours,
      isMandatory,
      isMultiSession,
      allowHalfCredit,
      req.user.id || null,
      activeTerm.id
    ]);

    const created = mapEvent(result.rows[0]);
    logActivity({
      user: req.user,
      action: 'event.create',
      entityType: 'event',
      entityId: created.id,
      details: { name: created.name, type: created.type, event_date: created.event_date },
    });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create event error:', error);
    res.status(500).json({ error: 'Failed to create event' });
  }
});

// Update event (Admin/Faculty)
router.put('/:id', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    await assertActiveTermWrite(req);
    const { id } = req.params;
    const eventData = req.body;

    if (req.user.role === 'FACULTY') {
      const existingResult = await db.query('SELECT created_by FROM events WHERE id = $1', [Number(id)]);
      const existing = existingResult.rows[0];
      if (!existing) {
        return res.status(404).json({ error: 'Event not found' });
      }
      if (existing.created_by !== req.user.id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const updates = [];
    const params = [];
    let paramIdx = 1;

    if (eventData.name !== undefined) {
      updates.push(`name = $${paramIdx++}`);
      params.push(eventData.name);
    }
    if (eventData.type !== undefined) {
      updates.push(`type = $${paramIdx++}`);
      params.push(eventData.type);
    }
    if (eventData.description !== undefined) {
      updates.push(`description = $${paramIdx++}`);
      params.push(eventData.description);
    }
    const eventDate = eventData.eventDate !== undefined ? eventData.eventDate : eventData.event_date;
    if (eventDate !== undefined) {
      updates.push(`event_date = $${paramIdx++}`);
      params.push(eventDate);
    }
    if (eventData.startTime !== undefined || eventData.start_time !== undefined) {
      const st = eventData.startTime !== undefined ? eventData.startTime : eventData.start_time;
      updates.push(`start_time = $${paramIdx++}`);
      params.push(st ? (st.length === 5 ? `${st}:00` : st) : null);
    }
    if (eventData.endTime !== undefined || eventData.end_time !== undefined) {
      const et = eventData.endTime !== undefined ? eventData.endTime : eventData.end_time;
      updates.push(`end_time = $${paramIdx++}`);
      params.push(et ? (et.length === 5 ? `${et}:00` : et) : null);
    }
    if (eventData.location !== undefined) {
      updates.push(`location = $${paramIdx++}`);
      params.push(eventData.location);
    }
    const isMandatory = eventData.isMandatory !== undefined ? eventData.isMandatory : eventData.is_mandatory;
    if (isMandatory !== undefined) {
      updates.push(`is_mandatory = $${paramIdx++}`);
      params.push(Boolean(isMandatory));
    }
    const penaltyHours = eventData.penaltyHours !== undefined ? eventData.penaltyHours : eventData.penalty_hours;
    if (isMandatory === false) {
      updates.push(`penalty_hours = $${paramIdx++}`);
      params.push(0);
    } else if (penaltyHours !== undefined) {
      updates.push(`penalty_hours = $${paramIdx++}`);
      params.push(Math.max(0, Number(penaltyHours) || 0));
    }
    const deductionHours = eventData.deductionHours !== undefined ? eventData.deductionHours : eventData.deduction_hours;
    if (isMandatory === true) {
      updates.push(`deduction_hours = $${paramIdx++}`);
      params.push(0);
    } else if (deductionHours !== undefined) {
      updates.push(`deduction_hours = $${paramIdx++}`);
      params.push(Math.max(0, Number(deductionHours) || 0));
    }
    const isMultiSession = eventData.isMultiSession !== undefined ? eventData.isMultiSession : eventData.is_multi_session;
    if ((eventData.type || '').toString().toUpperCase() === 'FRC') {
      updates.push(`is_multi_session = $${paramIdx++}`);
      params.push(false);
      updates.push(`allow_half_credit = $${paramIdx++}`);
      params.push(false);
    } else if (isMultiSession !== undefined) {
      updates.push(`is_multi_session = $${paramIdx++}`);
      params.push(Boolean(isMultiSession));
      if (!isMultiSession) {
        updates.push(`allow_half_credit = $${paramIdx++}`);
        params.push(false);
      }
    }
    const allowHalfCredit = eventData.allowHalfCredit !== undefined ? eventData.allowHalfCredit : eventData.allow_half_credit;
    if (allowHalfCredit !== undefined && (eventData.type || '').toString().toUpperCase() !== 'FRC' && isMultiSession !== false) {
      updates.push(`allow_half_credit = $${paramIdx++}`);
      params.push(Boolean(allowHalfCredit));
    }

    if (updates.length === 0) {
      const existing = await db.query('SELECT * FROM events WHERE id = $1', [Number(id)]);
      if (existing.rows.length === 0) return res.status(404).json({ error: 'Event not found' });
      return res.json(mapEvent(existing.rows[0]));
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(Number(id));

    const updateSql = `
      UPDATE events 
      SET ${updates.join(', ')} 
      WHERE id = $${paramIdx} 
      RETURNING *
    `;

    const result = await db.query(updateSql, params);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const updated = mapEvent(result.rows[0]);
    logActivity({
      user: req.user,
      action: 'event.update',
      entityType: 'event',
      entityId: updated.id,
      details: { name: updated.name, type: updated.type, event_date: updated.event_date },
    });
    res.json(updated);
  } catch (error) {
    console.error('Update event error:', error);
    res.status(500).json({ error: 'Failed to update event' });
  }
});

// Archive event (Admin only)
router.patch('/:id/archive', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query('SELECT * FROM events WHERE id = $1', [Number(id)]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const updated = mapEvent(result.rows[0]);
    logActivity({
      user: req.user,
      action: 'event.update',
      entityType: 'event',
      entityId: updated.id,
      details: { name: updated.name, type: updated.type, event_date: updated.event_date },
    });
    res.json(updated);
  } catch (error) {
    console.error('Archive event error:', error);
    res.status(500).json({ error: 'Failed to archive event' });
  }
});

// Get event types (for filters)
router.get('/meta/types', authenticateToken, async (req, res) => {
  try {
    const result = await db.query('SELECT DISTINCT type FROM events WHERE type IS NOT NULL ORDER BY type ASC');
    res.json({ types: result.rows.map(t => t.type) });
  } catch (error) {
    console.error('Get event types error:', error);
    res.status(500).json({ error: 'Failed to fetch event types' });
  }
});

module.exports = router;
