import { beforeEach, describe, expect, it, vi } from 'vitest';

// This file runs with an SMTP server "configured", so a failed send must be reported to the person.
process.env.SMTP_HOST = 'smtp.test';

const db = vi.hoisted(() => ({
  otpCode: { count: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
}));
vi.mock('../src/lib/prisma.js', () => ({ prisma: db }));
const mail = vi.hoisted(() => ({ sendMail: vi.fn(), simpleHtml: vi.fn(() => '<p></p>') }));
vi.mock('../src/integrations/mailer.js', () => mail);
vi.mock('../src/integrations/sms.js', () => ({ sendOtpSms: vi.fn() }));

const { requestOtp } = await import('../src/modules/auth/service.js');

beforeEach(() => {
  vi.resetAllMocks();
  db.otpCode.count.mockResolvedValue(0);
});

describe('requestOtp with SMTP configured', () => {
  it('succeeds when the email was handed to SMTP', async () => {
    mail.sendMail.mockResolvedValue(true);
    await expect(requestOtp('rina@example.com')).resolves.toMatchObject({ sent: true, channel: 'email' });
  });

  it('tells the person when the email could not be sent, and burns the unsent code', async () => {
    mail.sendMail.mockResolvedValue(false);
    await expect(requestOtp('rina@example.com')).rejects.toMatchObject({ status: 503, code: 'EMAIL_SEND_FAILED' });
    // Once before creating the new code, once to burn it after the failed send.
    expect(db.otpCode.updateMany).toHaveBeenCalledTimes(2);
  });
});
