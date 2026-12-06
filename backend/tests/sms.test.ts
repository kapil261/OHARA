import { afterEach, describe, expect, it, vi } from 'vitest';

/** Load sms.ts with a given env (env.ts is parsed once per module load). */
async function loadSms(vars: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
  return import('../src/integrations/sms.js');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// The first test in each case pays for a fresh import of env, logger and sms.ts, which is slow on a busy machine.
describe('SMS providers', { timeout: 20_000 }, () => {
  it('sends the OTP through SMS Gateway for Android with basic auth and a TTL', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"id":"x"}', { status: 202 }));
    const { sendOtpSms } = await loadSms({
      SMSGATE_URL: 'http://192.168.1.20:8080/',
      SMSGATE_USERNAME: 'user',
      SMSGATE_PASSWORD: 'pass',
      SMSGATE_SIM_NUMBER: '2',
    });

    await expect(sendOtpSms('+919876543210', '123456', 10)).resolves.toBe(true);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('http://192.168.1.20:8080/messages');
    expect((init!.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('user:pass').toString('base64')}`);
    const body = JSON.parse(String(init!.body));
    expect(body.phoneNumbers).toEqual(['+919876543210']);
    expect(body.textMessage.text).toContain('123456');
    expect(body.ttl).toBe(600);
    expect(body.simNumber).toBe(2);
  });

  it('reports failure when the gateway rejects the message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unauthorized', { status: 401 }));
    const { sendAlertSms } = await loadSms({ SMSGATE_USERNAME: 'user', SMSGATE_PASSWORD: 'wrong' });
    await expect(sendAlertSms('+919876543210', 'Bina', 'Missed evening medicine')).resolves.toBe(false);
  });

  it('prefers MSG91 when SMS_PROVIDER=msg91', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    const { sendOtpSms } = await loadSms({
      SMS_PROVIDER: 'msg91',
      SMSGATE_USERNAME: 'user',
      SMSGATE_PASSWORD: 'pass',
      MSG91_AUTH_KEY: 'key',
      MSG91_OTP_TEMPLATE_ID: 'tpl',
    });
    await sendOtpSms('+919876543210', '123456', 10);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('msg91.com');
  });

  it('sends nothing when no provider is configured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { sendOtpSms } = await loadSms({ SMSGATE_USERNAME: '', SMSGATE_PASSWORD: '', MSG91_AUTH_KEY: '' });
    await expect(sendOtpSms('+919876543210', '123456', 10)).resolves.toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
