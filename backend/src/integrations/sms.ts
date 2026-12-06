import { env, isProd, isTest, smsProvider } from '../config/env.js';
import { logger } from '../lib/logger.js';

const MSG91_FLOW_URL = 'https://control.msg91.com/api/v5/flow/';

/**
 * One SMS. `text` is the full message (used by SMS Gateway for Android, which sends plain text from your own SIM);
 * `templateId` + `vars` are used by MSG91, where India's DLT rules require the text to live in an approved template.
 */
interface Sms {
  to: string;
  text: string;
  templateId?: string;
  vars: Record<string, string>;
}

/**
 * SMS Gateway for Android (https://sms-gate.app): the backend calls the gateway, and the paired Android phone
 * sends the SMS from its own SIM. Works with the public cloud relay, a private server, or the phone's local server.
 */
async function viaSmsGate(sms: Sms): Promise<boolean> {
  const base = env.SMSGATE_URL.replace(/\/+$/, '');
  const auth = Buffer.from(`${env.SMSGATE_USERNAME}:${env.SMSGATE_PASSWORD}`).toString('base64');
  const res = await fetch(`${base}/messages`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      textMessage: { text: sms.text },
      phoneNumbers: [sms.to],
      // Codes are useless after they expire, so don't let the phone send them late.
      ttl: env.OTP_TTL_MIN * 60,
      priority: 100,
      ...(env.SMSGATE_SIM_NUMBER ? { simNumber: env.SMSGATE_SIM_NUMBER } : {}),
      ...(env.SMSGATE_DEVICE_ID ? { deviceId: env.SMSGATE_DEVICE_ID } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    logger.error({ status: res.status, provider: 'smsgate' }, 'sms send failed');
    return false;
  }
  return true;
}

async function viaMsg91(sms: Sms): Promise<boolean> {
  if (!sms.templateId) return false;
  const res = await fetch(MSG91_FLOW_URL, {
    method: 'POST',
    headers: { authkey: env.MSG91_AUTH_KEY!, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      template_id: sms.templateId,
      ...(env.MSG91_SENDER_ID ? { sender: env.MSG91_SENDER_ID } : {}),
      short_url: '0',
      // MSG91 wants the number without "+".
      recipients: [{ mobiles: sms.to.replace(/^\+/, ''), ...sms.vars }],
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    logger.error({ status: res.status, provider: 'msg91' }, 'sms send failed');
    return false;
  }
  return true;
}

/**
 * Send an SMS through the configured provider (see SMS_PROVIDER in .env).
 * Without one (local dev only) the message is printed to the console instead.
 * Returns true when the provider accepted it.
 */
export async function sendSms(sms: Sms): Promise<boolean> {
  if (!smsProvider) {
    if (!isProd && !isTest) console.log(`\n[sms:console] To: ${sms.to}\n${sms.text}\n`);
    return false;
  }
  try {
    return smsProvider === 'smsgate' ? await viaSmsGate(sms) : await viaMsg91(sms);
  } catch (err) {
    logger.error({ err: (err as Error).message, provider: smsProvider }, 'sms send failed');
    return false;
  }
}

export const sendOtpSms = (to: string, code: string, minutes: number) =>
  sendSms({
    to,
    text: `${code} is your OHARA sign-in code. It expires in ${minutes} minutes. Do not share it with anyone.`,
    templateId: env.MSG91_OTP_TEMPLATE_ID,
    vars: { otp: code, minutes: String(minutes) },
  });

/** Alert template variables: var1 = patient name, var2 = short alert text. */
export const sendAlertSms = (to: string, patientName: string, text: string) => {
  const name = patientName.slice(0, 30);
  const short = text.slice(0, 60);
  return sendSms({
    to,
    text: `OHARA: ${name}: ${text.slice(0, 120)}`,
    templateId: env.MSG91_ALERT_TEMPLATE_ID,
    vars: { var1: name, var2: short },
  });
};
