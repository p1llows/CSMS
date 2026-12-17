const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const XLSX = require('xlsx');
const db = require('../config/database');
const { authenticateToken, requireAdminOrFaculty, requireAdmin } = require('../middleware/auth');
const { paginationSchema, userCreateSchema, userUpdateSchema } = require('../utils/validation');
const { getAdvisedSections, getAdvisedSectionsMap, setAdvisedSections } = require('../utils/adviserSections');
const { logActivity } = require('../utils/activityLogger');
const { requireActiveTerm, resolveTerm } = require('../utils/termContext');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

let middleNameColumnEnsured = false;
const ensureMiddleNameColumn = async () => {
  if (middleNameColumnEnsured) return;
  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS middle_name VARCHAR(100)');
  middleNameColumnEnsured = true;
};

const normalizeUploadKey = (k) => (k || '').toString().trim().toLowerCase();

const SUMMARY_ROW_PREFIX_RE = /^(bscs student directory|total records:|year level|1st year|2nd year|3rd year|4th year|unassigned year|grand total)/i;

/**
 * Parse an uploaded Excel (.xlsx/.xls) or UTF-8 CSV buffer into worksheet rows.
 */
function readUploadedRows(file) {
  const isCsv =
    (file.originalname || '').toLowerCase().endsWith('.csv') ||
    (file.mimetype || '').toLowerCase().includes('csv');
  const workbook = isCsv
    ? XLSX.read(file.buffer.toString('utf8').replace(/^\uFEFF/, ''), { type: 'string' })
    : XLSX.read(file.buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return null;
  const worksheet = workbook.Sheets[sheetName];
  return XLSX.utils.sheet_to_json(worksheet, { defval: '' });
}

/**
 * Normalize a student row from either `Student Name`/`Name` or
 * `First Name`/`Middle Name`/`Last Name` columns.
 */
function parseStudentUploadRow(raw) {
  const map = {};
  for (const key of Object.keys(raw || {})) {
    map[normalizeUploadKey(key)] = raw[key];
  }

  const fullName = (map['student name'] || map['name'] || '').toString().trim();
  const firstNameRaw = (map['first name'] || map['firstname'] || map['first_name'] || '').toString().trim();
  const middleNameRaw = (map['middle name'] || map['middlename'] || map['middle_name'] || '').toString().trim();
  const lastNameRaw = (map['last name'] || map['lastname'] || map['last_name'] || '').toString().trim();
  const section = (map['section'] || '').toString().trim() || null;
  const yearLevelVal = (map['year level'] || map['year'] || '').toString().trim();
  const email = (map['email'] || '').toString().trim();
  const studentId = (map['student id number'] || map['student id'] || map['school id'] || '').toString().trim();

  if (!fullName && !firstNameRaw && !lastNameRaw && !email && !studentId && !yearLevelVal && !section) {
    return { skip: true };
  }
  if (!email && SUMMARY_ROW_PREFIX_RE.test(studentId)) {
    return { skip: true };
  }

  let first_name = '';
  const middle_name = middleNameRaw || null;
  let last_name = '';
  if (firstNameRaw || lastNameRaw) {
    first_name = firstNameRaw;
    last_name = lastNameRaw;
  } else if (fullName) {
    const parts = fullName.split(/\s+/).filter(Boolean);
    first_name = parts[0] || '';
    last_name = parts.slice(1).join(' ') || '';
  }

  if ((!first_name && !last_name) || !email || !studentId) {
    return { error: 'Missing required fields (Name, Email, Student ID)' };
  }

  let year_level = null;
  if (yearLevelVal !== '') {
    const n = Number(yearLevelVal);
    if (!Number.isNaN(n)) year_level = n;
  }

  return { studentId, email, first_name, middle_name, last_name, year_level, section };
}

async function hashPasswordsInBatches(items, rounds = 10, batchSize = 20) {
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (item) => {
        item.password_hash = await bcrypt.hash(item.studentId, rounds);
      })
    );
  }
}

// Bulk sync students via Excel/CSV (Admin only)
router.post('/bulk-sync', authenticateToken, requireAdmin, requireActiveTerm, upload.single('file'), async (req, res) => {
  try {
    await ensureMiddleNameColumn();
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const rows = readUploadedRows(req.file);
    if (!rows) return res.status(400).json({ error: 'Uploaded workbook is empty' });

    const totalRows = rows.length;
    const rawOffset = Number.parseInt(req.query.offset, 10);
    const rawLimit = Number.parseInt(req.query.limit, 10);
    const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : totalRows;
    const skipDelete = String(req.query.skipDelete || '').toLowerCase() === 'true';
    const slice = rows.slice(offset, offset + limit);

    const results = {
      created: 0,
      updated: 0,
      deleted: 0,
      notDeletedDueToRelations: 0,
      errors: 0,
      details: [],
      totalRows,
      processedEnd: offset + slice.length,
      hasMore: offset + slice.length < totalRows,
    };

    const existingUsersRes = await db.query(
      `SELECT id, LOWER(student_id) AS sid, LOWER(email) AS em FROM users`
    );
    const byStudentId = new Map();
    const byEmail = new Map();
    for (const u of existingUsersRes.rows) {
      if (u.sid) byStudentId.set(u.sid, u.id);
      if (u.em) byEmail.set(u.em, u.id);
    }

    const toUpdate = [];
    const toInsert = [];
    const seenIds = new Set();
    const seenEmails = new Set();

    for (let i = 0; i < slice.length; i++) {
      const rowNum = offset + i + 2;
      const parsed = parseStudentUploadRow(slice[i]);
      if (parsed.skip) continue;
      if (parsed.error) {
        results.errors++;
        results.details.push({ row: rowNum, status: 'error', reason: parsed.error });
        continue;
      }

      const idKey = parsed.studentId.toLowerCase();
      const emailKey = parsed.email.toLowerCase();
      if (seenIds.has(idKey) || seenEmails.has(emailKey)) {
        continue;
      }
      seenIds.add(idKey);
      seenEmails.add(emailKey);

      const existingId = byStudentId.get(idKey) || byEmail.get(emailKey);
      if (existingId) {
        toUpdate.push({ ...parsed, id: existingId, rowNum });
      } else {
        toInsert.push({ ...parsed, rowNum });
      }
    }

    // Batch update existing users
    if (toUpdate.length > 0) {
      const values = [];
      const placeholders = toUpdate.map((item, idx) => {
        const base = idx * 8;
        values.push(
          item.id,
          item.studentId,
          item.email,
          item.first_name,
          item.middle_name,
          item.last_name,
          item.year_level,
          item.section
        );
        return `($${base + 1}::int, $${base + 2}::varchar, $${base + 3}::varchar, $${base + 4}::varchar, $${base + 5}::varchar, $${base + 6}::varchar, $${base + 7}::int, $${base + 8}::varchar)`;
      });

      await db.query(
        `UPDATE users AS u
         SET role = 'student',
             student_id = v.student_id,
             email = v.email,
             first_name = v.first_name,
             middle_name = v.middle_name,
             last_name = v.last_name,
             year_level = v.year_level,
             section = v.section,
             updated_at = CURRENT_TIMESTAMP
         FROM (VALUES ${placeholders.join(', ')}) AS v(id, student_id, email, first_name, middle_name, last_name, year_level, section)
         WHERE u.id = v.id`,
        values
      );

      for (const item of toUpdate) {
        results.updated++;
        results.details.push({ row: item.rowNum, status: 'updated', student_id: item.studentId, email: item.email });
      }
    }

    // Hash and batch insert new users
    if (toInsert.length > 0) {
      await hashPasswordsInBatches(toInsert, 10, 20);
      const values = [];
      const placeholders = toInsert.map((item, idx) => {
        const base = idx * 8;
        values.push(
          item.studentId,
          item.email,
          item.password_hash,
          item.first_name,
          item.middle_name,
          item.last_name,
          item.year_level,
          item.section
        );
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, 'student', $${base + 7}, $${base + 8})`;
      });

      const insertRes = await db.query(
        `INSERT INTO users (student_id, email, password_hash, first_name, middle_name, last_name, role, year_level, section)
         VALUES ${placeholders.join(', ')}
         ON CONFLICT DO NOTHING
         RETURNING email`,
        values
      );
      const insertedEmails = new Set(insertRes.rows.map((r) => String(r.email || '').toLowerCase()));
      for (const item of toInsert) {
        if (insertedEmails.has(item.email.toLowerCase())) {
          results.created++;
          results.details.push({ row: item.rowNum, status: 'created', student_id: item.studentId, email: item.email });
        } else {
          results.errors++;
          results.details.push({ row: item.rowNum, status: 'error', reason: 'Conflict by email or student ID' });
        }
      }
    }

    // Delete pass only on the final chunk (using all rows in the workbook)
    if (!skipDelete) {
      const fileStudentIds = new Set();
      const fileEmails = new Set();
      for (const r of rows) {
        const parsed = parseStudentUploadRow(r);
        if (!parsed.skip && !parsed.error) {
          fileStudentIds.add(parsed.studentId.toLowerCase());
          fileEmails.add(parsed.email.toLowerCase());
        }
      }

      const existingStudentsRes = await db.query(
        `SELECT id, student_id, email FROM users WHERE LOWER(role) = 'student'`
      );
      for (const s of existingStudentsRes.rows) {
        const sid = (s.student_id || '').toString().trim().toLowerCase();
        const em = (s.email || '').toString().trim().toLowerCase();
        const inFile = (sid && fileStudentIds.has(sid)) || (em && fileEmails.has(em));
        if (inFile) continue;
        try {
          await db.query('DELETE FROM users WHERE id = $1', [s.id]);
          results.deleted++;
        } catch {
          results.notDeletedDueToRelations++;
          results.details.push({ id: s.id, status: 'not_deleted', reason: 'Related records exist' });
        }
      }
    }

    res.json({ summary: results });
  } catch (error) {
    console.error('Bulk sync error:', error);
    res.status(500).json({ error: 'Failed to process bulk sync' });
  }
});

// Get distinct student year_level + section pairs (Admin/Faculty)
router.get('/sections', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT DISTINCT year_level, TRIM(section) AS section
       FROM users
       WHERE LOWER(role) = 'student'
         AND section IS NOT NULL
         AND TRIM(section) <> ''
       ORDER BY year_level ASC NULLS LAST, section ASC`
    );
    res.json({
      sections: result.rows.map((r) => ({
        year_level: r.year_level ?? null,
        section: r.section,
      })),
    });
  } catch (error) {
    console.error('Get sections error:', error);
    res.status(500).json({ error: 'Failed to fetch sections' });
  }
});

// Get users (Admin/Faculty only)
router.get('/', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const { page, limit } = paginationSchema.parse(req.query);
    const { role, search, all } = req.query;
    const fetchAll = String(all || '').toLowerCase() === 'true';
    const { term, isArchived } = await resolveTerm(req);

    const conditions = [];
    const params = [];
    let paramIdx = 1;

    if (isArchived) {
      conditions.push(`term_id = $${paramIdx++}`);
      params.push(term.id);
    }

    if (role) {
      conditions.push(`LOWER(role) = $${paramIdx++}`);
      params.push(role.toString().toLowerCase());
    }

    if (search) {
      conditions.push(`(first_name ILIKE $${paramIdx} OR last_name ILIKE $${paramIdx} OR email ILIKE $${paramIdx} OR student_id ILIKE $${paramIdx})`);
      params.push(`%${search}%`);
      paramIdx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * limit;
    const tableName = isArchived ? 'term_users' : 'users';
    const idSelect = isArchived ? 'user_id AS id' : 'id';

    const countRes = await db.query(`SELECT COUNT(*)::int AS total FROM ${tableName} ${whereClause}`, params);
    const total = countRes.rows[0]?.total || 0;

    const sboSelect = isArchived ? 'false AS is_sbo' : 'COALESCE(is_sbo, false) AS is_sbo';
    const middleSelect = isArchived ? 'NULL AS middle_name' : 'middle_name';
    if (!isArchived) await ensureMiddleNameColumn();

    let selectSql = `
      SELECT ${idSelect}, student_id, first_name, ${middleSelect}, last_name, email, role, year_level, section, ${sboSelect}, created_at
      FROM ${tableName}
      ${whereClause}
      ORDER BY last_name ASC, first_name ASC
    `;
    if (!fetchAll) {
      selectSql += ` LIMIT $${paramIdx++} OFFSET $${paramIdx++}`;
      params.push(limit, offset);
    }

    const result = await db.query(selectSql, params);
    const facultyIds = result.rows
      .filter((u) => (u.role || '').toLowerCase() === 'faculty')
      .map((u) => u.id);
    const advisedMap = await getAdvisedSectionsMap(facultyIds);

    const mapped = result.rows.map(u => {
      const roleUpper = (u.role || '').toUpperCase();
      return {
        id: u.id,
        schoolId: u.student_id,
        name: [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' ').trim(),
        email: u.email,
        role: roleUpper,
        department: null,
        yearLevel: u.year_level ?? null,
        yearSection: u.section || null,
        advisedSections: roleUpper === 'FACULTY' ? (advisedMap.get(u.id) || []) : [],
        isSbo: Boolean(u.is_sbo) && roleUpper === 'STUDENT',
        is_sbo: Boolean(u.is_sbo) && roleUpper === 'STUDENT',
        createdAt: u.created_at,
        first_name: u.first_name,
        middle_name: u.middle_name || '',
        middleName: u.middle_name || '',
        last_name: u.last_name,
        student_id: u.student_id,
        section: u.section
      };
    });

    res.json({
      users: mapped,
      pagination: {
        page: fetchAll ? 1 : page,
        limit: fetchAll ? total : limit,
        total,
        pages: fetchAll ? 1 : Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// Get user by ID
router.get('/:id', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const { id } = req.params;

    const result = await db.query(
      `SELECT id, student_id, first_name, last_name, email, role, year_level, section, created_at
       FROM users 
       WHERE id = $1`,
      [Number(id)]
    );

    const user = result.rows[0];
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const roleUpper = (user.role || '').toUpperCase();
    const advisedSections = roleUpper === 'FACULTY' ? await getAdvisedSections(user.id) : [];

    res.json({
      user: {
        id: user.id,
        schoolId: user.student_id,
        name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim(),
        email: user.email,
        role: roleUpper,
        department: null,
        yearLevel: user.year_level ?? null,
        yearSection: user.section || null,
        advisedSections,
        createdAt: user.created_at
      }
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// Create user (Admin only)
router.post('/', authenticateToken, requireAdmin, requireActiveTerm, async (req, res) => {
  try {
    const input = userCreateSchema.parse(req.body);

    const existingRes = await db.query(
      `SELECT id FROM users WHERE email = $1 OR (student_id = $2 AND student_id IS NOT NULL)`,
      [input.email, input.student_id || null]
    );

    if (existingRes.rows.length > 0) {
      return res.status(400).json({ error: 'User with this email or school ID already exists' });
    }

    const password_hash = await bcrypt.hash(input.password, 12);

    await ensureMiddleNameColumn();
    const isSboValue = input.role === 'STUDENT' ? Boolean(input.is_sbo) : false;

    const insertRes = await db.query(
      `INSERT INTO users (student_id, first_name, middle_name, last_name, email, role, section, year_level, is_sbo, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, student_id, first_name, middle_name, last_name, email, role, year_level, section, is_sbo, created_at`,
      [
        input.student_id || null,
        input.first_name,
        input.middle_name ? input.middle_name.trim() || null : null,
        input.last_name,
        input.email,
        input.role.toLowerCase(),
        input.section ?? null,
        input.year_level ?? null,
        isSboValue,
        password_hash
      ]
    );

    const created = insertRes.rows[0];
    const roleUpper = (created.role || '').toUpperCase();
    const advisedSections =
      roleUpper === 'FACULTY' && Array.isArray(input.advised_sections)
        ? await setAdvisedSections(created.id, input.advised_sections)
        : [];

    const mappedUser = {
      id: created.id,
      schoolId: created.student_id,
      name: [created.first_name, created.middle_name, created.last_name].filter(Boolean).join(' ').trim(),
      first_name: created.first_name,
      middle_name: created.middle_name || '',
      middleName: created.middle_name || '',
      last_name: created.last_name,
      email: created.email,
      role: roleUpper,
      department: null,
      yearLevel: created.year_level ?? null,
      yearSection: created.section || null,
      advisedSections,
      isSbo: Boolean(created.is_sbo) && roleUpper === 'STUDENT',
      is_sbo: Boolean(created.is_sbo) && roleUpper === 'STUDENT',
      createdAt: created.created_at
    };

    logActivity({
      user: req.user,
      action: 'user.create',
      entityType: 'user',
      entityId: mappedUser.id,
      details: {
        name: mappedUser.name,
        email: mappedUser.email,
        role: mappedUser.role,
        school_id: mappedUser.schoolId || null,
        year_level: mappedUser.yearLevel,
        section: mappedUser.yearSection,
      },
    });

    res.status(201).json({ user: mappedUser });
  } catch (error) {
    console.error('Create user error:', error);
    if (error.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    res.status(500).json({ error: 'Failed to create user' });
  }
});

// Update user (Admin only)
router.put('/:id', authenticateToken, requireAdmin, requireActiveTerm, async (req, res) => {
  try {
    await ensureMiddleNameColumn();
    const { id } = req.params;
    const input = userUpdateSchema.parse(req.body);

    const prevRes = await db.query('SELECT * FROM users WHERE id = $1', [Number(id)]);
    if (prevRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const prevUser = prevRes.rows[0];

    const updates = [];
    const params = [];
    let paramIdx = 1;

    if (input.first_name !== undefined) {
      updates.push(`first_name = $${paramIdx++}`);
      params.push(input.first_name);
    }
    if (input.middle_name !== undefined) {
      updates.push(`middle_name = $${paramIdx++}`);
      params.push(input.middle_name ? input.middle_name.trim() || null : null);
    }
    if (input.last_name !== undefined) {
      updates.push(`last_name = $${paramIdx++}`);
      params.push(input.last_name);
    }
    if (input.email !== undefined) {
      updates.push(`email = $${paramIdx++}`);
      params.push(input.email);
    }
    if (input.role !== undefined) {
      updates.push(`role = $${paramIdx++}`);
      params.push(input.role.toLowerCase());
    }
    if (input.section !== undefined) {
      updates.push(`section = $${paramIdx++}`);
      params.push(input.section ?? null);
    }
    if (input.year_level !== undefined) {
      updates.push(`year_level = $${paramIdx++}`);
      params.push(input.year_level ?? null);
    }
    if (input.student_id !== undefined) {
      updates.push(`student_id = $${paramIdx++}`);
      params.push(input.student_id);
    }
    if (input.is_sbo !== undefined) {
      updates.push(`is_sbo = $${paramIdx++}`);
      params.push(input.role !== undefined && input.role !== 'STUDENT' ? false : Boolean(input.is_sbo));
    } else if (input.role !== undefined && input.role !== 'STUDENT') {
      updates.push(`is_sbo = $${paramIdx++}`);
      params.push(false);
    }
    if (input.password !== undefined) {
      const hash = await bcrypt.hash(input.password, 12);
      updates.push(`password_hash = $${paramIdx++}`);
      params.push(hash);
    }

    if (updates.length === 0) {
      const existing = await db.query('SELECT * FROM users WHERE id = $1', [Number(id)]);
      if (existing.rows.length === 0) return res.status(404).json({ error: 'User not found' });
      const u = existing.rows[0];
      const roleUpper = (u.role || '').toUpperCase();
      let advisedSections = [];
      if (roleUpper === 'FACULTY') {
        advisedSections =
          input.advised_sections !== undefined
            ? await setAdvisedSections(u.id, input.advised_sections)
            : await getAdvisedSections(u.id);
      }
      return res.json({
        user: {
          id: u.id,
          schoolId: u.student_id,
          name: [u.first_name, u.last_name].filter(Boolean).join(' ').trim(),
          email: u.email,
          role: roleUpper,
          department: null,
          yearLevel: u.year_level ?? null,
          yearSection: u.section || null,
          advisedSections,
          createdAt: u.created_at
        }
      });
    }

    updates.push('updated_at = CURRENT_TIMESTAMP');
    params.push(Number(id));

    const updateSql = `
      UPDATE users 
      SET ${updates.join(', ')} 
      WHERE id = $${paramIdx} 
      RETURNING id, student_id, first_name, middle_name, last_name, email, role, year_level, section, is_sbo, created_at
    `;

    const result = await db.query(updateSql, params);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const updated = result.rows[0];
    const roleUpper = (updated.role || '').toUpperCase();
    let advisedSections = [];
    if (roleUpper === 'FACULTY') {
      advisedSections =
        input.advised_sections !== undefined
          ? await setAdvisedSections(updated.id, input.advised_sections)
          : await getAdvisedSections(updated.id);
    } else if (input.role !== undefined) {
      await setAdvisedSections(updated.id, []);
    }

    const updatedName = [updated.first_name, updated.middle_name, updated.last_name].filter(Boolean).join(' ').trim();
    const changes = [];
    const trackChange = (field, fromVal, toVal) => {
      const a = fromVal === undefined || fromVal === '' ? null : fromVal;
      const b = toVal === undefined || toVal === '' ? null : toVal;
      if (String(a ?? '') !== String(b ?? '')) {
        changes.push({ field, from: a, to: b });
      }
    };
    trackChange('first_name', prevUser.first_name, updated.first_name);
    trackChange('middle_name', prevUser.middle_name, updated.middle_name);
    trackChange('last_name', prevUser.last_name, updated.last_name);
    trackChange('email', prevUser.email, updated.email);
    trackChange('role', (prevUser.role || '').toUpperCase(), roleUpper);
    trackChange('school_id', prevUser.student_id, updated.student_id);
    trackChange('year_level', prevUser.year_level, updated.year_level);
    trackChange('section', prevUser.section, updated.section);
    trackChange('is_sbo', Boolean(prevUser.is_sbo), Boolean(updated.is_sbo));
    if (input.password !== undefined) {
      changes.push({ field: 'password', from: '••••••', to: 'Updated' });
    }

    logActivity({
      user: req.user,
      action: 'user.update',
      entityType: 'user',
      entityId: updated.id,
      details: {
        name: updatedName,
        email: updated.email,
        role: roleUpper,
        school_id: updated.student_id || null,
        year_level: updated.year_level ?? null,
        section: updated.section || null,
        changes,
      },
    });

    res.json({
      user: {
        id: updated.id,
        schoolId: updated.student_id,
        name: updatedName,
        email: updated.email,
        role: roleUpper,
        department: null,
        yearLevel: updated.year_level ?? null,
        yearSection: updated.section || null,
        advisedSections,
        first_name: updated.first_name,
        middle_name: updated.middle_name || '',
        middleName: updated.middle_name || '',
        last_name: updated.last_name,
        isSbo: Boolean(updated.is_sbo) && roleUpper === 'STUDENT',
        is_sbo: Boolean(updated.is_sbo) && roleUpper === 'STUDENT',
        createdAt: updated.created_at
      }
    });
  } catch (error) {
    console.error('Update user error:', error);
    if (error.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// Delete user (Admin only)
router.delete('/:id', authenticateToken, requireAdmin, requireActiveTerm, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await db.query(
      'DELETE FROM users WHERE id = $1 RETURNING id, first_name, last_name, email, role, student_id, year_level, section',
      [Number(id)]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const deleted = result.rows[0];
    const deletedName = [deleted.first_name, deleted.last_name].filter(Boolean).join(' ').trim();
    logActivity({
      user: req.user,
      action: 'user.delete',
      entityType: 'user',
      entityId: id,
      details: {
        name: deletedName || deleted.email,
        email: deleted.email,
        role: (deleted.role || '').toUpperCase(),
        school_id: deleted.student_id || null,
        year_level: deleted.year_level ?? null,
        section: deleted.section || null,
      },
    });
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Delete user error:', error);
    if (error.code === '23503') {
      return res.status(400).json({ error: 'Cannot delete user due to related records. Remove related data first.' });
    }
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// Bulk upload students via Excel/CSV (Admin only)
router.post('/bulk-upload', authenticateToken, requireAdmin, requireActiveTerm, upload.single('file'), async (req, res) => {
  try {
    await ensureMiddleNameColumn();
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const rows = readUploadedRows(req.file);
    if (!rows) return res.status(400).json({ error: 'Uploaded workbook is empty' });

    const totalRows = rows.length;
    const rawOffset = Number.parseInt(req.query.offset, 10);
    const rawLimit = Number.parseInt(req.query.limit, 10);
    const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 500) : totalRows;
    const slice = rows.slice(offset, offset + limit);

    const results = {
      created: 0,
      skippedDuplicates: 0,
      errors: 0,
      details: [],
      totalRows,
      processedEnd: offset + slice.length,
      hasMore: offset + slice.length < totalRows,
    };

    const existingRes = await db.query(
      `SELECT LOWER(email) AS email, LOWER(student_id) AS student_id FROM users`
    );
    const existingEmails = new Set(existingRes.rows.map((r) => r.email).filter(Boolean));
    const existingIds = new Set(existingRes.rows.map((r) => r.student_id).filter(Boolean));

    const toInsert = [];
    for (let i = 0; i < slice.length; i++) {
      const rowNum = offset + i + 2;
      const parsed = parseStudentUploadRow(slice[i]);
      if (parsed.skip) continue;
      if (parsed.error) {
        results.errors++;
        results.details.push({ row: rowNum, status: 'error', reason: parsed.error });
        continue;
      }

      const emailKey = parsed.email.toLowerCase();
      const idKey = parsed.studentId.toLowerCase();
      if (existingEmails.has(emailKey) || existingIds.has(idKey)) {
        results.skippedDuplicates++;
        results.details.push({ row: rowNum, status: 'skipped', reason: 'Duplicate by email or student ID' });
        continue;
      }

      existingEmails.add(emailKey);
      existingIds.add(idKey);
      toInsert.push({ ...parsed, rowNum });
    }

    // Hash passwords in parallel batches of 20 (cost 10 is fast & standard)
    await hashPasswordsInBatches(toInsert, 10, 20);

    // Batch insert into PostgreSQL
    if (toInsert.length > 0) {
      const values = [];
      const placeholders = toInsert.map((item, idx) => {
        const base = idx * 8;
        values.push(
          item.studentId,
          item.email,
          item.password_hash,
          item.first_name,
          item.middle_name,
          item.last_name,
          item.year_level,
          item.section
        );
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, 'student', $${base + 7}, $${base + 8})`;
      });

      const insertRes = await db.query(
        `INSERT INTO users (student_id, email, password_hash, first_name, middle_name, last_name, role, year_level, section)
         VALUES ${placeholders.join(', ')}
         ON CONFLICT DO NOTHING
         RETURNING student_id, email`,
        values
      );

      const insertedEmails = new Set(insertRes.rows.map((r) => String(r.email || '').toLowerCase()));
      for (const item of toInsert) {
        if (insertedEmails.has(item.email.toLowerCase())) {
          results.created++;
          results.details.push({ row: item.rowNum, status: 'created', student_id: item.studentId, email: item.email });
        } else {
          results.skippedDuplicates++;
          results.details.push({ row: item.rowNum, status: 'skipped', reason: 'Duplicate by email or student ID' });
        }
      }
    }

    res.json({ summary: results });
  } catch (error) {
    console.error('Bulk upload error:', error);
    res.status(500).json({ error: 'Failed to process bulk upload' });
  }
});

// Get students with stats
router.get('/students/stats', authenticateToken, requireAdminOrFaculty, async (req, res) => {
  try {
    const { page, limit } = paginationSchema.parse(req.query);
    const { search } = req.query;

    const conditions = ["LOWER(role) = 'student'"];
    const params = [];
    let paramIdx = 1;

    if (search) {
      conditions.push(`(first_name ILIKE $${paramIdx} OR last_name ILIKE $${paramIdx} OR student_id ILIKE $${paramIdx})`);
      params.push(`%${search}%`);
      paramIdx++;
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const offset = (page - 1) * limit;

    const countRes = await db.query(`SELECT COUNT(*)::int AS total FROM users ${whereClause}`, params);
    const total = countRes.rows[0]?.total || 0;

    const querySql = `
      SELECT id, student_id, first_name, last_name, email, section
      FROM users
      ${whereClause}
      ORDER BY last_name ASC, first_name ASC
      LIMIT $${paramIdx++} OFFSET $${paramIdx++}
    `;
    params.push(limit, offset);

    const usersRes = await db.query(querySql, params);
    const students = usersRes.rows;

    let renderedMap = {};
    let penaltyMap = {};

    if (students.length > 0) {
      const studentIds = students.map(s => s.id);
      const [renderedRes, penaltyRes] = await Promise.all([
        db.query(
          `SELECT user_id, COALESCE(SUM(hours), 0)::int AS total
           FROM service_hours
           WHERE user_id = ANY($1) AND LOWER(type) = 'task'
           GROUP BY user_id`,
          [studentIds]
        ),
        db.query(
          `SELECT user_id, COALESCE(SUM(hours), 0)::int AS total
           FROM service_hours
           WHERE user_id = ANY($1) AND LOWER(type) = 'penalty'
           GROUP BY user_id`,
          [studentIds]
        )
      ]);

      renderedMap = Object.fromEntries(renderedRes.rows.map(r => [r.user_id, r.total]));
      penaltyMap = Object.fromEntries(penaltyRes.rows.map(r => [r.user_id, r.total]));
    }

    const mapped = students.map(s => ({
      id: s.id,
      schoolId: s.student_id,
      name: [s.first_name, s.last_name].filter(Boolean).join(' ').trim(),
      email: s.email,
      department: null,
      yearSection: s.section || null,
      stats: {
        totalRenderedHours: renderedMap[s.id] || 0,
        totalPenaltyHours: penaltyMap[s.id] || 0,
        balanceHours: Math.max((penaltyMap[s.id] || 0) - (renderedMap[s.id] || 0), 0)
      }
    }));

    res.json({
      students: mapped,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    console.error('Get students with stats error:', error);
    res.status(500).json({ error: 'Failed to fetch student statistics' });
  }
});

module.exports = router;
