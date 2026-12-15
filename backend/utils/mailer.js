const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const DEV_OTP_LOG_PATH = path.join(__dirname, '..', 'logs', 'otp-dev.log');
const LOGO_PATH = path.join(__dirname, '..', '..', 'frontend', 'public', 'logo.png');

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildOtpEmailHtml({ name, otp, expiresMinutes = 10, logoSrc = '' }) {
  const safeName = escapeHtml(name || 'there');
  const digits = String(otp).replace(/\D/g, '').slice(0, 6).split('');
  const resolvedLogoSrc = logoSrc || (fs.existsSync(LOGO_PATH) ? 'cid:csms-logo' : '');

  const logoCell = resolvedLogoSrc
    ? `<td width="68" valign="middle" style="padding-right: 14px;">
         <img src="${escapeHtml(resolvedLogoSrc)}" alt="CSMS Logo" width="56" height="56" style="display: block; width: 56px; height: 56px; object-fit: contain; border-radius: 12px;" />
       </td>`
    : '';

  const digitCells = digits
    .map(
      (d) => `
        <td class="otp-cell" align="center" valign="middle" style="padding: 0 4px;">
          <div class="otp-digit" style="width: 42px; height: 50px; line-height: 50px; border-radius: 12px; background-color: #FFFFFF; border: 1.5px solid #F48FB1; font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 24px; font-weight: 700; color: #AD1457; text-align: center;">
            ${escapeHtml(d)}
          </div>
        </td>
      `
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>CSMS Verification Code</title>
  <style>
    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }
    @media (prefers-color-scheme: dark) {
      .email-bg {
        background-color: #0B0F19 !important;
      }
      .email-card {
        background-color: #111827 !important;
        border-color: #1F2937 !important;
        box-shadow: none !important;
      }
      .email-title {
        color: #F9FAFB !important;
      }
      .email-text {
        color: #D1D5DB !important;
      }
      .email-muted {
        color: #9CA3AF !important;
      }
      .otp-panel {
        background-color: #23111C !important;
        border-color: #831843 !important;
      }
      .otp-digit {
        background-color: #0F172A !important;
        border-color: #F472B6 !important;
        color: #F9A8D4 !important;
      }
      .otp-expiry {
        color: #F472B6 !important;
      }
      .notice-box {
        background-color: #18212F !important;
        border-color: #263244 !important;
      }
      .notice-strong {
        color: #F3F4F6 !important;
      }
      .email-footer {
        border-top-color: #1F2937 !important;
      }
    }
    @media only screen and (max-width: 480px) {
      .email-outer-pad {
        padding: 16px 8px !important;
      }
      .email-header {
        padding: 20px !important;
      }
      .email-body {
        padding: 22px 18px !important;
      }
      .email-footer {
        padding: 16px 18px 20px !important;
      }
      .otp-panel-pad {
        padding: 18px 8px !important;
      }
      .otp-cell {
        padding: 0 2px !important;
      }
      .otp-digit {
        width: 34px !important;
        height: 44px !important;
        line-height: 44px !important;
        font-size: 20px !important;
        border-radius: 10px !important;
      }
    }
  </style>
</head>
<body class="email-bg" style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #111827;">
  <table role="presentation" class="email-bg" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F8FAFC;">
    <tr>
      <td class="email-outer-pad" align="center" style="padding: 32px 16px;">
        <table role="presentation" class="email-card" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 520px; background-color: #FFFFFF; border-radius: 20px; overflow: hidden; border: 1px solid #F1F5F9; box-shadow: 0 4px 24px rgba(17, 24, 39, 0.06);">
          <!-- Brand Header -->
          <tr>
            <td class="email-header" style="background: linear-gradient(135deg, #AD1457 0%, #E91E63 60%, #F06292 100%); background-color: #AD1457; padding: 26px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  ${logoCell}
                  <td valign="middle">
                    <p style="margin: 0 0 4px; font-size: 11px; font-weight: 600; letter-spacing: 2px; text-transform: uppercase; color: #FCE4EC;">
                      College of Computer Science
                    </p>
                    <h1 style="margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.02em; color: #FFFFFF;">
                      CSMS
                    </h1>
                    <p style="margin: 4px 0 0; font-size: 13px; color: #FCE4EC;">
                      Community Service Monitoring System
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td class="email-body" style="padding: 32px;">
              <p style="margin: 0 0 6px; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: #E91E63;">
                Password Verification
              </p>
              <h2 class="email-title" style="margin: 0 0 16px; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; color: #111827;">
                Confirm your verification code
              </h2>
              <p class="email-text" style="margin: 0 0 12px; font-size: 14px; line-height: 1.6; color: #374151;">
                Hello ${safeName},
              </p>
              <p class="email-muted" style="margin: 0 0 24px; font-size: 14px; line-height: 1.6; color: #4B5563;">
                Use the 6-digit one-time verification code below to continue updating your CSMS account password.
              </p>

              <!-- OTP Box -->
              <table role="presentation" class="otp-panel" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #FDF2F8; border: 1px solid #FBCFE8; border-radius: 16px; margin: 0 0 24px;">
                <tr>
                  <td class="otp-panel-pad" align="center" style="padding: 22px 12px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        ${digitCells}
                      </tr>
                    </table>
                    <p class="otp-expiry" style="margin: 14px 0 0; font-size: 12px; font-weight: 500; color: #9D174D;">
                      Expires in ${expiresMinutes} minutes
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Security Notice -->
              <table role="presentation" class="notice-box" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 12px;">
                <tr>
                  <td style="padding: 14px 16px;">
                    <p class="email-muted" style="margin: 0; font-size: 12px; line-height: 1.5; color: #6B7280;">
                      <strong class="notice-strong" style="color: #374151;">Didn't request this?</strong> If you did not initiate a password change, you can safely ignore this email. Never share this code with anyone.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="email-footer" style="padding: 18px 32px 24px; border-top: 1px solid #F1F5F9; text-align: center;">
              <p class="email-muted" style="margin: 0; font-size: 12px; color: #9CA3AF;">
                CSMS · College of Computer Science
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function isResendConfigured() {
  return Boolean((process.env.RESEND_API_KEY || '').trim());
}

function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  );
}

async function sendViaResendApi({ from, to, replyTo, subject, text, html }) {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      ...(replyTo ? { reply_to: replyTo } : {}),
      subject,
      text,
      html,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Resend API error (${res.status}): ${errText || res.statusText}`);
  }
  return { delivered: true, channel: 'resend-api' };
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

  if (!isResendConfigured() && !isSmtpConfigured()) {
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

  const subject = 'CSMS Password Verification Code';
  const text = [
    `Hello ${displayName},`,
    '',
    `Your CSMS password verification code is: ${otp}`,
    `This code will expire in ${expiresMinutes} minutes.`,
    '',
    'If you did not request a password change, you can safely ignore this email.',
  ].join('\n');

  if (isResendConfigured()) {
    return sendViaResendApi({
      from,
      to,
      subject,
      text,
      html: buildOtpEmailHtml({
        name: displayName,
        otp,
        expiresMinutes,
        logoSrc: '',
      }),
    });
  }

  const hasLogo = fs.existsSync(LOGO_PATH);
  const transporter = createTransporter();
  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html: buildOtpEmailHtml({
      name: displayName,
      otp,
      expiresMinutes,
      logoSrc: hasLogo ? 'cid:csms-logo' : '',
    }),
    ...(hasLogo
      ? {
          attachments: [
            {
              filename: 'csms-logo.png',
              path: LOGO_PATH,
              cid: 'csms-logo',
            },
          ],
        }
      : {}),
  });

  return { delivered: true, channel: 'smtp' };
}

/**
 * Send a support request from the Login "Contact Administrator" modal.
 */
async function sendContactAdminEmail({ to, fromEmail, senderName, studentId, topic, message }) {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'CSMS <no-reply@csms.local>';
  const safeSender = senderName || 'CSMS User';
  const safeId = studentId || 'Not provided';

  if (!isResendConfigured() && !isSmtpConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      const err = new Error('Email service is not configured. Please contact your administrator directly.');
      err.statusCode = 503;
      throw err;
    }

    const line = `[${new Date().toISOString()}] [DEV CONTACT-ADMIN] to=${to} from=${fromEmail} name="${safeSender}" id="${safeId}" topic="${topic}" message="${message}"`;
    console.log(`\n${line}\n`);
    return { delivered: false, channel: 'log' };
  }

  const subject = `[CSMS Support] ${topic} — ${safeSender}`;
  const text = [
    `New support request from CSMS Login Page`,
    '',
    `Topic: ${topic}`,
    `Name: ${safeSender}`,
    `Student / School ID: ${safeId}`,
    `Reply-To Email: ${fromEmail}`,
    '',
    'Message:',
    message,
  ].join('\n');
  const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1f2937; max-width: 560px; margin: 0 auto; padding: 20px;">
        <h2 style="margin: 0 0 12px; font-size: 18px; color: #AD1457;">CSMS Support Request</h2>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: #6b7280; width: 140px;">Issue Type</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(topic)}</td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;">Name</td><td style="padding: 6px 0;">${escapeHtml(safeSender)}</td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;">Student / School ID</td><td style="padding: 6px 0;">${escapeHtml(safeId)}</td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;">Reply-To Email</td><td style="padding: 6px 0;"><a href="mailto:${escapeHtml(fromEmail)}" style="color: #E91E63;">${escapeHtml(fromEmail)}</a></td></tr>
        </table>
        <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px; font-size: 14px; white-space: pre-wrap;">${escapeHtml(message)}</div>
      </div>
    `;

  if (isResendConfigured()) {
    return sendViaResendApi({ from, to, replyTo: fromEmail, subject, text, html });
  }

  const transporter = createTransporter();
  await transporter.sendMail({
    from,
    to,
    replyTo: fromEmail,
    subject,
    text,
    html,
  });

  return { delivered: true, channel: 'smtp' };
}

module.exports = {
  isSmtpConfigured,
  buildOtpEmailHtml,
  sendPasswordResetOtpEmail,
  sendContactAdminEmail,
};
