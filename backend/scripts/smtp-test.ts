/**
 * Check the SMTP settings in .env: logs in, then sends one test email.
 *   npm run smtp:test -- you@example.com
 */
import { env, features } from '../src/config/env.js';
import { sendMail, simpleHtml, verifySmtp } from '../src/integrations/mailer.js';

const to = process.argv[2];
if (!to) {
  console.error('Usage: npm run smtp:test -- you@example.com');
  process.exit(2);
}
if (!features.smtp) {
  console.error('SMTP_HOST is empty in backend/.env, so emails are only printed to the console. Fill in the SMTP_* settings first.');
  process.exit(1);
}
console.log(`Logging in to ${env.SMTP_HOST}:${env.SMTP_PORT} as ${env.SMTP_USER || '(no user)'}…`);
const v = await verifySmtp();
if (!v.ok) {
  console.error(`SMTP login failed: ${v.error}`);
  console.error('Gmail: use an App Password (Google Account > Security > 2-Step Verification > App passwords), not your normal password.');
  process.exit(1);
}
console.log('Login OK. Sending a test email…');
const ok = await sendMail({
  to,
  subject: 'OHARA test email',
  text: 'If you can read this, OHARA can email sign-in codes and alerts.',
  html: simpleHtml('OHARA test email', ['If you can read this, OHARA can email sign-in codes and alerts.']),
});
console.log(ok ? `Sent to ${to} from ${env.MAIL_FROM}. Check the inbox (and the spam folder).` : 'Sending failed; see the error above.');
process.exit(ok ? 0 : 1);
