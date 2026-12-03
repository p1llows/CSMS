const db = require('../config/database');

const DEFAULT_POLICIES = {
  default_frc_penalty: 3,
  default_event_penalty: 10,
  default_required_hours: 120,
  default_allow_half_credit: false,
  allow_student_logged_tasks: true,
  max_impromptu_hours: 8,
  lock_past_attendance: false,
};

const DEFAULT_ANNOUNCEMENT = {
  enabled: false,
  title: '',
  message: '',
  variant: 'info',
  show_on_login: false,
};

async function getSetting(key, fallback = {}) {
  const res = await db.query('SELECT value FROM system_settings WHERE key = $1', [key]);
  const val = res.rows[0]?.value;
  if (!val || typeof val !== 'object') return { ...fallback };
  return Array.isArray(fallback) ? (Array.isArray(val) ? val : [...fallback]) : { ...fallback, ...val };
}

async function setSetting(key, value) {
  await db.query(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES ($1, $2::jsonb, CURRENT_TIMESTAMP)
     ON CONFLICT (key)
     DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
    [key, JSON.stringify(value)]
  );
  return value;
}

module.exports = {
  DEFAULT_POLICIES,
  DEFAULT_ANNOUNCEMENT,
  getSetting,
  setSetting,
};
