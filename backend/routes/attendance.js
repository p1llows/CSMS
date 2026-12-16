const express = require('express');
const multer = require('multer');
const csv = require('csv-parser');
const fs = require('fs');
const db = require('../config/database');
const { authenticateToken, requireAdmin, requireAdminOrFaculty } = require('../middleware/auth');
const { attendanceImportSchema, paginationSchema } = require('../utils/validation');
const { calculateStudentStats } = require('../utils/studentStats');
const { logActivity } = require('../utils/activityLogger');
const { DEFAULT_POLICIES, getSetting, buildExemptSectionSet, isStudentFrcExempt } = require('../utils/appSettings');
const { buildAttendanceSheetDocx } = require('../utils/docxAttendanceSheet');
const { resolveTerm, assertActiveTermWrite, getTermById } = require('../utils/termContext');

const router = express.Router();
const upload = multer({ dest: 'uploads/csv/' });

let sessionColumnsEnsured = false;
const ensureSessionColumns = async () => {
  if (sessionColumnsEnsured) return;
  await db.query(`
    ALTER TABLE attendance
      ADD COLUMN IF NOT EXISTS am_in BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS am_out BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS pm_in BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS pm_out BOOLEAN DEFAULT false
  `);
  await db.query(`
    UPDATE attendance
    SET am_in = true, am_out = true, pm_in = true, pm_out = true
    WHERE LOWER(status) = 'present'
      AND COALESCE(am_in, false) = false
      AND COALESCE(am_out, false) = false
      AND COALESCE(pm_in, false) = false
      AND COALESCE(pm_out, false) = false
  `);
  sessionColumnsEnsured = true;
};

// Get attendance records
router.get('/', authenticateToken, async (req, res) => {
  try {
    await ensureSessionColumns();
    const { page, limit } = paginationSchema.parse(req.query);
    const { eventId, studentId, status, all } = req.query;
    const { term, isArchived } = await resolveTerm(req);

    const conditions = ['term_id = $1'];
    const params = [term.id];
    let paramIdx = 2;

    if (eventId) {
      conditions.push(`event_id = $${paramIdx++}`);
      params.push(Number(eventId));
    }
    if (studentId) {
      conditions.push(`user_id = $${paramIdx++}`);
      params.push(Number(studentId));
    }
    if (status) {
      conditions.push(`LOWER(status) = $${paramIdx++}`);
      params.push(status.toString().toLowerCase());
    }

    const role = (req.user?.role || '').toString().toUpperCase();
    if (role === 'STUDENT') {
      conditions.push(`user_id = $${paramIdx++}`);
      params.push(req.user.id);
    }

    // Special mode: load all students for a given event (unpaginated)
    if (all === 'true' && eventId) {
      const [studentsRes, recordsRes] = await Promise.all([
        isArchived
          ? db.query(
              `SELECT user_id AS id FROM term_users WHERE term_id = $1 AND LOWER(role) = 'student' ORDER BY last_name ASC, first_name ASC`,
              [term.id]
            )
          : db.query(`SELECT id FROM users WHERE LOWER(role) = 'student' ORDER BY last_name ASC, first_name ASC`),
        db.query(`SELECT user_id, event_id, status, am_in, am_out, pm_in, pm_out FROM attendance WHERE event_id = $1`, [Number(eventId)])
      ]);

      const recMap = new Map(recordsRes.rows.map(r => [r.user_id, r]));
      const merged = studentsRes.rows.map(s => {
        const rec = recMap.get(s.id);
        return {
          user_id: s.id,
          event_id: Number(eventId),
          status: rec ? (rec.status || '').toString().toLowerCase() : 'absent',
          am_in: Boolean(rec?.am_in),
          am_out: Boolean(rec?.am_out),
          pm_in: Boolean(rec?.pm_in),
          pm_out: Boolean(rec?.pm_out),
        };
      });

      return res.json(merged);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    let sql = `
      SELECT user_id, event_id, status, am_in, am_out, pm_in, pm_out
      FROM attendance 
      ${whereClause} 
      ORDER BY recorded_at DESC
    `;

    if (all !== 'true') {
      const offset = (page - 1) * limit;
      sql += ` LIMIT $${paramIdx++} OFFSET $${paramIdx++}`;
      params.push(limit, offset);
    }

    const result = await db.query(sql, params);
    const simplified = result.rows.map(r => ({
      user_id: r.user_id,
      event_id: r.event_id,
      status: (r.status || '').toString().toLowerCase(),
      am_in: Boolean(r.am_in),
      am_out: Boolean(r.am_out),
      pm_in: Boolean(r.pm_in),
      pm_out: Boolean(r.pm_out),
    }));

    res.json(simplified);
  } catch (error) {
    console.error('Get attendance error:', error);
    res.status(500).json({ error: 'Failed to fetch attendance records' });
  }
});

// Test endpoint
router.post('/test', authenticateToken, async (req, res) => {
  try {
    res.json({ success: true, message: 'Test endpoint working', user: req.user });
  } catch (error) {
    console.error('Test endpoint error:', error);
    res.status(500).json({ error: 'Test failed' });
  }
});

// Get approved task service hours per student (for Remaining Hours calculation)
router.get('/rendered-hours', authenticateToken, async (req, res) => {
  try {
    const { term } = await resolveTerm(req);
    const role = (req.user?.role || '').toString().toUpperCase();
    if (role === 'STUDENT') {
      const result = await db.query(
        `SELECT COALESCE(SUM(sh.hours), 0)::int AS total
         FROM service_hours sh
         JOIN tasks t ON sh.source_id = t.id
         WHERE sh.user_id = $1 AND sh.term_id = $2 AND LOWER(sh.type) = 'task' AND LOWER(sh.source_type) = 'task'`,
        [req.user.id, term.id]
      );
      return res.json({ [req.user.id]: result.rows[0]?.total || 0 });
    }

    const result = await db.query(
      `SELECT sh.user_id, COALESCE(SUM(sh.hours), 0)::int AS total
       FROM service_hours sh
       JOIN tasks t ON sh.source_id = t.id
       WHERE sh.term_id = $1 AND LOWER(sh.type) = 'task' AND LOWER(sh.source_type) = 'task'
       GROUP BY sh.user_id`,
      [term.id]
    );
    const map = {};
    for (const row of result.rows) {
      map[row.user_id] = row.total || 0;
    }
    return res.json(map);
  } catch (error) {
    console.error('Get rendered hours error:', error);
    res.status(500).json({ error: 'Failed to fetch rendered hours' });
  }
});

// Create/update attendance record
router.post('/', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const activeTerm = await assertActiveTermWrite(req);
    await ensureSessionColumns();
    const { eventId, studentId, userId, status, am_in, am_out, pm_in, pm_out } = req.body || {};
    const event_id = Number(eventId);
    const user_id = Number(studentId || userId);

    if (!event_id || !user_id) {
      return res.status(400).json({ error: 'Missing eventId or userId' });
    }

    const evRes = await db.query('SELECT name, type, event_date, is_multi_session, term_id FROM events WHERE id = $1', [event_id]);
    const ev = evRes.rows[0];
    if (!ev) {
      return res.status(404).json({ error: 'Event not found' });
    }
    if (ev.term_id) {
      const evTerm = await getTermById(ev.term_id);
      if (evTerm && !evTerm.is_active) {
        return res.status(403).json({ error: 'Cannot modify attendance for an archived term' });
      }
    }
    const policies = await getSetting('app_policies', DEFAULT_POLICIES);
    if (policies.lock_past_attendance && (req.user?.role || '').toUpperCase() !== 'ADMIN') {
      const evDateStr = ev.event_date ? new Date(ev.event_date).toISOString().slice(0, 10) : '';
      const todayStr = new Date().toISOString().slice(0, 10);
      if (evDateStr && evDateStr < todayStr) {
        return res.status(403).json({ error: 'Attendance for past events is locked by admin policy' });
      }
    }
    const evType = (ev?.type || '').toString().toUpperCase();
    const isMultiSession = ev?.is_multi_session !== undefined && ev?.is_multi_session !== null
      ? Boolean(ev.is_multi_session)
      : evType !== 'FRC';
    const hasSessionPayload = [am_in, am_out, pm_in, pm_out].some(v => typeof v === 'boolean');

    let finalAmIn = false;
    let finalAmOut = false;
    let finalPmIn = false;
    let finalPmOut = false;
    let normalizedStatus = (status || '').toString().toLowerCase() === 'present' ? 'present' : 'absent';

    if (isMultiSession && hasSessionPayload) {
      finalAmIn = Boolean(am_in);
      finalAmOut = Boolean(am_out);
      finalPmIn = Boolean(pm_in);
      finalPmOut = Boolean(pm_out);
      normalizedStatus = (finalAmIn && finalAmOut && finalPmIn && finalPmOut) ? 'present' : 'absent';
    } else if (isMultiSession) {
      finalAmIn = normalizedStatus === 'present';
      finalAmOut = normalizedStatus === 'present';
      finalPmIn = normalizedStatus === 'present';
      finalPmOut = normalizedStatus === 'present';
    }

    const upsertSql = `
      INSERT INTO attendance (user_id, event_id, status, am_in, am_out, pm_in, pm_out, recorded_by, term_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (user_id, event_id)
      DO UPDATE SET
        status = EXCLUDED.status,
        am_in = EXCLUDED.am_in,
        am_out = EXCLUDED.am_out,
        pm_in = EXCLUDED.pm_in,
        pm_out = EXCLUDED.pm_out,
        recorded_by = EXCLUDED.recorded_by,
        recorded_at = CURRENT_TIMESTAMP
      RETURNING user_id, event_id, status, am_in, am_out, pm_in, pm_out
    `;

    const result = await db.query(upsertSql, [
      user_id,
      event_id,
      normalizedStatus,
      finalAmIn,
      finalAmOut,
      finalPmIn,
      finalPmOut,
      req.user?.id || null,
      ev.term_id || activeTerm.id
    ]);
    const record = result.rows[0];

    const stuRes = await db.query('SELECT first_name, last_name, student_id FROM users WHERE id = $1', [user_id]);
    const stu = stuRes.rows[0];
    const studentName = stu ? [stu.first_name, stu.last_name].filter(Boolean).join(' ').trim() : null;

    logActivity({
      user: req.user,
      action: 'attendance.record',
      entityType: 'attendance',
      entityId: `${user_id}-${event_id}`,
      details: {
        event_id,
        event_name: ev.name,
        user_id,
        student_name: studentName,
        school_id: stu?.student_id || null,
        status: normalizedStatus,
      },
    });

    res.json({
      user_id: record.user_id,
      event_id: record.event_id,
      status: (record.status || '').toString().toLowerCase(),
      am_in: Boolean(record.am_in),
      am_out: Boolean(record.am_out),
      pm_in: Boolean(record.pm_in),
      pm_out: Boolean(record.pm_out),
    });
  } catch (error) {
    console.error('Create attendance error:', error);
    res.status(500).json({ error: 'Failed to create attendance record', details: error.message });
  }
});

// Import attendance from CSV (Admin only)
router.post('/import', authenticateToken, requireAdmin, upload.single('csvFile'), async (req, res) => {
  try {
    const activeTerm = await assertActiveTermWrite(req);
    if (!req.file) {
      return res.status(400).json({ error: 'CSV file is required' });
    }

    const { eventId, mapping } = attendanceImportSchema.parse({
      ...req.body,
      eventId: req.body.eventId
    });
    const { schoolIdColumn, statusColumn } = mapping;

    const results = [];
    const errors = [];

    const csvData = [];
    await new Promise((resolve, reject) => {
      fs.createReadStream(req.file.path)
        .pipe(csv())
        .on('data', (data) => csvData.push(data))
        .on('end', resolve)
        .on('error', reject);
    });

    for (let i = 0; i < csvData.length; i++) {
      const row = csvData[i];
      const schoolId = row[schoolIdColumn];
      const statusValue = row[statusColumn];

      if (!schoolId || !statusValue) {
        errors.push(`Row ${i + 1}: Missing school ID or status`);
        continue;
      }

      const studentRes = await db.query('SELECT id FROM users WHERE student_id = $1', [schoolId]);
      const student = studentRes.rows[0];

      if (!student) {
        errors.push(`Row ${i + 1}: Student with school ID ${schoolId} not found`);
        continue;
      }

      const rawStatus = (statusValue || '').toString().toLowerCase();
      const normalizedStatus = (rawStatus === 'present' || rawStatus === '1' || rawStatus === 'yes') ? 'present' : 'absent';

      try {
        const upsertSql = `
          INSERT INTO attendance (user_id, event_id, status, recorded_by, term_id)
          VALUES ($1, $2, $3, $4, $5)
          ON CONFLICT (user_id, event_id)
          DO UPDATE SET status = EXCLUDED.status, recorded_by = EXCLUDED.recorded_by, recorded_at = CURRENT_TIMESTAMP
          RETURNING *
        `;
        const recResult = await db.query(upsertSql, [student.id, Number(eventId), normalizedStatus, req.user.id, activeTerm.id]);
        results.push(recResult.rows[0]);

        if (normalizedStatus === 'absent') {
          await calculateStudentStats(student.id);
        }
      } catch {
        errors.push(`Row ${i + 1}: Database error for ${schoolId}`);
      }
    }

    if (fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    res.json({
      imported: results.length,
      errors,
      message: `Successfully imported ${results.length} attendance records`
    });
  } catch (error) {
    console.error('Import attendance error:', error);
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    if (error.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    res.status(500).json({ error: 'Failed to import attendance' });
  }
});

// Get attendance analytics for an event
router.get('/analytics/:eventId', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const { eventId } = req.params;

    const [eventRes, statsRes] = await Promise.all([
      db.query(`SELECT name, type, event_date FROM events WHERE id = $1`, [Number(eventId)]),
      db.query(`
        SELECT status, COUNT(*)::int AS count
        FROM attendance
        WHERE event_id = $1
        GROUP BY status
      `, [Number(eventId)])
    ]);

    const event = eventRes.rows[0];
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const attendanceStats = statsRes.rows;
    const totalStudents = attendanceStats.reduce((sum, stat) => sum + stat.count, 0);
    const presentCount = attendanceStats.find(s => (s.status || '').toLowerCase() === 'present')?.count || 0;
    const absentCount = attendanceStats.find(s => (s.status || '').toLowerCase() === 'absent')?.count || 0;
    const attendanceRate = totalStudents > 0 ? (presentCount / totalStudents) * 100 : 0;

    res.json({
      event,
      analytics: {
        totalStudents,
        presentCount,
        absentCount,
        attendanceRate: Math.round(attendanceRate * 100) / 100,
        hoursAssigned: absentCount * 10
      }
    });
  } catch (error) {
    console.error('Get attendance analytics error:', error);
    res.status(500).json({ error: 'Failed to fetch attendance analytics' });
  }
});

// Export DMMMSU-TM-F009 Word Attendance Sheet (.docx)
router.get('/export-docx', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const {
      eventId,
      yearLevel,
      section,
      status = 'all',
      title,
      venue,
      date,
      occupation = '',
      agency = '',
      extraBlankRows = '0',
    } = req.query;

    const eid = Number(eventId);
    if (!Number.isFinite(eid) || eid <= 0) {
      return res.status(400).json({ error: 'Valid eventId is required' });
    }

    const [eventRes, policies] = await Promise.all([
      db.query('SELECT id, name, type, location, event_date FROM events WHERE id = $1', [eid]),
      getSetting('app_policies', DEFAULT_POLICIES),
    ]);
    const event = eventRes.rows[0];
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const exemptSet = buildExemptSectionSet(policies.frc_exempt_sections);

    const conditions = ["LOWER(u.role) = 'student'"];
    const params = [eid];
    let paramIdx = 2;

    if (yearLevel && yearLevel !== 'all') {
      const yr = Number(yearLevel);
      if (Number.isFinite(yr)) {
        conditions.push(`u.year_level = $${paramIdx++}`);
        params.push(yr);
      }
    }

    if (section && section !== 'all') {
      conditions.push(`LOWER(COALESCE(u.section, '')) = $${paramIdx++}`);
      params.push(section.toString().trim().toLowerCase());
    }

    const normalizedStatus = (status || 'all').toString().toLowerCase();

    const studentsRes = await db.query(
      `SELECT u.first_name, u.last_name, u.email, u.year_level, u.section,
              LOWER(COALESCE(a.status, 'absent')) AS status
       FROM users u
       LEFT JOIN attendance a ON a.user_id = u.id AND a.event_id = $1
       WHERE ${conditions.join(' AND ')}
       ORDER BY u.year_level ASC NULLS LAST, u.section ASC NULLS LAST, u.last_name ASC, u.first_name ASC`,
      params
    );

    const students = studentsRes.rows
      .filter((u) => {
        if (normalizedStatus !== 'present' && normalizedStatus !== 'absent') return true;
        const effectiveStatus = isStudentFrcExempt(u, event, exemptSet) ? 'present' : u.status;
        return effectiveStatus === normalizedStatus;
      })
      .map((u) => ({
        name: [u.last_name, u.first_name].filter(Boolean).join(', '),
        email: u.email || '',
      }));

    const formattedDate =
      typeof date === 'string' && date.trim()
        ? date.trim()
        : event.event_date
        ? new Date(event.event_date).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })
        : '';

    const buffer = buildAttendanceSheetDocx({
      title: typeof title === 'string' && title.trim() ? title.trim() : event.name || '',
      venue: typeof venue === 'string' && venue.trim() ? venue.trim() : event.location || '',
      date: formattedDate,
      students,
      occupation: typeof occupation === 'string' ? occupation.trim() : '',
      agency: typeof agency === 'string' ? agency.trim() : '',
      extraBlankRows: Number(extraBlankRows) || 0,
    });

    const safeName = (event.name || 'event').replace(/[^a-zA-Z0-9_-]+/g, '-');
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="attendance-sheet-${safeName}.docx"`
    );
    return res.send(buffer);
  } catch (error) {
    console.error('Export docx error:', error);
    res.status(500).json({ error: 'Failed to generate attendance sheet' });
  }
});

// Export attendance CSV
router.get('/export/:eventId', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const { eventId } = req.params;

    const [eventRes, attendanceRes] = await Promise.all([
      db.query('SELECT name FROM events WHERE id = $1', [Number(eventId)]),
      db.query(`
        SELECT a.status, u.student_id, u.first_name, u.last_name, u.section
        FROM attendance a
        JOIN users u ON a.user_id = u.id
        WHERE a.event_id = $1
        ORDER BY a.recorded_at ASC
      `, [Number(eventId)])
    ]);

    const event = eventRes.rows[0];
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const csvHeader = 'School ID,Name,Year Section,Status\n';
    const csvRows = attendanceRes.rows.map(record => {
      const name = [record.last_name, record.first_name].filter(Boolean).join(', ');
      return `${record.student_id || ''},${name},${record.section || ''},${record.status}`;
    }).join('\n');

    const csvContent = csvHeader + csvRows;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${(event.name || 'event').replace(/[^a-zA-Z0-9]/g, '-')}.csv"`);
    res.send(csvContent);
  } catch (error) {
    console.error('Export attendance error:', error);
    res.status(500).json({ error: 'Failed to export attendance' });
  }
});

// Bulk endpoint for matrix view
router.get('/bulk', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const { eventIds, eventType, section } = req.query || {};
    const { term, isArchived } = await resolveTerm(req);

    const studentConds = ["LOWER(role) = 'student'"];
    const studentParams = [];
    let spIdx = 1;
    if (isArchived) {
      studentConds.push(`term_id = $${spIdx++}`);
      studentParams.push(term.id);
    }
    if (section) {
      studentConds.push(`LOWER(section) = $${spIdx++}`);
      studentParams.push(section.toString().toLowerCase());
    }

    const studentsRes = await db.query(`
      SELECT ${isArchived ? 'user_id AS id' : 'id'}, first_name, last_name, student_id, year_level, section
      FROM ${isArchived ? 'term_users' : 'users'}
      WHERE ${studentConds.join(' AND ')}
      ORDER BY last_name ASC, first_name ASC
    `, studentParams);
    const students = studentsRes.rows;

    const ids = (eventIds || '')
      .toString()
      .split(',')
      .map(x => Number(x.trim()))
      .filter(x => Number.isFinite(x) && x > 0);

    const eventConds = ['term_id = $1'];
    const eventParams = [term.id];
    let epIdx = 2;

    if (ids.length > 0) {
      eventConds.push(`id = ANY($${epIdx++})`);
      eventParams.push(ids);
    }

    if (eventType && String(eventType).toUpperCase() !== 'ALL') {
      eventConds.push(`type = $${epIdx++}`);
      eventParams.push(String(eventType));
    }

    const eventWhere = eventConds.length > 0 ? `WHERE ${eventConds.join(' AND ')}` : '';
    const eventsRes = await db.query(`
      SELECT id, name, type, event_date, penalty_hours, deduction_hours, is_mandatory, is_multi_session, allow_half_credit
      FROM events
      ${eventWhere}
      ORDER BY event_date ASC
    `, eventParams);
    const events = eventsRes.rows;

    if (!students.length || !events.length) {
      return res.json({ students, events, records: [] });
    }

    const studentIds = students.map(s => s.id);
    const eventIdList = events.map(e => e.id);

    const [attRes, policies] = await Promise.all([
      db.query(`
        SELECT user_id, event_id, status
        FROM attendance
        WHERE user_id = ANY($1) AND event_id = ANY($2) AND LOWER(status) = 'present'
      `, [studentIds, eventIdList]),
      getSetting('app_policies', DEFAULT_POLICIES),
    ]);

    const exemptSet = buildExemptSectionSet(policies.frc_exempt_sections);
    const presentSet = new Set(attRes.rows.map(a => `${a.user_id}-${a.event_id}`));

    const records = [];
    for (const s of students) {
      for (const ev of events) {
        const key = `${s.id}-${ev.id}`;
        const isPresent = presentSet.has(key) || isStudentFrcExempt(s, ev, exemptSet);
        records.push({ user_id: s.id, event_id: ev.id, status: isPresent ? 'present' : 'absent' });
      }
    }

    return res.json({ students, events, records });
  } catch (error) {
    console.error('Bulk attendance error:', error);
    res.status(500).json({ error: 'Failed to fetch bulk attendance' });
  }
});

module.exports = router;
