import { env } from '../config/env.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "Name <a@b.c>, d@e.f" from TEAM_EMAILS -> [{ name, email }]. Kept in .env so personal addresses stay out of the code. */
export function teamContacts(raw = env.TEAM_EMAILS ?? ''): { name: string | null; email: string }[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(.*)<\s*([^>]+)\s*>$/);
      return m ? { name: m[1]!.trim() || null, email: m[2]!.trim() } : { name: null, email: part };
    })
    .filter((c) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email));
}

/** The address behind the "Connect with us" button (CONTACT_EMAIL, else the first TEAM_EMAILS entry). Never printed in the email. */
export function contactEmail(): string | null {
  const c = env.CONTACT_EMAIL?.trim();
  if (c && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return c;
  return teamContacts()[0]?.email ?? null;
}

/** The sign-in code email: a warm welcome from Team Last of Us, the code, and a "Connect with us" button. */
export function otpEmail(code: string, minutes: number) {
  const contact = contactEmail();
  const subject = `${code} is your OHARA code · Welcome to OHARA`;
  const text = [
    'Welcome to OHARA, a project created by Team Last of Us.',
    '',
    'Thank you for trusting us. Here is your sign-in code:',
    '',
    `    ${code}`,
    '',
    `It is valid for ${minutes} minutes. Enjoy and explore: gentle brain games, reminders in a family voice, the family album and AI care insights.`,
    '',
    ...(contact ? ['Connect with us: just reply to this email.', ''] : []),
    'If you did not ask for this code, you can safely ignore this email.',
    '',
    'OHARA · Where every memory matters',
  ].join('\n');

  const digits = code
    .split('')
    .map(
      (d) =>
        `<td style="padding:0 4px"><div style="width:44px;height:56px;line-height:56px;border-radius:12px;background:#ffffff;border:2px solid #e3d9b8;font-size:30px;font-weight:800;color:#13241c;text-align:center;font-family:'Courier New',monospace">${esc(d)}</div></td>`,
    )
    .join('');
  const contacts = contact
    ? `<tr><td style="padding:8px 32px 28px">
        <div style="border-top:1px solid #ece6d6;padding-top:22px;text-align:center">
          <p style="margin:0 0 12px;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#6b7a70">Connect with us</p>
          <a href="mailto:${esc(contact)}?subject=${encodeURIComponent('Hello Team Last of Us')}" style="display:inline-block;padding:12px 26px;border-radius:999px;background:#13241c;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none">✉️ Connect with us</a>
        </div>
      </td></tr>`
    : '';

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f4efe3">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4efe3;padding:24px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdf7;border-radius:20px;overflow:hidden;font-family:'Segoe UI',Arial,sans-serif;color:#1f2a24;box-shadow:0 8px 24px rgba(0,0,0,.06)">
    <tr><td style="background:#13241c;padding:28px 32px">
      <table role="presentation" cellspacing="0" cellpadding="0"><tr>
        <td style="width:44px;height:44px;border-radius:12px;background:#2f7a4f;text-align:center;font-size:24px;line-height:44px">🌳</td>
        <td style="padding-left:12px"><div style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:.02em">OHARA</div>
          <div style="font-size:12px;color:#b9c9bd">Where every memory matters</div></td>
      </tr></table>
      <h1 style="margin:22px 0 6px;font-size:28px;line-height:1.2;color:#ffffff">Welcome to <span style="color:#f2b84b">OHARA</span></h1>
      <p style="margin:0;font-size:15px;color:#d6e2d9">A project created by <b style="color:#f2b84b">Team Last of Us</b></p>
    </td></tr>
    <tr><td style="padding:28px 32px 8px">
      <p style="margin:0 0 6px;font-size:17px">Thank you for trusting us. 💛</p>
      <p style="margin:0 0 20px;font-size:15px;color:#4b5a52">Here is your sign-in code:</p>
      <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 14px"><tr>${digits}</tr></table>
      <p style="margin:0 0 22px;text-align:center;font-size:13px;color:#6b7a70">Valid for ${minutes} minutes · never share it with anyone</p>
      <div style="background:#eef6e6;border-radius:14px;padding:16px 18px;margin-bottom:12px">
        <p style="margin:0 0 6px;font-size:15px;font-weight:700;color:#2f6440">Enjoy and explore 🌿</p>
        <p style="margin:0;font-size:14px;color:#3f5a48">Gentle brain games, reminders in a family member's voice, the family album, sensors and AI care insights, in Assamese, Hindi and English.</p>
      </div>
    </td></tr>
    ${contacts}
    <tr><td style="background:#f7f2e5;padding:18px 32px;font-size:12px;color:#7d877f">
      If you did not ask for this code, you can safely ignore this email.<br>OHARA supports care and early detection; it does not diagnose or replace a doctor.
    </td></tr>
  </table>
</td></tr></table></body></html>`;

  return { subject, text, html };
}
