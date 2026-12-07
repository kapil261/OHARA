import { describe, expect, it, vi } from 'vitest';

// SMTP "configured": demo addresses must still never reach the mail server.
process.env.SMTP_HOST = 'smtp.test';

const sent = vi.hoisted(() => ({ sendMail: vi.fn(async () => ({})) }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: sent.sendMail, verify: vi.fn() }) } }));

const { isReservedAddress, sendMail } = await import('../src/integrations/mailer.js');

describe('isReservedAddress', () => {
  it('recognises example and test domains', () => {
    for (const a of ['rina@example.com', 'x@sub.example.org', 'a@clinic.test', 'b@host.invalid', 'c@localhost']) expect(isReservedAddress(a)).toBe(true);
  });
  it('leaves real domains alone', () => {
    for (const a of ['someone@gmail.com', 'care@example-clinic.in', 'x@notexample.com']) expect(isReservedAddress(a)).toBe(false);
  });
});

describe('sendMail', () => {
  it('sends only to real addresses', async () => {
    sent.sendMail.mockClear();
    expect(await sendMail({ to: ['rina@example.com', 'family@gmail.com'], subject: 's', text: 't' })).toBe(true);
    expect(sent.sendMail).toHaveBeenCalledTimes(1);
    expect((sent.sendMail.mock.calls[0] as unknown as [{ to: string }])[0].to).toBe('family@gmail.com');
  });
  it('never contacts the server for demo-only recipients', async () => {
    sent.sendMail.mockClear();
    await sendMail({ to: 'rina@example.com', subject: 's', text: 't' });
    expect(sent.sendMail).not.toHaveBeenCalled();
  });
});
