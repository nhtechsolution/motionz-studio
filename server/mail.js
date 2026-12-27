// Email OTP delivery.
// Order: SMTP (SMTP_HOST) → Resend HTTP API (RESEND_API_KEY) → none (dev OTP on localhost only).
import nodemailer from 'nodemailer';

const SUBJECT = (code) => 'MotionZ Pro লগইন কোড: ' + code;

const HTML = (code) => `<div style="font-family:Arial,sans-serif;line-height:1.6">
  <h2>MotionZ Pro লগইন কোড</h2>
  <p style="font-size:30px;letter-spacing:8px"><b>${code}</b></p>
  <p>এই কোড ১০ মিনিটের জন্য বৈধ। কেউ আপনার কোড চাইলে তাকে দেবেন না।</p>
  <p style="color:#777">Gmail ছাড়া অন্য মেইল দিয়ে MotionZ Pro-তে লগইন করা যায় না।</p>
</div>`;

let smtpTransport = null;
let smtpKey = '';

function getSmtpTransport() {
  const port = Number(process.env.SMTP_PORT) || 587;
  const secureEnv = String(process.env.SMTP_SECURE || '').toLowerCase();
  const secure = secureEnv ? secureEnv === 'true' || secureEnv === '1' : port === 465;
  const key = [process.env.SMTP_HOST, port, secure, process.env.SMTP_USER || ''].join('|');
  if (smtpTransport && smtpKey === key) return smtpTransport;
  smtpTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  smtpKey = key;
  return smtpTransport;
}

function fromAddress() {
  return process.env.MAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USER || 'MotionZ Pro <no-reply@localhost>';
}

async function sendViaSmtp(email, code) {
  return sendMailSmtp(email, SUBJECT(code), `MotionZ Pro লগইন কোড: ${code}\n\nএই কোড ১০ মিনিটের জন্য বৈধ। কেউ আপনার কোড চাইলে তাকে দেবেন না।\nGmail ছাড়া অন্য মেইল দিয়ে MotionZ Pro-তে লগইন করা যায় না।`, HTML(code));
}

async function sendMailSmtp(email, subject, text, html) {
  try {
    const info = await getSmtpTransport().sendMail({
      from: fromAddress(),
      to: email,
      subject,
      text,
      html,
    });
    const rejected = Array.isArray(info && info.rejected) ? info.rejected : [];
    if (rejected.length) {
      console.error('[mail] smtp rejected recipient:', email);
      return { sent: false, via: 'smtp' };
    }
    return { sent: true, via: 'smtp' };
  } catch (e) {
    console.error('[mail] smtp failed:', (e && (e.code || e.message)) || 'unknown error');
    return { sent: false, via: 'smtp' };
  }
}

async function sendViaResend(email, code) {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || 'MotionZ Pro <onboarding@resend.dev>',
        to: [email],
        subject: SUBJECT(code),
        html: HTML(code),
      }),
    });
    if (!res.ok) console.error('[mail] resend failed: status ' + res.status);
    return { sent: res.ok, via: 'resend' };
  } catch (e) {
    console.error('[mail] resend failed:', (e && e.message) || 'network error');
    return { sent: false, via: 'resend' };
  }
}

async function sendMailResend(email, subject, text, html) {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || 'MotionZ Pro <onboarding@resend.dev>',
        to: [email],
        subject,
        text,
        html,
      }),
    });
    if (!res.ok) console.error('[mail] resend failed: status ' + res.status);
    return { sent: res.ok, via: 'resend' };
  } catch (e) {
    console.error('[mail] resend failed:', (e && e.message) || 'network error');
    return { sent: false, via: 'resend' };
  }
}

export async function sendMail(email, subject, text, html) {
  if (process.env.SMTP_HOST) return sendMailSmtp(email, subject, text, html);
  if (process.env.RESEND_API_KEY) return sendMailResend(email, subject, text, html);
  return { sent: false, via: null };
}

export async function sendOtpEmail(email, code) {
  if (process.env.SMTP_HOST) return sendViaSmtp(email, code);
  if (process.env.RESEND_API_KEY) return sendViaResend(email, code);
  return { sent: false, via: null };
}

export async function sendPaymentSuccessEmail(email, orderId) {
  const subject = 'MotionZ Pro — পেমেন্ট সফল, লাইফটাইম প্ল্যান চালু';
  const text = `তোমার পেমেন্ট সফল হয়েছে (অর্ডার: ${orderId})। MotionZ Pro লাইফটাইম প্ল্যান চালু হয়ে গেছে।\n\nএখন অ্যাকাউন্ট পেজে গিয়ে দেখো: /account.html`;
  const html = `<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>পেমেন্ট সফল ✅</h2><p>MotionZ Pro লাইফটাইম প্ল্যান চালু হয়ে গেছে।</p><p>অর্ডার: <b>${orderId}</b></p><p><a href="/account.html">অ্যাকাউন্ট পেজ খোলো</a></p></div>`;
  return sendMail(email, subject, text, html);
}
