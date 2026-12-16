const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const db = require('../config/database');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { logActivity } = require('../utils/activityLogger');
const { DEFAULT_POLICIES, DEFAULT_ANNOUNCEMENT, getSetting, setSetting } = require('../utils/appSettings');
const { getActiveTerm, getAllTermsWithSummary } = require('../utils/termContext');
const { issueOtpForUser, verifyOtpForEmail } = require('../utils/passwordResetOtp');

const router = express.Router();

const ensureSettingsTable = async () => {
  await db.query(`
    CREATE TABLE IF NOT EXISTS system_settings (
      key VARCHAR(100) PRIMARY KEY,
      value JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
};

const splitName = (fullName) => {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: '' };
  const last = parts.pop();
  return { first: parts.join(' '), last };
};

let profileColumnsEnsured = false;
const ensureProfileColumns = async () => {
  if (profileColumnsEnsured) return;
  await db.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS middle_name VARCHAR(100),
      ADD COLUMN IF NOT EXISTS phone VARCHAR(30),
      ADD COLUMN IF NOT EXISTS address VARCHAR(255),
      ADD COLUMN IF NOT EXISTS gender VARCHAR(30)
  `);
  profileColumnsEnsured = true;
};

const updateMeSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  first_name: z.string().trim().min(1, 'First name is required').max(100).optional(),
  middle_name: z.string().trim().max(100).optional().default(''),
  last_name: z.string().trim().max(100).optional().default(''),
  email: z.string().trim().email('Valid email is required').max(255),
  phone: z.string().trim().max(30).optional().default(''),
  address: z.string().trim().max(255).optional().default(''),
  gender: z.string().trim().max(30).optional().default(''),
});

const updatePasswordSchema = z.object({
  current: z.string().min(1, 'Current password is required'),
  next: z.string().min(8, 'New password must be at least 8 characters').max(100),
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
});

const academicYearSchema = z.object({
  year: z.string().trim().min(1, 'Academic year is required').max(50),
  term: z.string().trim().max(50).optional(),
  start_date: z.string().trim().optional(),
  end_date: z.string().trim().optional(),
});

// GET /api/me
router.get('/me', authenticateToken, async (req, res) => {
  try {
    await ensureProfileColumns();
    const result = await db.query(
      `SELECT id, student_id, first_name, middle_name, last_name, email, role, year_level, section, phone, address, gender
       FROM users
       WHERE id = $1`,
      [req.user.id]
    );
    const u = result.rows[0];
    if (!u) return res.json(req.user);
    return res.json({
      ...req.user,
      schoolId: u.student_id,
      firstName: u.first_name || '',
      middleName: u.middle_name || '',
      lastName: u.last_name || '',
      name: [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' ').trim(),
      email: u.email,
      role: (u.role || '').toUpperCase(),
      yearLevel: u.year_level || null,
      yearSection: u.section || null,
      phone: u.phone || '',
      address: u.address || '',
      gender: u.gender || '',
    });
  } catch (error) {
    console.error('Get profile error:', error);
    return res.json(req.user);
  }
});

// PUT /api/me
router.put('/me', authenticateToken, async (req, res) => {
  try {
    await ensureProfileColumns();
    const parsed = updateMeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid profile data' });
    }

    const { name, first_name, middle_name, last_name, email, phone, address, gender } = parsed.data;
    let first = (first_name || '').trim();
    const middle = (middle_name || '').trim();
    let last = (last_name || '').trim();
    if (!first && name) {
      const split = splitName(name);
      first = split.first;
      last = split.last;
    }
    if (!first) {
      return res.status(400).json({ error: 'First name is required' });
    }

    const existing = await db.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id != $2',
      [email, req.user.id]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Email is already in use' });
    }

    const result = await db.query(
      `UPDATE users
       SET first_name = $1, middle_name = $2, last_name = $3, email = $4, phone = $5, address = $6, gender = $7, updated_at = CURRENT_TIMESTAMP
       WHERE id = $8
       RETURNING id, student_id, first_name, middle_name, last_name, email, role, year_level, section, phone, address, gender`,
      [first, middle || null, last, email, phone || null, address || null, gender || null, req.user.id]
    );

    const u = result.rows[0];
    res.json({
      id: u.id,
      schoolId: u.student_id,
      firstName: u.first_name || '',
      middleName: u.middle_name || '',
      lastName: u.last_name || '',
      name: [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' ').trim(),
      email: u.email,
      role: (u.role || '').toUpperCase(),
      yearLevel: u.year_level || null,
      yearSection: u.section || null,
      phone: u.phone || '',
      address: u.address || '',
      gender: u.gender || '',
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// POST /api/me/password/send-otp
router.post('/me/password/send-otp', authenticateToken, async (req, res) => {
  try {
    const userRes = await db.query(
      'SELECT id, email, first_name FROM users WHERE id = $1',
      [req.user.id]
    );
    const user = userRes.rows[0];
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { expiresInMinutes } = await issueOtpForUser(user);
    res.json({
      message: 'A 6-digit verification code has been sent to your email.',
      email: user.email,
      expiresInMinutes,
    });
  } catch (error) {
    console.error('Send password change OTP error:', error);
    res.status(error.statusCode || 500).json({
      error: error.message || 'Failed to send verification code',
      ...(error.retryAfter ? { retryAfter: error.retryAfter } : {}),
    });
  }
});

// PUT /api/me/password
router.put('/me/password', authenticateToken, async (req, res) => {
  try {
    const parsed = updatePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid password data' });
    }

    const { current, next, otp } = parsed.data;
    const userRes = await db.query('SELECT email, password_hash FROM users WHERE id = $1', [req.user.id]);
    const row = userRes.rows[0];
    if (!row) {
      return res.status(404).json({ error: 'User not found' });
    }

    const valid = await bcrypt.compare(current, row.password_hash);
    if (!valid) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }

    const otpResult = await verifyOtpForEmail(row.email, otp, { consume: true });
    if (!otpResult.ok) {
      return res.status(otpResult.status).json({ error: otpResult.error });
    }

    const nextHash = await bcrypt.hash(next, 12);
    await db.query(
      'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [nextHash, req.user.id]
    );

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to update password' });
  }
});

// GET /api/settings/terms
router.get('/settings/terms', authenticateToken, async (req, res) => {
  try {
    const terms = await getAllTermsWithSummary();
    if ((req.user?.role || '').toUpperCase() === 'STUDENT') {
      const memberRes = await db.query(
        `SELECT DISTINCT term_id FROM (
           SELECT term_id FROM term_users WHERE user_id = $1
           UNION
           SELECT term_id FROM attendance WHERE user_id = $1
           UNION
           SELECT term_id FROM service_hours WHERE user_id = $1
           UNION
           SELECT term_id FROM task_applications WHERE user_id = $1
         ) t
         WHERE term_id IS NOT NULL`,
        [req.user.id]
      );
      const allowedIds = new Set(memberRes.rows.map((r) => r.term_id));
      const archived = (terms.archived || []).filter((t) => allowedIds.has(t.id));
      const all = [terms.current, ...archived].filter((t) => t && t.id);
      return res.json({ current: terms.current, archived, all });
    }
    res.json(terms);
  } catch (error) {
    console.error('Get terms error:', error);
    res.status(500).json({ error: 'Failed to fetch terms' });
  }
});

// GET /api/settings/academic-year
router.get('/settings/academic-year', authenticateToken, async (req, res) => {
  try {
    const active = await getActiveTerm();
    if (active) {
      return res.json({
        id: active.id,
        year: active.year,
        term: active.term || '',
        start_date: active.start_date || '',
        end_date: active.end_date || '',
      });
    }
    await ensureSettingsTable();
    const result = await db.query(
      "SELECT value FROM system_settings WHERE key = 'academic_year'"
    );
    res.json(result.rows[0]?.value || { year: '', term: '', start_date: '', end_date: '' });
  } catch (error) {
    console.error('Get academic year error:', error);
    res.status(500).json({ error: 'Failed to fetch academic year settings' });
  }
});

// PUT /api/settings/academic-year
router.put('/settings/academic-year', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const parsed = academicYearSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid academic year data' });
    }

    await ensureSettingsTable();
    const value = {
      year: parsed.data.year,
      term: parsed.data.term || '',
      start_date: parsed.data.start_date || '',
      end_date: parsed.data.end_date || '',
    };

    await db.query(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('academic_year', $1::jsonb, CURRENT_TIMESTAMP)
       ON CONFLICT (key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = CURRENT_TIMESTAMP`,
      [JSON.stringify(value)]
    );

    const active = await getActiveTerm();
    if (active) {
      await db.query(
        `UPDATE terms SET year = $1, term = $2, start_date = $3, end_date = $4 WHERE id = $5`,
        [value.year, value.term, value.start_date, value.end_date, active.id]
      );
    }

    await logActivity({
      user: req.user,
      action: 'settings.update_academic_year',
      entityType: 'settings',
      details: value,
    });

    res.json(value);
  } catch (error) {
    console.error('Save academic year error:', error);
    res.status(500).json({ error: 'Failed to save academic year settings' });
  }
});

const policiesSchema = z.object({
  default_frc_penalty: z.coerce.number().int().min(0).max(100),
  default_event_penalty: z.coerce.number().int().min(0).max(100),
  default_required_hours: z.coerce.number().int().min(0).max(1000).optional(),
  default_allow_half_credit: z.coerce.boolean(),
  allow_student_logged_tasks: z.coerce.boolean(),
  max_impromptu_hours: z.coerce.number().int().min(1).max(100),
  lock_past_attendance: z.coerce.boolean(),
  frc_exempt_sections: z
    .array(
      z.object({
        year_level: z.coerce.number().int().nullable().optional().default(null),
        section: z.string().trim().min(1).max(50),
      })
    )
    .optional()
    .default([]),
});

// GET /api/settings/policies
router.get('/settings/policies', authenticateToken, async (req, res) => {
  try {
    await ensureSettingsTable();
    const policies = await getSetting('app_policies', DEFAULT_POLICIES);
    res.json(policies);
  } catch (error) {
    console.error('Get policies error:', error);
    res.status(500).json({ error: 'Failed to fetch policy settings' });
  }
});

// PUT /api/settings/policies
router.put('/settings/policies', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const parsed = policiesSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid policy settings' });
    }
    await ensureSettingsTable();
    await setSetting('app_policies', parsed.data);
    await logActivity({
      user: req.user,
      action: 'settings.update_policies',
      entityType: 'settings',
      details: parsed.data,
    });
    res.json(parsed.data);
  } catch (error) {
    console.error('Save policies error:', error);
    res.status(500).json({ error: 'Failed to save policy settings' });
  }
});

const announcementSchema = z.object({
  enabled: z.coerce.boolean(),
  title: z.string().trim().max(120).optional().default(''),
  message: z.string().trim().max(500).optional().default(''),
  variant: z.enum(['info', 'warning', 'success']).optional().default('info'),
  show_on_login: z.coerce.boolean().optional().default(false),
});

// GET /api/settings/announcement (public so Login page can display it)
router.get('/settings/announcement', async (req, res) => {
  try {
    await ensureSettingsTable();
    const announcement = await getSetting('announcement', DEFAULT_ANNOUNCEMENT);
    res.json(announcement);
  } catch (error) {
    console.error('Get announcement error:', error);
    res.status(500).json({ error: 'Failed to fetch announcement' });
  }
});

// PUT /api/settings/announcement
router.put('/settings/announcement', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid announcement data' });
    }
    await ensureSettingsTable();
    await setSetting('announcement', parsed.data);
    await logActivity({
      user: req.user,
      action: 'settings.update_announcement',
      entityType: 'settings',
      details: parsed.data,
    });
    res.json(parsed.data);
  } catch (error) {
    console.error('Save announcement error:', error);
    res.status(500).json({ error: 'Failed to save announcement' });
  }
});

module.exports = router;
