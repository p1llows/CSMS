const jwt = require('jsonwebtoken');
const db = require('../config/database');
const { getAdvisedSections } = require('../utils/adviserSections');

let sboColumnEnsured = false;
const ensureSboColumn = async () => {
  if (sboColumnEnsured) return;
  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_sbo BOOLEAN NOT NULL DEFAULT false');
  sboColumnEnsured = true;
};

const authenticateToken = async (req, res, next) => {
  try {
    if (!process.env.JWT_SECRET) {
      console.error('Auth middleware error: JWT_SECRET is not set');
      return res.status(500).json({ error: 'Server misconfiguration: JWT secret missing' });
    }
    await ensureSboColumn();
    // Read token from cookie or Authorization: Bearer <token>
    let token = req.cookies.token;
    if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.substring('Bearer '.length);
    }

    if (!token) {
      return res.status(401).json({ error: 'Access token required' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const result = await db.query(
      `SELECT id, student_id, first_name, last_name, email, role, year_level, section, COALESCE(is_sbo, false) AS is_sbo
       FROM users 
       WHERE id = $1`,
      [decoded.userId]
    );

    const dbUser = result.rows[0];
    if (!dbUser) {
      return res.status(401).json({ error: 'User not found' });
    }

    const baseRole = (dbUser.role || '').toUpperCase();
    const isSbo = Boolean(dbUser.is_sbo) && baseRole === 'STUDENT';
    const requestedView = String(req.headers['x-csms-view'] || '').toLowerCase();
    const roleUpper = isSbo ? (requestedView === 'student' ? 'STUDENT' : 'ADMIN') : baseRole;
    const advisedSections = roleUpper === 'FACULTY' ? await getAdvisedSections(dbUser.id) : [];

    // Map to frontend-expected shape
    req.user = {
      id: dbUser.id,
      schoolId: dbUser.student_id,
      name: [dbUser.first_name, dbUser.last_name].filter(Boolean).join(' ').trim(),
      email: dbUser.email,
      role: roleUpper,
      baseRole,
      isSbo,
      department: null,
      yearLevel: dbUser.year_level ?? null,
      year_level: dbUser.year_level ?? null,
      section: dbUser.section || null,
      yearSection: dbUser.section || null,
      advisedSections,
    };
    next();
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(401).json({ error: 'Invalid token' });
  }
};

const requireRole = (roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    next();
  };
};

const requireAdmin = requireRole(['ADMIN']);
const requireAdminOrFaculty = requireRole(['ADMIN', 'FACULTY']);
const requireStudent = requireRole(['STUDENT']);

module.exports = {
  authenticateToken,
  ensureSboColumn,
  requireRole,
  requireAdmin,
  requireAdminOrFaculty,
  requireStudent
};
