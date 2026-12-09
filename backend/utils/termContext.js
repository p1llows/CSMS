const db = require('../config/database');
const { getSetting } = require('./appSettings');

const TERM_SCOPED_TABLES = [
  'events',
  'attendance',
  'tasks',
  'task_applications',
  'service_hours',
];

let initPromise = null;

async function runSchemaMigration() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    await client.query(`
      CREATE TABLE IF NOT EXISTS system_settings (
        key VARCHAR(100) PRIMARY KEY,
        value JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS terms (
        id SERIAL PRIMARY KEY,
        year VARCHAR(50) NOT NULL,
        term VARCHAR(50) NOT NULL DEFAULT '',
        start_date VARCHAR(20) NOT NULL DEFAULT '',
        end_date VARCHAR(20) NOT NULL DEFAULT '',
        is_active BOOLEAN NOT NULL DEFAULT false,
        archived_at TIMESTAMP NULL,
        archived_by VARCHAR(255) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS term_users (
        term_id INTEGER NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL,
        student_id VARCHAR(100),
        first_name VARCHAR(150),
        last_name VARCHAR(150),
        email VARCHAR(255),
        role VARCHAR(50),
        year_level VARCHAR(50),
        section VARCHAR(100),
        total_required_hours INTEGER DEFAULT 120,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (term_id, user_id)
      )
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_term_users_term_role ON term_users(term_id, LOWER(role))`
    );

    for (const table of TERM_SCOPED_TABLES) {
      await client.query(
        `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS term_id INTEGER REFERENCES terms(id)`
      );
      await client.query(
        `CREATE INDEX IF NOT EXISTS idx_${table}_term_id ON ${table}(term_id)`
      );
    }

    const countRes = await client.query('SELECT COUNT(*)::int AS c FROM terms');
    if ((countRes.rows[0]?.c || 0) === 0) {
      const currentSetting = await getSetting('academic_year', {
        year: '',
        term: '',
        start_date: '',
        end_date: '',
      });
      const archivedRaw = await getSetting('archived_terms', []);
      const archivedList = Array.isArray(archivedRaw) ? archivedRaw : [];

      // Insert archived terms oldest-first so IDs increase chronologically
      for (const item of [...archivedList].reverse()) {
        if (!item || !item.year) continue;
        await client.query(
          `INSERT INTO terms (year, term, start_date, end_date, is_active, archived_at, archived_by)
           VALUES ($1, $2, $3, $4, false, $5, $6)`,
          [
            String(item.year).slice(0, 50),
            String(item.term || '').slice(0, 50),
            String(item.start_date || '').slice(0, 20),
            String(item.end_date || '').slice(0, 20),
            item.archived_at ? new Date(item.archived_at) : new Date(),
            item.archived_by ? String(item.archived_by).slice(0, 255) : null,
          ]
        );
      }

      const activeYear = (currentSetting.year || '').toString().trim() || '2026-2027';
      const activeTerm = (currentSetting.term || '').toString().trim() || '1st Semester';
      await client.query(
        `INSERT INTO terms (year, term, start_date, end_date, is_active)
         VALUES ($1, $2, $3, $4, true)`,
        [
          activeYear.slice(0, 50),
          activeTerm.slice(0, 50),
          String(currentSetting.start_date || '').slice(0, 20),
          String(currentSetting.end_date || '').slice(0, 20),
        ]
      );
    }

    // Ensure at least one active term exists
    let activeRes = await client.query(
      'SELECT id FROM terms WHERE is_active = true ORDER BY id DESC LIMIT 1'
    );
    if (activeRes.rows.length === 0) {
      const latestRes = await client.query('SELECT id FROM terms ORDER BY id DESC LIMIT 1');
      if (latestRes.rows.length > 0) {
        await client.query('UPDATE terms SET is_active = true WHERE id = $1', [latestRes.rows[0].id]);
        activeRes = latestRes;
      }
    }

    const activeId = activeRes.rows[0]?.id;
    if (activeId) {
      for (const table of TERM_SCOPED_TABLES) {
        await client.query(`UPDATE ${table} SET term_id = $1 WHERE term_id IS NULL`, [activeId]);
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Term schema migration error:', err);
    throw err;
  } finally {
    client.release();
  }
}

function ensureTermsSchema() {
  if (!initPromise) {
    initPromise = runSchemaMigration().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function getActiveTerm(clientOrDb = db) {
  await ensureTermsSchema();
  const res = await clientOrDb.query(
    'SELECT * FROM terms WHERE is_active = true ORDER BY id DESC LIMIT 1'
  );
  return res.rows[0] || null;
}

async function getTermById(termId, clientOrDb = db) {
  await ensureTermsSchema();
  const id = parseInt(termId, 10);
  if (!Number.isFinite(id) || id <= 0) return null;
  const res = await clientOrDb.query('SELECT * FROM terms WHERE id = $1', [id]);
  return res.rows[0] || null;
}

/**
 * Resolve the term for an incoming request:
 * - Uses ?term_id= or x-term-id header if provided
 * - Otherwise defaults to the active term
 */
async function resolveTerm(req) {
  await ensureTermsSchema();
  const raw = req?.query?.term_id ?? req?.headers?.['x-term-id'];
  if (raw !== undefined && raw !== null && String(raw).trim() !== '') {
    const requested = await getTermById(raw);
    if (requested) {
      return { term: requested, isArchived: !requested.is_active };
    }
    const err = new Error('Requested term not found');
    err.status = 404;
    throw err;
  }
  const active = await getActiveTerm();
  return { term: active, isArchived: false };
}

/**
 * Reject write operations when a client explicitly targets an archived term.
 */
async function assertActiveTermWrite(req) {
  const { term, isArchived } = await resolveTerm(req);
  if (isArchived) {
    const err = new Error('Archived terms are read-only. Switch to the active term to make changes.');
    err.status = 403;
    throw err;
  }
  return term;
}

async function requireActiveTerm(req, res, next) {
  try {
    req.activeTerm = await assertActiveTermWrite(req);
    next();
  } catch (err) {
    return res.status(err.status || 403).json({ error: err.message });
  }
}

async function snapshotTermUsers(termId, clientOrDb = db) {
  if (!termId) return;
  await clientOrDb.query(
    `INSERT INTO term_users (term_id, user_id, student_id, first_name, last_name, email, role, year_level, section, total_required_hours, created_at)
     SELECT $1, id, student_id, first_name, last_name, email, role, year_level, section, total_required_hours, created_at
     FROM users
     ON CONFLICT (term_id, user_id) DO NOTHING`,
    [termId]
  );
}

async function getAllTermsWithSummary() {
  await ensureTermsSchema();
  const res = await db.query(`
    SELECT
      t.*,
      COALESCE(ev.c, 0)::int AS events_count,
      COALESCE(att.c, 0)::int AS attendance_count,
      COALESCE(sh.total, 0)::float AS task_hours_rendered
    FROM terms t
    LEFT JOIN (
      SELECT term_id, COUNT(*)::int AS c FROM events GROUP BY term_id
    ) ev ON ev.term_id = t.id
    LEFT JOIN (
      SELECT term_id, COUNT(*)::int AS c FROM attendance GROUP BY term_id
    ) att ON att.term_id = t.id
    LEFT JOIN (
      SELECT term_id, COALESCE(SUM(hours), 0) AS total
      FROM service_hours
      WHERE LOWER(type) = 'task'
      GROUP BY term_id
    ) sh ON sh.term_id = t.id
    ORDER BY t.is_active DESC, t.id DESC
  `);

  const formatTerm = (row) => ({
    id: row.id,
    year: row.year,
    term: row.term || '',
    start_date: row.start_date || '',
    end_date: row.end_date || '',
    is_active: Boolean(row.is_active),
    archived_at: row.archived_at,
    archived_by: row.archived_by,
    summary: {
      events: row.events_count || 0,
      attendance_records: row.attendance_count || 0,
      task_hours_rendered: Math.round((row.task_hours_rendered || 0) * 100) / 100,
    },
  });

  const formatted = res.rows.map(formatTerm);
  const current = formatted.find((t) => t.is_active) || formatted[0] || {};
  const archived = formatted.filter((t) => !t.is_active);
  return { current, archived, all: formatted };
}

module.exports = {
  TERM_SCOPED_TABLES,
  ensureTermsSchema,
  getActiveTerm,
  getTermById,
  resolveTerm,
  assertActiveTermWrite,
  requireActiveTerm,
  snapshotTermUsers,
  getAllTermsWithSummary,
};
