import nodemailer, { type Transporter } from 'nodemailer';
import { env, features, isProd, isTest } from '../config/env.js';
import { logger } from '../lib/logger.js';

let transporter: Transporter | null = null;
function getTransport(): Transporter | null {
  if (!features.smtp) return null;
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    // Port 465 always means implicit TLS; 587/25 upgrade with STARTTLS.
    secure: env.SMTP_SECURE || env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    // A sign-in request must not hang for minutes when the mail server is unreachable.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transporter;
}

/**
 * Log in to the SMTP server without sending anything. Run at startup so a wrong host, port or
 * password shows up in the log immediately instead of at the first sign-in.
 */
export async function verifySmtp(): Promise<{ ok: boolean; error?: string }> {
  const t = getTransport();
  if (!t) return { ok: false, error: 'SMTP_HOST is not set' };
  try {
    await t.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

/** Addresses on domains reserved for examples and tests (RFC 2606 / 6761): they can never receive mail. */
export const isReservedAddress = (address: string) => {
  const domain = address.split('@')[1]?.toLowerCase() ?? '';
  return /(^|\.)example\.(com|net|org)$/.test(domain) || /\.(test|example|invalid|localhost)$/.test(domain) || domain === 'localhost';
};

export interface Mail {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
}

/**
 * Send an email. Without SMTP configured (local dev only; production refuses to start)
 * the message is printed to the console instead, so OTP codes and alerts are still visible.
 * Message contents are never logged in production.
 * Returns true when it was handed to SMTP.
 */
export async function sendMail(mail: Mail): Promise<boolean> {
  const all = (Array.isArray(mail.to) ? mail.to : mail.to.split(',')).map((x) => x.trim()).filter(Boolean);
  if (!all.length) return false;
  const show = (to: string[]) => {
    if (!isProd && !isTest && to.length) console.log(`\n[mail:console] To: ${to.join(', ')}\nSubject: ${mail.subject}\n${mail.text}\n`);
  };
  // Demo accounts (rina@example.com…) are on reserved domains that can never receive mail: sending would
  // only bounce back into the sender's inbox. Outside production they are printed to the console instead.
  const demo = all.filter(isReservedAddress);
  const real = all.filter((a) => !isReservedAddress(a));
  show(demo);
  const t = getTransport();
  if (!t) {
    show(real);
    return false;
  }
  if (!real.length) return !isProd;
  try {
    await t.sendMail({ from: env.MAIL_FROM, to: real.join(', '), subject: mail.subject, text: mail.text, html: mail.html });
    return true;
  } catch (err) {
    logger.error({ err: (err as Error).message }, 'mail send failed');
    return false;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Minimal, readable HTML wrapper used by all transactional mails. */
export function simpleHtml(title: string, lines: string[], cta?: { label: string; url: string }) {
  const body = lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('');
  const button = cta
    ? `<p><a href="${esc(cta.url)}" style="display:inline-block;padding:10px 18px;background:#6d28d9;color:#fff;border-radius:8px;text-decoration:none">${esc(cta.label)}</a></p>`
    : '';
  return `<div style="font-family:system-ui,sans-serif;font-size:16px;color:#1f2937;max-width:520px"><h2 style="margin:0 0 16px">${esc(title)}</h2>${body}${button}<p style="color:#6b7280;font-size:13px">OHARA care companion</p></div>`;
}
