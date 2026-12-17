const express = require('express');
const XLSX = require('xlsx');
const db = require('../config/database');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');
const { getSetting, setSetting } = require('../utils/appSettings');
const { ensureTermsSchema, getAllTermsWithSummary, resolveTerm, snapshotTermUsers } = require('../utils/termContext');

const router = express.Router();

function toCsvCell(val) {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsv(rows, fallbackHeaders = []) {
  const headers = rows.length ? Object.keys(rows[0]) : fallbackHeaders;
  if (!headers.length) return '';
  const lines = [
    headers.map(toCsvCell).join(','),
    ...rows.map((r) => headers.map((h) => toCsvCell(r[h])).join(',')),
  ];
  return lines.join('\n');
}

const DATASET_META = {
  users: {
    title: 'CSMS — Users & Accounts',
    sheetName: 'Users',
    columns: [
      { key: 'id', label: 'ID' },
      { key: 'student_id', label: 'Student ID' },
      { key: 'first_name', label: 'First Name' },
      { key: 'last_name', label: 'Last Name' },
      { key: 'email', label: 'Email' },
      { key: 'role', label: 'Role' },
      { key: 'year_level', label: 'Year Level' },
      { key: 'section', label: 'Section' },
      { key: 'created_at', label: 'Created At', type: 'datetime' },
    ],
  },
  events: {
    title: 'CSMS — Events & FRC',
    sheetName: 'Events',
    columns: [
      { key: 'id', label: 'ID' },
      { key: 'name', label: 'Event Name' },
      { key: 'type', label: 'Type' },
      { key: 'event_date', label: 'Event Date', type: 'date' },
      { key: 'start_time', label: 'Start Time' },
      { key: 'end_time', label: 'End Time' },
      { key: 'location', label: 'Location' },
      { key: 'penalty_hours', label: 'Penalty (hrs)' },
      { key: 'deduction_hours', label: 'Deduction (hrs)' },
      { key: 'is_mandatory', label: 'Mandatory', type: 'bool' },
      { key: 'is_multi_session', label: 'Multi-Session', type: 'bool' },
      { key: 'allow_half_credit', label: 'Half Credit', type: 'bool' },
      { key: 'created_at', label: 'Created At', type: 'datetime' },
    ],
  },
  attendance: {
    title: 'CSMS — Attendance Records',
    sheetName: 'Attendance',
    columns: [
      { key: 'id', label: 'ID' },
      { key: 'student_id', label: 'Student ID' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'year_level', label: 'Year' },
      { key: 'section', label: 'Section' },
      { key: 'event_name', label: 'Event' },
      { key: 'event_type', label: 'Event Type' },
      { key: 'event_date', label: 'Event Date', type: 'date' },
      { key: 'status', label: 'Status' },
      { key: 'am_in', label: 'AM In', type: 'bool' },
      { key: 'am_out', label: 'AM Out', type: 'bool' },
      { key: 'pm_in', label: 'PM In', type: 'bool' },
      { key: 'pm_out', label: 'PM Out', type: 'bool' },
      { key: 'recorded_at', label: 'Recorded At', type: 'datetime' },
    ],
  },
  service_hours: {
    title: 'CSMS — Service Hours Ledger',
    sheetName: 'Service Hours',
    columns: [
      { key: 'id', label: 'ID' },
      { key: 'student_id', label: 'Student ID' },
      { key: 'student_name', label: 'Student Name' },
      { key: 'hours', label: 'Hours' },
      { key: 'type', label: 'Entry Type' },
      { key: 'source_type', label: 'Source' },
      { key: 'source_id', label: 'Source ID' },
      { key: 'description', label: 'Description' },
      { key: 'recorded_at', label: 'Recorded At', type: 'datetime' },
    ],
  },
  activity_logs: {
    title: 'CSMS — Activity Logs',
    sheetName: 'Activity Logs',
    columns: [
      { key: 'id', label: 'ID' },
      { key: 'actor_name', label: 'Actor' },
      { key: 'actor_role', label: 'Role' },
      { key: 'action', label: 'Action' },
      { key: 'entity_type', label: 'Entity' },
      { key: 'entity_id', label: 'Entity ID' },
      { key: 'details', label: 'Details', type: 'json' },
      { key: 'created_at', label: 'Timestamp', type: 'datetime' },
    ],
  },
};

function formatExcelCell(val, type) {
  if (val === null || val === undefined) return '';
  if (type === 'bool') return val ? 'Yes' : 'No';
  if (type === 'date') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? String(val) : d.toISOString().slice(0, 10);
  }
  if (type === 'datetime') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? String(val) : d.toISOString().replace('T', ' ').slice(0, 16);
  }
  if (type === 'json' || typeof val === 'object') {
    try { return JSON.stringify(val); } catch { return String(val); }
  }
  return val;
}

function buildExcelBuffer(dataset, rows, termLabel) {
  const meta = DATASET_META[dataset] || {
    title: `CSMS — ${dataset}`,
    sheetName: dataset.slice(0, 31),
    columns: (rows[0] ? Object.keys(rows[0]) : []).map((k) => ({ key: k, label: k })),
  };
  const cols = meta.columns;
  const headerRow = cols.map((c) => c.label);
  const dataRows = rows.map((r) => cols.map((c) => formatExcelCell(r[c.key], c.type)));

  const exportedAt = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const subtitle = `Term: ${termLabel}   |   Exported: ${exportedAt} UTC   |   Records: ${rows.length}`;
  const sheetAoA = [
    [meta.title],
    [subtitle],
    [],
    headerRow,
    ...dataRows,
  ];

  const ws = XLSX.utils.aoa_to_sheet(sheetAoA);

  if (cols.length > 1) {
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: cols.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: cols.length - 1 } },
    ];
    const lastCol = XLSX.utils.encode_col(cols.length - 1);
    const lastRow = Math.max(4, 4 + dataRows.length);
    ws['!autofilter'] = { ref: `A4:${lastCol}${lastRow}` };
  }

  ws['!cols'] = cols.map((c, idx) => {
    let maxLen = c.label.length;
    for (const row of dataRows) {
      const len = String(row[idx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(48, Math.max(10, maxLen + 3)) };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, meta.sheetName);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

// GET /api/admin/activity-logs
router.get('/activity-logs', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const search = (req.query.search || '').toString().trim();
    const entityType = (req.query.entity_type || '').toString().trim();
    const actorRole = (req.query.actor_role || '').toString().trim();

    const conditions = ["al.action <> 'auth.login'"];
    const params = [];
    let idx = 1;

    const effectiveRoleExpr = `CASE WHEN COALESCE(u.is_sbo, false) = true AND LOWER(u.role) = 'student' THEN 'SBO' ELSE al.actor_role END`;

    if (entityType && entityType !== 'all') {
      conditions.push(`LOWER(al.entity_type) = $${idx++}`);
      params.push(entityType.toLowerCase());
    }
    if (actorRole && actorRole !== 'all') {
      conditions.push(`UPPER(${effectiveRoleExpr}) = $${idx++}`);
      params.push(actorRole.toUpperCase());
    }
    if (search) {
      conditions.push(`(al.actor_name ILIKE $${idx} OR al.action ILIKE $${idx} OR al.entity_type ILIKE $${idx} OR al.details::text ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * limit;

    const [countRes, rowsRes] = await Promise.all([
      db.query(
        `SELECT COUNT(*)::int AS total
         FROM activity_logs al
         LEFT JOIN users u ON al.user_id = u.id
         ${whereClause}`,
        params
      ),
      db.query(
        `SELECT al.id, al.user_id, al.actor_name,
                ${effectiveRoleExpr} AS actor_role,
                al.action, al.entity_type, al.entity_id, al.details, al.created_at
         FROM activity_logs al
         LEFT JOIN users u ON al.user_id = u.id
         ${whereClause}
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT $${idx++} OFFSET $${idx++}`,
        [...params, limit, offset]
      ),
    ]);

    const logs = rowsRes.rows;

    // Enrich older task/student logs with human-readable titles and names
    const missingTaskIds = new Set();
    const missingUserIds = new Set();
    for (const row of logs) {
      const d = row.details;
      if (!d || typeof d !== 'object') continue;
      if (d.task_id && !d.task_title && Number.isInteger(Number(d.task_id))) {
        missingTaskIds.add(Number(d.task_id));
      }
      if (d.student_id && !d.student_name && Number.isInteger(Number(d.student_id))) {
        missingUserIds.add(Number(d.student_id));
      }
    }

    const [taskMap, userMap] = await Promise.all([
      missingTaskIds.size > 0
        ? db.query('SELECT id, title FROM tasks WHERE id = ANY($1::int[])', [[...missingTaskIds]])
            .then((r) => new Map(r.rows.map((t) => [t.id, t.title])))
        : Promise.resolve(new Map()),
      missingUserIds.size > 0
        ? db.query('SELECT id, first_name, middle_name, last_name, student_id FROM users WHERE id = ANY($1::int[])', [[...missingUserIds]])
            .then((r) => new Map(r.rows.map((u) => [
              u.id,
              {
                name: [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' ').trim(),
                studentNumber: u.student_id || null,
              },
            ])))
        : Promise.resolve(new Map()),
    ]);

    for (const row of logs) {
      const d = row.details;
      if (!d || typeof d !== 'object') continue;
      const enriched = { ...d };
      if (d.task_id && !d.task_title) {
        const title = taskMap.get(Number(d.task_id));
        if (title) enriched.task_title = title;
      }
      if (d.student_id && !d.student_name) {
        const info = userMap.get(Number(d.student_id));
        if (info?.name) enriched.student_name = info.name;
        if (info?.studentNumber && !enriched.student_number) enriched.student_number = info.studentNumber;
      }
      row.details = enriched;
    }

    const total = countRes.rows[0]?.total || 0;
    res.json({
      logs,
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
    const exportAllTerms = String(req.query.term_id || '').toLowerCase() === 'all';
    const termFilter = exportAllTerms ? null : (await resolveTerm(req)).term;
    const termId = termFilter?.id || null;

    const queries = {
      users: termFilter && !termFilter.is_active
        ? {
            sql: `SELECT user_id AS id, student_id, first_name, last_name, email, role, year_level, section, total_required_hours, created_at FROM term_users WHERE term_id = $1 ORDER BY user_id ASC`,
            params: [termId],
          }
        : {
            sql: `SELECT id, student_id, first_name, last_name, email, role, year_level, section, total_required_hours, created_at FROM users ORDER BY id ASC`,
            params: [],
          },
      events: {
        sql: `SELECT id, name, type, event_date, start_time, end_time, location, penalty_hours, deduction_hours, is_mandatory, is_multi_session, allow_half_credit, created_at FROM events ${termId ? 'WHERE term_id = $1' : ''} ORDER BY event_date DESC`,
        params: termId ? [termId] : [],
      },
      attendance: {
        sql: `
          SELECT a.id, u.student_id, CONCAT(u.first_name, ' ', u.last_name) AS student_name, u.year_level, u.section,
                 e.name AS event_name, e.type AS event_type, e.event_date,
                 a.status, a.am_in, a.am_out, a.pm_in, a.pm_out, a.recorded_at
          FROM attendance a
          LEFT JOIN users u ON a.user_id = u.id
          LEFT JOIN events e ON a.event_id = e.id
          ${termId ? 'WHERE a.term_id = $1' : ''}
          ORDER BY a.recorded_at DESC
        `,
        params: termId ? [termId] : [],
      },
      service_hours: {
        sql: `
          SELECT sh.id, u.student_id, CONCAT(u.first_name, ' ', u.last_name) AS student_name,
                 sh.hours, sh.type, sh.source_type, sh.source_id, sh.description, sh.recorded_at
          FROM service_hours sh
          LEFT JOIN users u ON sh.user_id = u.id
          ${termId ? 'WHERE sh.term_id = $1' : ''}
          ORDER BY sh.recorded_at DESC
        `,
        params: termId ? [termId] : [],
      },
      activity_logs: {
        sql: `SELECT id, actor_name, actor_role, action, entity_type, entity_id, details, created_at FROM activity_logs ORDER BY created_at DESC LIMIT 2000`,
        params: [],
      },
    };

    const querySpec = queries[dataset];
    if (!querySpec) {
      return res.status(400).json({ error: 'Invalid export dataset' });
    }

    const result = await db.query(querySpec.sql, querySpec.params);
    await logActivity({
      user: req.user,
      action: 'admin.export_data',
      entityType: dataset,
      details: { format, rowCount: result.rows.length, termId: termId || 'all' },
    });

    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      res.setHeader('Content-Disposition', `attachment; filename="csms-${dataset}-${stamp}.json"`);
      return res.json(result.rows);
    }

    if (format === 'xlsx' || format === 'excel') {
      const termLabel = termFilter
        ? `${termFilter.year || ''} ${termFilter.term || ''}`.trim()
        : 'All Terms';
      const buffer = buildExcelBuffer(dataset, result.rows, termLabel || 'Current');
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="csms-${dataset}-${stamp}.xlsx"`);
      return res.send(buffer);
    }

    const fallbackHeaders = {
      users: ['id', 'student_id', 'first_name', 'last_name', 'email', 'role', 'year_level', 'section', 'total_required_hours', 'created_at'],
      events: ['id', 'name', 'type', 'event_date', 'start_time', 'end_time', 'location', 'penalty_hours', 'deduction_hours', 'is_mandatory', 'is_multi_session', 'allow_half_credit', 'created_at'],
      attendance: ['id', 'student_id', 'student_name', 'year_level', 'section', 'event_name', 'event_type', 'event_date', 'status', 'am_in', 'am_out', 'pm_in', 'pm_out', 'recorded_at'],
      service_hours: ['id', 'student_id', 'student_name', 'hours', 'type', 'source_type', 'source_id', 'description', 'recorded_at'],
      activity_logs: ['id', 'actor_name', 'actor_role', 'action', 'entity_type', 'entity_id', 'details', 'created_at'],
    };

    const csv = rowsToCsv(result.rows, fallbackHeaders[dataset] || []);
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
    const terms = await getAllTermsWithSummary();
    res.json(terms);
  } catch (error) {
    console.error('Get terms error:', error);
    res.status(500).json({ error: 'Failed to fetch term settings' });
  }
});

// POST /api/admin/terms/rollover
router.post('/terms/rollover', authenticateToken, requireAdmin, async (req, res) => {
  const { year, term, start_date, end_date } = req.body || {};
  const nextYear = (year || '').toString().trim();
  if (!nextYear) {
    return res.status(400).json({ error: 'New academic year is required' });
  }

  await ensureTermsSchema();
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const prevRes = await client.query(
      'SELECT * FROM terms WHERE is_active = true ORDER BY id DESC LIMIT 1'
    );
    const prev = prevRes.rows[0] || null;
    const archivedBy = req.user.name || req.user.email || 'admin';

    if (prev) {
      await snapshotTermUsers(prev.id, client);
      await client.query(
        `UPDATE terms
         SET is_active = false, archived_at = CURRENT_TIMESTAMP, archived_by = $1
         WHERE id = $2`,
        [archivedBy, prev.id]
      );
    }

    const nextCurrent = {
      year: nextYear.slice(0, 50),
      term: (term || '').toString().trim().slice(0, 50),
      start_date: (start_date || '').toString().trim().slice(0, 20),
      end_date: (end_date || '').toString().trim().slice(0, 20),
    };

    const insertRes = await client.query(
      `INSERT INTO terms (year, term, start_date, end_date, is_active)
       VALUES ($1, $2, $3, $4, true)
       RETURNING *`,
      [nextCurrent.year, nextCurrent.term, nextCurrent.start_date, nextCurrent.end_date]
    );

    await client.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('academic_year', $1::jsonb, CURRENT_TIMESTAMP)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
      [JSON.stringify(nextCurrent)]
    );

    await client.query('COMMIT');

    const terms = await getAllTermsWithSummary();

    await logActivity({
      user: req.user,
      action: 'term.rollover',
      entityType: 'system',
      details: { previous: prev, next: insertRes.rows[0] },
    });

    res.json(terms);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Term rollover error:', error);
    res.status(500).json({ error: 'Failed to roll over term' });
  } finally {
    client.release();
  }
});

// DELETE /api/admin/terms/:id
router.delete('/terms/:id', authenticateToken, requireAdmin, async (req, res) => {
  const termId = Number(req.params.id);
  if (!Number.isFinite(termId) || termId <= 0) {
    return res.status(400).json({ error: 'Invalid term ID' });
  }

  await ensureTermsSchema();
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const termRes = await client.query('SELECT * FROM terms WHERE id = $1', [termId]);
    const target = termRes.rows[0];
    if (!target) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Term not found' });
    }
    if (target.is_active) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot delete the active term. Roll over to a new term first.' });
    }

    await client.query('DELETE FROM service_hours WHERE term_id = $1', [termId]);
    await client.query(
      'DELETE FROM task_applications WHERE term_id = $1 OR task_id IN (SELECT id FROM tasks WHERE term_id = $1)',
      [termId]
    );
    await client.query(
      'DELETE FROM attendance WHERE term_id = $1 OR event_id IN (SELECT id FROM events WHERE term_id = $1)',
      [termId]
    );
    await client.query('DELETE FROM tasks WHERE term_id = $1', [termId]);
    await client.query('DELETE FROM events WHERE term_id = $1', [termId]);
    await client.query('DELETE FROM term_users WHERE term_id = $1', [termId]);
    await client.query('DELETE FROM terms WHERE id = $1', [termId]);

    await client.query('COMMIT');

    const terms = await getAllTermsWithSummary();

    await logActivity({
      user: req.user,
      action: 'term.delete',
      entityType: 'system',
      entityId: termId,
      details: { year: target.year, term: target.term },
    });

    res.json(terms);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Delete archived term error:', error);
    res.status(500).json({ error: 'Failed to delete archived term' });
  } finally {
    client.release();
  }
});

module.exports = router;
