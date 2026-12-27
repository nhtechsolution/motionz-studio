// Email OTP delivery. Uses Resend HTTP API (via fetch) when RESEND_API_KEY is set.
// If no mail provider is configured, the API returns the code in dev mode instead.
export async function sendOtpEmail(email, code) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { sent: false };
  const from = process.env.MAIL_FROM || 'MotionZ Pro <onboarding@resend.dev>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [email],
        subject: 'MotionZ Pro লগইন কোড: ' + code,
        html: `<div style="font-family:Arial,sans-serif;line-height:1.6">
          <h2>MotionZ Pro লগইন কোড</h2>
          <p style="font-size:30px;letter-spacing:8px"><b>${code}</b></p>
          <p>এই কোড ১০ মিনিটের জন্য বৈধ। কেউ আপনার কোড চাইলে তাকে দেবেন না।</p>
          <p style="color:#777">Gmail ছাড়া অন্য মেইল দিয়ে MotionZ Pro-তে লগইন করা যায় না।</p>
        </div>`,
      }),
    });
    return { sent: res.ok };
  } catch {
    return { sent: false };
  }
}
