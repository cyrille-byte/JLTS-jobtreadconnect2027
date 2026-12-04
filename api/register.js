// Vercel Serverless Function: POST /api/register
// Required env vars (Vercel > Project > Settings > Environment Variables):
//   RESEND_API_KEY   - API key from resend.com
//   NOTIFY_EMAIL     - where registrations are sent (e.g. your team inbox)
//   FROM_EMAIL       - verified sender in Resend (e.g. "JLTS <assessments@yourdomain.com>")
// Optional: SHEET_WEBHOOK_URL - Google Apps Script / Zapier / Make webhook that stores each row.
// If required vars are missing, the endpoint returns 503 and the form shows an error (no fake success).

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  const { RESEND_API_KEY, NOTIFY_EMAIL, FROM_EMAIL, SHEET_WEBHOOK_URL } = process.env;
  if (!RESEND_API_KEY || !NOTIFY_EMAIL || !FROM_EMAIL) {
    return res.status(503).json({ error: 'Registration is temporarily unavailable. Please try again later.' });
  }

  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (b.website) return res.status(200).json({ ok: true }); // honeypot: bots only

  const name = String(b.name || '').trim().slice(0, 120);
  const email = String(b.email || '').trim().slice(0, 200);
  const company = String(b.company || '').trim().slice(0, 160);
  const role = String(b.role || '').trim().slice(0, 120);
  if (name.length < 2 || company.length < 2 || role.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return res.status(400).json({ error: 'Please complete all fields with valid information.' });
  }

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [NOTIFY_EMAIL],
        reply_to: email,
        subject: `Prevue Assessment request: ${name} (${company})`,
        html: `<h2>New Prevue Assessment registration</h2>
<p><b>Name:</b> ${esc(name)}<br><b>Email:</b> ${esc(email)}<br><b>Company:</b> ${esc(company)}<br><b>Role:</b> ${esc(role)}<br><b>Submitted:</b> ${new Date().toISOString()}</p>`
      })
    });
    if (!r.ok) throw new Error('email failed');

    if (SHEET_WEBHOOK_URL) {
      // Storage is best-effort; the email above is the primary record.
      fetch(SHEET_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, company, role, submittedAt: new Date().toISOString(), source: 'JTC2027-QR' }) }).catch(() => {});
    }
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(502).json({ error: "We couldn't submit your registration. Please try again in a moment." });
  }
}
