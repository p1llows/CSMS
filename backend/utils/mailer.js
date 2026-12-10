const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const DEV_OTP_LOG_PATH = path.join(__dirname, '..', 'logs', 'otp-dev.log');

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  );
}

function createTransporter() {
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

/**
 * Send a 6-digit password reset OTP via SMTP.
 * In development without SMTP configured, logs the code to stdout and returns dev fallback metadata.
 */
async function sendPasswordResetOtpEmail({ to, name, otp, expiresMinutes = 10 }) {
  const displayName = name || 'there';
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'CSMS <no-reply@csms.local>';

  if (!isSmtpConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      const err = new Error('Email service is not configured. Please contact your administrator.');
      err.statusCode = 503;
      throw err;
    }

    const line = `[${new Date().toISOString()}] [DEV OTP] email=${to} otp=${otp} expires_in=${expiresMinutes}m`;
    console.log(`\n${line}\n`);
    try {
      fs.mkdirSync(path.dirname(DEV_OTP_LOG_PATH), { recursive: true });
      fs.appendFileSync(DEV_OTP_LOG_PATH, `${line}\n`, 'utf8');
    } catch (logErr) {
      console.warn('Could not write dev OTP log file:', logErr.message);
    }
    return { delivered: false, channel: 'log' };
  }

  const transporter = createTransporter();
  await transporter.sendMail({
    from,
    to,
    subject: 'CSMS Password Reset Verification Code',
    text: [
      `Hello ${displayName},`,
      '',
      `Your CSMS password reset verification code is: ${otp}`,
      `This code will expire in ${expiresMinutes} minutes.`,
      '',
      'If you did not request a password reset, you can safely ignore this email.',
    ].join('\n'),
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #111827;">
        <h2 style="margin: 0 0 12px; font-size: 20px; color: #AD1457;">CSMS Password Reset</h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5;">Hello ${displayName},</p>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5;">Use the verification code below to reset your password:</p>
        <div style="background: #FDF2F8; border: 1px solid #FBCFE8; border-radius: 12px; padding: 16px; text-align: center; margin: 0 0 16px;">
          <span style="font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #AD1457;">${otp}</span>
        </div>
        <p style="margin: 0 0 8px; font-size: 13px; color: #6B7280;">This code expires in ${expiresMinutes} minutes.</p>
        <p style="margin: 0; font-size: 13px; color: #6B7280;">If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });

  return { delivered: true, channel: 'smtp' };
}

module.exports = {
  isSmtpConfigured,
  sendPasswordResetOtpEmail,
};
