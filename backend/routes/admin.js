const express = require('express');
const db = require('../config/database');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');
const { getSetting, setSetting } = require('../utils/appSettings');

const router = express.Router();

function toCsvCell(val) {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsv(rows) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.map(toCsvCell).join(','),
    ...rows.map((r) => headers.map((h) => toCsvCell(r[h])).join(',')),
  ];
  return lines.join('\n');
}

// GET /api/admin/activity-logs
router.get('/activity-logs', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const search = (req.query.search || '').toString().trim();
    const entityType = (req.query.entity_type || '').toString().trim();

    const conditions = [];
    const params = [];
    let idx = 1;

    if (entityType && entityType !== 'all') {
      conditions.push(`LOWER(entity_type) = $${idx++}`);
      params.push(entityType.toLowerCase());
    }
    if (search) {
      conditions.push(`(actor_name ILIKE $${idx} OR action ILIKE $${idx} OR entity_type ILIKE $${idx} OR details::text ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const [countRes, rowsRes] = await Promise.all([
      db.query(`SELECT COUNT(*)::int AS total FROM activity_logs ${whereClause}`, params),
      db.query(
        `SELECT id, user_id, actor_name, actor_role, action, entity_type, entity_id, details, created_at
         FROM activity_logs
         ${whereClause}
         ORDER BY created_at DESC, id DESC
         LIMIT $${idx++} OFFSET $${idx++}`,
        [...params, limit, offset]
      ),
    ]);

    const total = countRes.rows[0]?.total || 0;
    res.json({
      logs: rowsRes.rows,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error) {
    console.error('Get activity logs error:', error);
    res.status(500).json({ error: 'Failed to fetch activity logs' });
  }
});

// GET /api/admin/export/:dataset
router.get('/export/:dataset', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const dataset = (req.params.dataset || '').toLowerCase();
    const format = (req.query.format || 'csv').toString().toLowerCase();

    const queries = {
      users: `SELECT id, student_id, first_name, last_name, email, role, year_level, section, total_required_hours, created_at FROM users ORDER BY id ASC`,
      events: `SELECT id, name, type, event_date, start_time, end_time, location, penalty_hours, deduction_hours, is_mandatory, is_multi_session, allow_half_credit, created_at FROM events ORDER BY event_date DESC`,
      attendance: `
        SELECT a.id, u.student_id, CONCAT(u.first_name, ' ', u.last_name) AS student_name, u.year_level, u.section,
               e.name AS event_name, e.type AS event_type, e.event_date,
               a.status, a.am_in, a.am_out, a.pm_in, a.pm_out, a.recorded_at
        FROM attendance a
        LEFT JOIN users u ON a.user_id = u.id
        LEFT JOIN events e ON a.event_id = e.id
        ORDER BY a.recorded_at DESC
      `,
      service_hours: `
        SELECT sh.id, u.student_id, CONCAT(u.first_name, ' ', u.last_name) AS student_name,
               sh.hours, sh.type, sh.source_type, sh.source_id, sh.description, sh.recorded_at
        FROM service_hours sh
        LEFT JOIN users u ON sh.user_id = u.id
        ORDER BY sh.recorded_at DESC
      `,
      activity_logs: `SELECT id, actor_name, actor_role, action, entity_type, entity_id, details, created_at FROM activity_logs ORDER BY created_at DESC LIMIT 2000`,
    };

    const sql = queries[dataset];
    if (!sql) {
      return res.status(400).json({ error: 'Invalid export dataset' });
    }

    const result = await db.query(sql);
    await logActivity({
      user: req.user,
      action: 'admin.export_data',
      entityType: dataset,
      details: { format, rowCount: result.rows.length },
    });

    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      res.setHeader('Content-Disposition', `attachment; filename="csms-${dataset}-${stamp}.json"`);
      return res.json(result.rows);
    }

    const csv = rowsToCsv(result.rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="csms-${dataset}-${stamp}.csv"`);
    return res.send(csv);
  } catch (error) {
    console.error('Export data error:', error);
    res.status(500).json({ error: 'Failed to export dataset' });
  }
});

// GET /api/admin/terms
router.get('/terms', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const [current, archived] = await Promise.all([
      getSetting('academic_year', { year: '', term: '', start_date: '', end_date: '' }),
      getSetting('archived_terms', []),
    ]);
    res.json({ current, archived: Array.isArray(archived) ? archived : [] });
  } catch (error) {
    console.error('Get terms error:', error);
    res.status(500).json({ error: 'Failed to fetch term settings' });
  }
});

// POST /api/admin/terms/rollover
router.post('/terms/rollover', authenticateToken, requireAdmin, async (req, res) => {
  const { year, term, start_date, end_date, resetTermData } = req.body || {};
  const nextYear = (year || '').toString().trim();
  if (!nextYear) {
    return res.status(400).json({ error: 'New academic year is required' });
  }

  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const prev = await getSetting('academic_year', { year: '', term: '', start_date: '', end_date: '' });
    const archivedRaw = await getSetting('archived_terms', []);
    const archived = Array.isArray(archivedRaw) ? archivedRaw : [];

    const [eventsCountRes, attCountRes, hoursRes] = await Promise.all([
      client.query('SELECT COUNT(*)::int AS c FROM events'),
      client.query('SELECT COUNT(*)::int AS c FROM attendance'),
      client.query("SELECT COALESCE(SUM(hours), 0)::int AS total FROM service_hours WHERE LOWER(type) = 'task'"),
    ]);

    const snapshot = {
      year: prev.year || 'Unspecified',
      term: prev.term || '',
      start_date: prev.start_date || '',
      end_date: prev.end_date || '',
      archived_at: new Date().toISOString(),
      archived_by: req.user.name || req.user.email,
      reset_applied: Boolean(resetTermData),
      summary: {
        events: eventsCountRes.rows[0]?.c || 0,
        attendance_records: attCountRes.rows[0]?.c || 0,
        task_hours_rendered: hoursRes.rows[0]?.total || 0,
      },
    };

    const nextArchived = [snapshot, ...archived].slice(0, 25);
    const nextCurrent = {
      year: nextYear,
      term: (term || '').toString().trim(),
      start_date: (start_date || '').toString().trim(),
      end_date: (end_date || '').toString().trim(),
    };

    if (resetTermData) {
      await client.query('DELETE FROM attendance');
      await client.query('DELETE FROM task_applications');
      await client.query('DELETE FROM service_hours');
    }

    await client.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('archived_terms', $1::jsonb, CURRENT_TIMESTAMP)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
      [JSON.stringify(nextArchived)]
    );
    await client.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('academic_year', $1::jsonb, CURRENT_TIMESTAMP)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
      [JSON.stringify(nextCurrent)]
    );

    await client.query('COMMIT');

    await logActivity({
      user: req.user,
      action: 'term.rollover',
      entityType: 'system',
      details: { previous: prev, next: nextCurrent, resetTermData: Boolean(resetTermData) },
    });

    res.json({ current: nextCurrent, archived: nextArchived });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Term rollover error:', error);
    res.status(500).json({ error: 'Failed to roll over term' });
  } finally {
    client.release();
  }
});

module.exports = router;
