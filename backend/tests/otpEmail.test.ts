import { describe, expect, it } from 'vitest';
import { otpEmail, teamContacts } from '../src/integrations/emailTemplates.js';
import { env } from '../src/config/env.js';

describe('sign-in code email', () => {
  it('parses team contacts with and without names, dropping invalid ones', () => {
    expect(teamContacts('Kapil <k@example.com>, a@example.com, not-an-email, ')).toEqual([
      { name: 'Kapil', email: 'k@example.com' },
      { name: null, email: 'a@example.com' },
    ]);
    expect(teamContacts('')).toEqual([]);
  });

  it('welcomes from Team Last of Us and shows the code in text and HTML', () => {
    const m = otpEmail('482913', 10);
    expect(m.subject).toContain('482913');
    expect(m.text).toContain('Team Last of Us');
    expect(m.text).toContain('482913');
    expect(m.text).toContain('10 minutes');
    expect(m.html).toContain('Welcome to');
    expect(m.html.match(/>(\d)</g)?.length).toBeGreaterThanOrEqual(6);
  });

  it('shows a Connect with us button to the admin address without printing the address', () => {
    env.CONTACT_EMAIL = 'admin-contact@example.com';
    const m = otpEmail('482913', 10);
    expect(m.html).toContain('href="mailto:admin-contact@example.com');
    expect(m.html).toContain('Connect with us');
    expect(m.html.replace(/href="[^"]*"/g, '')).not.toContain('admin-contact@example.com');
    expect(m.text).not.toContain('admin-contact@example.com');
  });
});
