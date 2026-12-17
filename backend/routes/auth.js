const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const db = require('../config/database');
const { loginSchema, userCreateSchema } = require('../utils/validation');
const { authenticateToken, ensureSboColumn } = require('../middleware/auth');
const { getAdvisedSections } = require('../utils/adviserSections');
const { sendContactAdminEmail } = require('../utils/mailer');
const {
  verifyOtpForEmail,
  issueOtpForUser,
} = require('../utils/passwordResetOtp');

const router = express.Router();

const DURATION_UNITS_MS = { s: 1000, m: 60 * 1000, h: 60 * 60 * 1000, d: 24 * 60 * 60 * 1000 };

/**
 * Parse a JWT duration string (e.g. "4h", "30m", "1d", or numeric seconds) into milliseconds
 * so the auth cookie maxAge stays in sync with JWT_EXPIRES_IN.
 */
function parseDurationMs(raw, fallbackMs) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw * 1000;
  const trimmed = String(raw || '').trim().toLowerCase();
  if (!trimmed) return fallbackMs;
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const match = trimmed.match(/^(\d+)\s*([smhd])$/);
  if (!match) return fallbackMs;
  return Number(match[1]) * DURATION_UNITS_MS[match[2]];
}

const contactAdminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many support requests. Please try again in 15 minutes.' },
});

const contactAdminSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  studentId: z.string().trim().max(40).optional().default(''),
  email: z.string().trim().email('Please enter a valid email address').max(255),
  topic: z.enum(['Account Access', 'Password Reset', 'Missing Account', 'Other']).default('Account Access'),
  message: z.string().trim().min(5, 'Please enter a brief message (at least 5 characters)').max(2000),
});

async function resolveAdminContactEmail() {
  const envEmail = (process.env.ADMIN_CONTACT_EMAIL || '').trim();
  if (envEmail) return envEmail;
  const res = await db.query(
    `SELECT email FROM users WHERE LOWER(role) = 'admin' AND email IS NOT NULL ORDER BY id ASC LIMIT 1`
  );
  return res.rows[0]?.email || null;
}

// Login
router.post('/login', async (req, res) => {
  try {
    await ensureSboColumn();
    const { email, password } = loginSchema.parse(req.body);

    const result = await db.query(
      `SELECT id, student_id, first_name, last_name, email, role, year_level, section, COALESCE(is_sbo, false) AS is_sbo, password_hash
       FROM users
       WHERE email = $1`,
      [email]
    );

    const user = result.rows[0];
    if (!user || !await bcrypt.compare(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!process.env.JWT_SECRET) {
      console.error('Login error: JWT_SECRET is not set');
      return res.status(500).json({ error: 'Server misconfiguration: JWT secret missing' });
    }

    const jwtExpiresIn = process.env.JWT_EXPIRES_IN || '4h';
    const token = jwt.sign(
      { userId: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: jwtExpiresIn }
    );

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: parseDurationMs(jwtExpiresIn, 4 * 60 * 60 * 1000)
    });

    const baseRole = (user.role || '').toUpperCase();
    const isSbo = Boolean(user.is_sbo) && baseRole === 'STUDENT';
    const requestedView = String(req.headers['x-csms-view'] || '').toLowerCase();
    const roleUpper = isSbo ? (requestedView === 'admin' ? 'ADMIN' : 'STUDENT') : baseRole;
    const advisedSections = roleUpper === 'FACULTY' ? await getAdvisedSections(user.id) : [];

    // Map to frontend-expected shape while hiding password
    const mappedUser = {
      id: user.id,
      schoolId: user.student_id,
      name: [user.first_name, user.last_name].filter(Boolean).join(' ').trim(),
      email: user.email,
      role: roleUpper,
      baseRole,
      isSbo,
      department: null,
      yearLevel: user.year_level ?? null,
      year_level: user.year_level ?? null,
      section: user.section || null,
      yearSection: user.section || null,
      advisedSections,
    };

    res.json({ token, user: mappedUser });
  } catch (error) {
    console.error('Login error:', error);
    if (error.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    res.status(500).json({ error: 'Login failed' });
  }
});

// Register (Admin only)
router.post('/register', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Only admins can register users' });
    }

    const input = userCreateSchema.parse(req.body);

    // Check if user already exists by email or student_id
    const existing = await db.query(
      `SELECT id FROM users 
       WHERE email = $1 OR (student_id = $2 AND student_id IS NOT NULL)`,
      [input.email, input.student_id || null]
    );

    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'User with this email or school ID already exists' });
    }

    const password_hash = await bcrypt.hash(input.password, 12);

    const insertResult = await db.query(
      `INSERT INTO users (student_id, first_name, last_name, email, role, section, year_level, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, student_id, first_name, last_name, email, role, section, year_level, created_at`,
      [
        input.student_id || null,
        input.first_name,
        input.last_name,
        input.email,
        input.role.toLowerCase(),
        input.section || null,
        input.year_level ?? null,
        password_hash
      ]
    );

    const created = insertResult.rows[0];

    const mappedUser = {
      id: created.id,
      schoolId: created.student_id,
      name: [created.first_name, created.last_name].filter(Boolean).join(' ').trim(),
      email: created.email,
      role: (created.role || '').toUpperCase(),
      department: null,
      yearLevel: created.year_level ?? null,
      year_level: created.year_level ?? null,
      section: created.section || null,
      yearSection: created.section || null,
      createdAt: created.created_at
    };

    res.status(201).json({ user: mappedUser });
  } catch (error) {
    console.error('Registration error:', error);
    if (error.name === 'ZodError') {
      return res.status(400).json({ error: 'Invalid input', details: error.errors });
    }
    res.status(500).json({ error: 'Registration failed' });
  }
});

// Logout
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ message: 'Logged out successfully' });
});

// Get current user
router.get('/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

// Profile alias for frontend compatibility
router.get('/profile', authenticateToken, (req, res) => {
  res.json(req.user);
});

const sendOtpSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

const verifyOtpSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
});

const resetPasswordWithOtpSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(100),
});

// Send OTP for password reset
router.post('/forgot-password/send-otp', async (req, res) => {
  try {
    const parsed = sendOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid email address' });
    }

    const email = parsed.data.email;

    const userRes = await db.query(
      'SELECT id, email, first_name FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email]
    );
    const user = userRes.rows[0];

    // Do not reveal whether the email is registered
    if (!user) {
      return res.json({
        message: 'If an account exists for that email, a 6-digit verification code has been sent.',
      });
    }

    const { expiresInMinutes } = await issueOtpForUser(user);

    res.json({
      message: 'If an account exists for that email, a 6-digit verification code has been sent.',
      expiresInMinutes,
    });
  } catch (error) {
    console.error('Send OTP error:', error);
    res.status(error.statusCode || 500).json({
      error: error.message || 'Failed to send verification code',
      ...(error.retryAfter ? { retryAfter: error.retryAfter } : {}),
    });
  }
});

// Verify OTP before resetting password
router.post('/forgot-password/verify-otp', async (req, res) => {
  try {
    const parsed = verifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid verification code' });
    }

    const result = await verifyOtpForEmail(parsed.data.email, parsed.data.otp, { consume: false });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    res.json({ valid: true, message: 'Verification code confirmed' });
  } catch (error) {
    console.error('Verify OTP error:', error);
    res.status(500).json({ error: 'Failed to verify code' });
  }
});

// Reset password using verified OTP
router.post('/forgot-password/reset', async (req, res) => {
  try {
    const parsed = resetPasswordWithOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid reset request' });
    }

    const { email, otp, newPassword } = parsed.data;
    const result = await verifyOtpForEmail(email, otp, { consume: true });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await db.query(
      'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [passwordHash, result.userId]
    );

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// GET /api/auth/contact-info
router.get('/contact-info', async (req, res) => {
  if (process.env.ENABLE_CONTACT_ADMIN !== 'true') {
    return res.status(404).json({ error: 'Not found' });
  }
  try {
    const adminEmail = await resolveAdminContactEmail();
    return res.json({ adminEmail });
  } catch (error) {
    console.error('Get contact info error:', error);
    return res.json({ adminEmail: null });
  }
});

// POST /api/auth/contact-admin
router.post('/contact-admin', contactAdminLimiter, async (req, res) => {
  if (process.env.ENABLE_CONTACT_ADMIN !== 'true') {
    return res.status(404).json({ error: 'Not found' });
  }
  try {
    const parsed = contactAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid support request' });
    }

    const adminEmail = await resolveAdminContactEmail();
    if (!adminEmail) {
      return res.status(503).json({ error: 'Administrator contact email is not configured yet.' });
    }

    const { name, studentId, email, topic, message } = parsed.data;
    await sendContactAdminEmail({
      to: adminEmail,
      fromEmail: email,
      senderName: name,
      studentId,
      topic,
      message,
    });

    return res.json({ ok: true, message: 'Your message has been sent to the administrator.' });
  } catch (error) {
    console.error('Contact admin error:', error);
    return res.status(error.statusCode || 500).json({
      error: error.message || 'Failed to send message to administrator',
    });
  }
});

module.exports = router;
