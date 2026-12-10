const crypto = require('crypto');
const db = require('../config/database');
const { sendPasswordResetOtpEmail } = require('./mailer');

const OTP_EXPIRY_MINUTES = 10;
const OTP_RESEND_COOLDOWN_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;

let schemaReadyPromise = null;

async function ensureOtpSchema() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await db.query(`
        CREATE TABLE IF NOT EXISTS password_reset_otps (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          email VARCHAR(255) NOT NULL,
          otp_hash VARCHAR(255) NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          expires_at TIMESTAMP NOT NULL,
          used_at TIMESTAMP,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await db.query(`
        CREATE INDEX IF NOT EXISTS idx_password_reset_otps_email_created
        ON password_reset_otps (LOWER(email), created_at DESC);
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

function generateSixDigitOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

function hashOtp(userId, otp) {
  const secret = process.env.JWT_SECRET || 'csms-otp-secret';
  return crypto
    .createHash('sha256')
    .update(`${userId}:${otp}:${secret}`)
    .digest('hex');
}

function constantTimeMatch(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verify an OTP for the given email.
 * When consume is true, marks the OTP as used on success.
 */
async function verifyOtpForEmail(email, otp, { consume = false } = {}) {
  await ensureOtpSchema();

  const res = await db.query(
    `SELECT id, user_id, otp_hash, attempts, (expires_at <= NOW()) AS is_expired
     FROM password_reset_otps
     WHERE LOWER(email) = LOWER($1)
       AND used_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1`,
    [email]
  );

  const record = res.rows[0];
  if (!record) {
    return { ok: false, status: 400, error: 'Invalid or expired verification code' };
  }

  if (record.is_expired) {
    await db.query('UPDATE password_reset_otps SET used_at = CURRENT_TIMESTAMP WHERE id = $1', [record.id]);
    return { ok: false, status: 400, error: 'Verification code has expired. Please request a new one.' };
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    await db.query('UPDATE password_reset_otps SET used_at = CURRENT_TIMESTAMP WHERE id = $1', [record.id]);
    return { ok: false, status: 400, error: 'Too many invalid attempts. Please request a new code.' };
  }

  const candidateHash = hashOtp(record.user_id, otp.trim());
  if (!constantTimeMatch(candidateHash, record.otp_hash)) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= OTP_MAX_ATTEMPTS) {
      await db.query(
        'UPDATE password_reset_otps SET attempts = $1, used_at = CURRENT_TIMESTAMP WHERE id = $2',
        [nextAttempts, record.id]
      );
      return { ok: false, status: 400, error: 'Too many invalid attempts. Please request a new code.' };
    }
    await db.query('UPDATE password_reset_otps SET attempts = $1 WHERE id = $2', [nextAttempts, record.id]);
    return {
      ok: false,
      status: 400,
      error: `Invalid verification code (${OTP_MAX_ATTEMPTS - nextAttempts} attempts remaining)`,
    };
  }

  if (consume) {
    await db.query('UPDATE password_reset_otps SET used_at = CURRENT_TIMESTAMP WHERE id = $1', [record.id]);
  }

  return { ok: true, userId: record.user_id, otpId: record.id };
}

/**
 * Enforce resend cooldown, invalidate previous active OTPs, store a new hashed OTP, and send it.
 */
async function issueOtpForUser(user) {
  await ensureOtpSchema();

  const recentRes = await db.query(
    `SELECT FLOOR(EXTRACT(EPOCH FROM (NOW() - created_at)))::int AS elapsed_seconds
     FROM password_reset_otps
     WHERE user_id = $1 AND used_at IS NULL
     ORDER BY created_at DESC LIMIT 1`,
    [user.id]
  );
  const recent = recentRes.rows[0];
  if (recent && recent.elapsed_seconds < OTP_RESEND_COOLDOWN_SECONDS) {
    const retryAfter = Math.max(1, OTP_RESEND_COOLDOWN_SECONDS - recent.elapsed_seconds);
    const err = new Error(`Please wait ${retryAfter}s before requesting another code.`);
    err.statusCode = 429;
    err.retryAfter = retryAfter;
    throw err;
  }

  await db.query(
    'UPDATE password_reset_otps SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL',
    [user.id]
  );

  const otp = generateSixDigitOtp();
  const otpHash = hashOtp(user.id, otp);

  await db.query(
    `INSERT INTO password_reset_otps (user_id, email, otp_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + ($4 || ' minutes')::interval)`,
    [user.id, user.email, otpHash, String(OTP_EXPIRY_MINUTES)]
  );

  await sendPasswordResetOtpEmail({
    to: user.email,
    name: user.first_name,
    otp,
    expiresMinutes: OTP_EXPIRY_MINUTES,
  });

  return { expiresInMinutes: OTP_EXPIRY_MINUTES };
}

module.exports = {
  OTP_EXPIRY_MINUTES,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_MAX_ATTEMPTS,
  ensureOtpSchema,
  generateSixDigitOtp,
  hashOtp,
  verifyOtpForEmail,
  issueOtpForUser,
};
