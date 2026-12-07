import 'dotenv/config';
import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : ['1', 'true', 'yes'].includes(v.toLowerCase())));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  APP_URL: z.string().default('http://localhost:5173'),
  DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),

  DATABASE_URL: z.string().optional(),
  DIRECT_URL: z.string().optional(),

  JWT_SECRET: z.string().default('dev-only-insecure-secret-change-me'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_DAYS: z.coerce.number().default(30),
  DEVICE_TOKEN_DAYS: z.coerce.number().default(180),
  OTP_TTL_MIN: z.coerce.number().default(10),
  OTP_MAX_ATTEMPTS: z.coerce.number().default(5),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: bool(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default('OHARA <no-reply@example.com>'),

  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER: z.string().default('ohara'),

  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@example.com'),

  // Blank = ML service not deployed; the backend uses its local heuristics.
  ML_URL: z.string().optional(),
  ML_TIMEOUT_MS: z.coerce.number().default(3000),
  ML_API_KEY: z.string().optional(),
  ML_HEALTH_TIMEOUT_MS: z.coerce.number().default(1500),

  BHASHINI_USER_ID: z.string().optional(),
  BHASHINI_API_KEY: z.string().optional(),
  BHASHINI_PIPELINE_ID: z.string().default('64392f96daac500b55c543cd'),

  // SMS provider: smsgate (your own Android phone, free), msg91 (DLT templates), or blank = auto
  // (smsgate if its credentials are set, else msg91 if set, else SMS is printed to the console in dev).
  SMS_PROVIDER: z.enum(['smsgate', 'msg91']).optional().or(z.literal('').transform(() => undefined)),
  // SMS Gateway for Android (https://sms-gate.app). Cloud: https://api.sms-gate.app/3rdparty/v1
  // Local server mode: http://<phone-ip>:8080   Private server: https://your-host/api/3rdparty/v1
  SMSGATE_URL: z.string().default('https://api.sms-gate.app/3rdparty/v1'),
  SMSGATE_USERNAME: z.string().optional(),
  SMSGATE_PASSWORD: z.string().optional(),
  // Optional: SIM slot (1 or 2) and device id when the account has several phones.
  SMSGATE_SIM_NUMBER: z.coerce.number().int().min(1).max(3).optional().or(z.literal('').transform(() => undefined)),
  SMSGATE_DEVICE_ID: z.string().optional(),
  // SMS via MSG91 (DLT-approved Flow templates).
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_SENDER_ID: z.string().optional(),
  MSG91_OTP_TEMPLATE_ID: z.string().optional(),
  MSG91_ALERT_TEMPLATE_ID: z.string().optional(),

  // Reminder escalation ladder, minutes after the reminder is due.
  REPEAT_AFTER_MIN: z.coerce.number().min(1).default(5),
  // How long an unanswered reminder keeps ringing on the elder's phone.
  RING_FOR_MIN: z.coerce.number().min(5).default(180),
  MISSED_AFTER_MIN: z.coerce.number().default(30),
  SMS_AFTER_MIN: z.coerce.number().default(45),
  EMAIL_AFTER_MIN: z.coerce.number().default(45),
  MAX_SNOOZES: z.coerce.number().int().min(0).default(6),
  // Raise a "phone offline" alert after this many hours without contact.
  DEVICE_SILENT_HOURS: z.coerce.number().default(48),
  // Elder's phone with no contact for this long during waking hours: alert the care team (Sensors tab).
  // Team contacts shown in emails, e.g. "Name <a@b.com>, c@d.com". Kept in .env, never in the code.
  TEAM_EMAILS: z.string().optional(),
  // The one address behind the email's "Connect with us" button (not shown in the email).
  CONTACT_EMAIL: z.string().optional(),
  DEVICE_UNRESPONSIVE_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(40),
  // Inactivity alert: no game, reminder answer or SOS for this many waking hours -> alert the care team.
  INACTIVITY_HOURS: z.coerce.number().min(1).max(16).default(6),
  // Waking hours (patient's local time) during which inactivity is watched.
  WAKE_START: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('07:00'),
  WAKE_END: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('21:00'),
  // Days without any game before a "no games" alert.
  NO_GAMES_DAYS: z.coerce.number().int().min(1).max(14).default(3),
  // Days a deleted patient can be restored before everything is purged.
  DELETE_GRACE_DAYS: z.coerce.number().default(30),
  ENABLE_JOBS: bool(true),
  LOG_LEVEL: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional()),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';

const smsGateReady = Boolean(env.SMSGATE_USERNAME && env.SMSGATE_PASSWORD);
const msg91Ready = Boolean(env.MSG91_AUTH_KEY && env.MSG91_OTP_TEMPLATE_ID);
/** The SMS provider in use, or null when SMS is not configured. */
export const smsProvider: 'smsgate' | 'msg91' | null =
  env.SMS_PROVIDER === 'smsgate' ? (smsGateReady ? 'smsgate' : null)
  : env.SMS_PROVIDER === 'msg91' ? (msg91Ready ? 'msg91' : null)
  : smsGateReady ? 'smsgate' : msg91Ready ? 'msg91' : null;

// Production must fail fast on unsafe config instead of running half-secured.
const prodErrors: string[] = [];
if (isProd) {
  if (env.JWT_SECRET.startsWith('dev-only') || env.JWT_SECRET.length < 32) prodErrors.push('JWT_SECRET must be set to at least 32 characters.');
  if (env.ML_URL && (!env.ML_API_KEY || env.ML_API_KEY.startsWith('dev-only'))) prodErrors.push('ML_API_KEY must be set when ML_URL is configured.');
  // Without a delivery channel nobody can receive a sign-in code, and the dev console fallback would leak codes into logs.
  if (!env.SMTP_HOST && !smsProvider) prodErrors.push('SMTP_HOST or an SMS provider (SMSGATE_* or MSG91_*) must be set in production (sign-in codes need a delivery channel).');
  if (!env.DATABASE_URL) prodErrors.push('DATABASE_URL must be set in production.');
}
if (prodErrors.length) {
  console.error(`Refusing to start in production:\n- ${prodErrors.join('\n- ')}`);
  process.exit(1);
}

export const features = {
  smtp: Boolean(env.SMTP_HOST),
  cloudinary: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
  push: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY),
  bhashini: Boolean(env.BHASHINI_USER_ID && env.BHASHINI_API_KEY),
  ml: Boolean(env.ML_URL),
  sms: smsProvider !== null,
  // Spoken Indian languages: Bhashini when configured, otherwise the open-source voices in the AI service.
  tts: Boolean((env.BHASHINI_USER_ID && env.BHASHINI_API_KEY) || env.ML_URL),
};
