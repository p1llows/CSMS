const db = require('../config/database');

/**
 * Record an audit/activity log entry without interrupting the caller on error.
 */
async function logActivity({ user = null, action, entityType = null, entityId = null, details = {} }) {
  try {
    if (!action) return;
    await db.query(
      `INSERT INTO activity_logs (user_id, actor_name, actor_role, action, entity_type, entity_id, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        user?.id ?? null,
        user?.name || user?.email || 'System',
        user?.isSbo ? 'SBO' : (user?.role ? String(user.role).toUpperCase() : null),
        String(action),
        entityType ? String(entityType) : null,
        entityId != null ? String(entityId) : null,
        JSON.stringify(details || {}),
      ]
    );
  } catch (err) {
    console.error('Activity log write failed:', err.message);
  }
}

module.exports = { logActivity };
