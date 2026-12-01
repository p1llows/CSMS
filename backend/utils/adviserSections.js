const db = require('../config/database');

/**
 * Normalize an array of { year_level, section } objects, removing blanks and duplicates.
 */
function normalizeSections(sections = []) {
  const seen = new Set();
  const result = [];
  for (const item of sections) {
    if (!item || typeof item.section !== 'string') continue;
    const section = item.section.trim();
    if (!section) continue;
    const yearLevel = item.year_level != null && item.year_level !== '' ? Number(item.year_level) : null;
    const key = `${yearLevel ?? 0}|${section.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ year_level: yearLevel, section });
  }
  return result;
}

async function getAdvisedSections(facultyId) {
  const res = await db.query(
    `SELECT year_level, section
     FROM faculty_adviser_sections
     WHERE faculty_id = $1
     ORDER BY year_level ASC NULLS LAST, section ASC`,
    [facultyId]
  );
  return res.rows.map((r) => ({
    year_level: r.year_level ?? null,
    section: r.section,
  }));
}

async function getAdvisedSectionsMap(facultyIds = []) {
  const map = new Map();
  if (!facultyIds.length) return map;
  const res = await db.query(
    `SELECT faculty_id, year_level, section
     FROM faculty_adviser_sections
     WHERE faculty_id = ANY($1::int[])
     ORDER BY year_level ASC NULLS LAST, section ASC`,
    [facultyIds]
  );
  for (const row of res.rows) {
    if (!map.has(row.faculty_id)) map.set(row.faculty_id, []);
    map.get(row.faculty_id).push({
      year_level: row.year_level ?? null,
      section: row.section,
    });
  }
  return map;
}

async function setAdvisedSections(facultyId, sections = []) {
  const normalized = normalizeSections(sections);
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM faculty_adviser_sections WHERE faculty_id = $1', [facultyId]);
    for (const s of normalized) {
      await client.query(
        `INSERT INTO faculty_adviser_sections (faculty_id, year_level, section)
         VALUES ($1, $2, $3)`,
        [facultyId, s.year_level, s.section]
      );
    }
    await client.query('COMMIT');
    return normalized;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  getAdvisedSections,
  getAdvisedSectionsMap,
  setAdvisedSections,
};
