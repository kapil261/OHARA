import { env, features, isTest } from './config/env.js';
import { createApp } from './app.js';
import { verifySmtp } from './integrations/mailer.js';
import { startJobs } from './jobs/index.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, features }, 'OHARA API listening');
  if (!features.smtp) logger.warn('No SMTP configured: emails and OTP codes are printed to the console (dev only).');
  else
    void verifySmtp().then((r) =>
      r.ok
        ? logger.info({ host: env.SMTP_HOST, port: env.SMTP_PORT }, 'SMTP login OK: sign-in codes and alerts will be emailed')
        : logger.error({ host: env.SMTP_HOST, port: env.SMTP_PORT, error: r.error }, 'SMTP login FAILED: check SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS'),
    );
});

if (env.ENABLE_JOBS && !isTest) startJobs();

const shutdown = () => {
  server.close(() => void prisma.$disconnect().finally(() => process.exit(0)));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
