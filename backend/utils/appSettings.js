const db = require('../config/database');

const DEFAULT_POLICIES = {
  default_frc_penalty: 3,
  default_event_penalty: 10,
  default_allow_half_credit: false,
  allow_student_logged_tasks: true,
  max_impromptu_hours: 8,
  lock_past_attendance: false,
  frc_exempt_sections: [],
};

function makeSectionKey(yearLevel, section) {
  const sec = String(section || '').trim().toLowerCase();
  if (!sec) return '';
  const yr = yearLevel == null || yearLevel === '' ? '' : String(Number(yearLevel));
  return `${yr}|${sec}`;
}

function buildExemptSectionSet(exemptSections) {
  const list = Array.isArray(exemptSections) ? exemptSections : [];
  return new Set(
    list
      .map((item) => makeSectionKey(item?.year_level, item?.section))
      .filter(Boolean)
  );
}

function isStudentFrcExempt(student, event, exemptSetOrList) {
  if (!event || String(event.type || '').toUpperCase() !== 'FRC') return false;
  const set = exemptSetOrList instanceof Set ? exemptSetOrList : buildExemptSectionSet(exemptSetOrList);
  if (set.size === 0) return false;
  const yr = student?.year_level ?? student?.yearLevel ?? null;
  const sec = student?.section ?? student?.yearSection ?? '';
  const key = makeSectionKey(yr, sec);
  return Boolean(key && set.has(key));
}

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
  makeSectionKey,
  buildExemptSectionSet,
  isStudentFrcExempt,
};
