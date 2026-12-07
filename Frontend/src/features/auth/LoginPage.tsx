import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useNavigate, useLocation } from 'react-router-dom';
import { BigButton, BrandMark, Icon, TreeLines, TreeMark } from '../../components/ui';
import { api, errorMessage, queries } from '../../lib/api';
import { homeFor } from '../../app/AppGate';
import { useAuthStore } from '../../store/authStore';
import { useMe } from '../../lib/queries';
import type { MeResponse } from '../../types';

type Mode = 'email' | 'phone' | 'device';

/**
 * Sign in against the backend:
 *  - email or mobile number + one-time code (the code is sent by email, or by SMS through the configured gateway);
 *  - or, on the elder's phone, the 6-digit pairing code from the caregiver (no account, a long-lived device token).
 */
export const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const setAuth = useAuthStore((s) => s.setAuth);
  const setDeviceAuth = useAuthStore((s) => s.setDeviceAuth);
  const params = new URLSearchParams(location.search);
  const [mode, setMode] = useState<Mode>(params.get('phone') ? 'phone' : 'email');
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [phone, setPhone] = useState(params.get('phone') ?? '');
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [pairCode, setPairCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const next = params.get('next');
  // Already signed in (valid session cookie, paired phone or admin "Open as")? Skip the form.
  const signedIn = useMe(true);
  const contact = mode === 'phone' ? { phone: phone.trim() } : { email: email.trim() };
  const shownContact = mode === 'phone' ? phone.trim() : email.trim();

  const finish = (me: MeResponse) => {
    const home = homeFor(me.role);
    navigate(next && next.startsWith(home) ? next : me.onboardingCompleted ? home : '/onboarding', { replace: true });
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    setSent(false);
    setOtp('');
    setError(null);
  };

  const onSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post('/auth/otp/request', contact);
      setOtp('');
      setSent(true);
    } catch (err) {
      setError(errorMessage(err, 'Could not send code'));
    } finally {
      setLoading(false);
    }
  };

  const onVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { token, me } = await api.post<{ token: string; me: MeResponse }>('/auth/otp/verify', { ...contact, otp });
      qc.clear();
      setAuth(me, token);
      qc.setQueryData(queries.me, me);
      finish(me);
    } catch (err) {
      setError(errorMessage(err, 'Could not verify code'));
    } finally {
      setLoading(false);
    }
  };

  const onPair = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { token, me } = await api.post<{ token: string; me: MeResponse }>('/devices/pair/claim', {
        code: pairCode,
        model: navigator.userAgent.match(/\(([^)]+)\)/)?.[1]?.slice(0, 60),
        appVersion: 'web',
      });
      qc.clear();
      setDeviceAuth(me, token);
      qc.setQueryData(queries.me, me);
      navigate('/patient', { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'That code did not work'));
    } finally {
      setLoading(false);
    }
  };

  if (signedIn.data) {
    const home = homeFor(signedIn.data.role);
    return <Navigate to={next && next.startsWith(home) ? next : signedIn.data.onboardingCompleted ? home : '/onboarding'} replace />;
  }

  // [mode, label, short label for narrow phones]
  const tabs: [Mode, string, string][] = [
    ['email', 'Email', 'Email'],
    ['phone', 'Mobile', 'Mobile'],
    ['device', "Elder's phone", 'Elder'],
  ];

  return (
    <div data-size="elder" className="flex min-h-screen w-full overflow-x-hidden bg-ohara-bg">
      {/* Brand panel (Hawkr's near-black rail) — hidden on phones */}
      <aside className="relative hidden w-[44%] max-w-xl shrink-0 flex-col justify-between gap-8 overflow-hidden bg-ohara-night p-10 text-white lg:flex">
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-pill bg-ohara-ind/60 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute right-10 top-1/3 h-40 w-40 rounded-pill bg-ohara-lime/20 blur-3xl" />
        <TreeLines className="absolute bottom-24 right-0 h-[46%] w-full text-ohara-lime/20" />
        <TreeMark className="absolute -right-10 top-24 h-64 w-64 text-white/[0.04]" />
        <BrandMark onDark />
        <div className="relative flex flex-col gap-4">
          <p className="text-4xl font-extrabold leading-tight tracking-tight">
            Every <span className="text-ohara-lime">memory</span> is a leaf on your tree.
          </p>
          <p className="max-w-sm text-lg text-white/70">
            Like a great old tree that keeps its stories, OHARA holds on to the moments that matter — for elders, and the families who are their roots.
          </p>
        </div>
        <ul className="relative flex flex-col gap-3 text-base text-white/80">
          {['Speaks your language', 'Reminders on time, every day', "Your family's voice, every day"].map((t) => (
            <li key={t} className="flex items-center gap-3">
              <span className="grid h-7 w-7 place-items-center rounded-pill bg-ohara-lime text-ohara-night">
                <Icon.Leaf className="h-4 w-4" />
              </span>
              {t}
            </li>
          ))}
        </ul>
      </aside>

      {/* Form */}
      <main className="flex min-w-0 flex-1 items-center justify-center overflow-y-auto px-4 py-6 sm:p-8">
        <div className="card w-full min-w-0 max-w-md animate-rise p-5 sm:p-8">
          <div className="mb-6 lg:hidden">
            <BrandMark />
          </div>
          <div role="tablist" aria-label="How to sign in" className="mb-6 grid grid-cols-3 gap-1 rounded-pill bg-ohara-sunken p-1">
            {tabs.map(([m, label, short]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchMode(m)}
                className={`min-w-0 truncate whitespace-nowrap rounded-pill px-2 py-2 text-sm font-semibold transition-colors ${mode === m ? 'bg-ohara-surface text-ohara-ink shadow-card' : 'text-ohara-muted hover:text-ohara-ink'}`}
              >
                <span className="sm:hidden">{short}</span>
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          {mode === 'device' ? (
            <>
              <h1 className="text-2xl font-bold tracking-tight">Set up this phone</h1>
              <p className="mb-6 mt-1 text-base text-ohara-muted">Ask your family for the 6-digit code from their OHARA app, then type it here.</p>
              <form onSubmit={onPair} className="flex flex-col gap-4">
                <label className="flex flex-col gap-2">
                  <span className="eyebrow">Pairing code</span>
                  <input
                    className="input text-center text-2xl font-semibold tracking-[0.4em]"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="••••••"
                    value={pairCode}
                    onChange={(e) => setPairCode(e.target.value.replace(/\D/g, ''))}
                    required
                  />
                </label>
                {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
                <BigButton variant="primary" type="submit" disabled={loading || pairCode.length < 6} className="w-full">
                  {loading ? 'Connecting…' : 'Connect this phone'} <Icon.Arrow className="h-6 w-6" />
                </BigButton>
              </form>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold tracking-tight">{sent ? 'Enter your code' : 'Welcome'}</h1>
              <p className="mb-6 mt-1 text-base text-ohara-muted">
                {sent
                  ? `We sent a 6-digit code to ${shownContact}.`
                  : mode === 'phone'
                    ? 'Sign in with your mobile number — we will text you a code.'
                    : 'Sign in with your email — we will send you a code.'}
              </p>

              {!sent ? (
                <form onSubmit={onSend} className="flex flex-col gap-4">
                  {mode === 'email' ? (
                    <label className="flex flex-col gap-2">
                      <span className="eyebrow">Email</span>
                      <input className="input" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
                    </label>
                  ) : (
                    <label className="flex flex-col gap-2">
                      <span className="eyebrow">Mobile number</span>
                      <input className="input" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} required />
                    </label>
                  )}
                  {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
                  <BigButton variant="primary" type="submit" disabled={loading || !shownContact} className="w-full">
                    {loading ? 'Sending…' : 'Send code'} <Icon.Arrow className="h-6 w-6" />
                  </BigButton>
                </form>
              ) : (
                <form onSubmit={onVerify} className="flex flex-col gap-4">
                  <label className="flex flex-col gap-2">
                    <span className="eyebrow">Code</span>
                    <input
                      className="input text-center text-xl font-semibold tracking-[0.4em]"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="••••••"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                      required
                    />
                  </label>
                  {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
                  <BigButton variant="primary" type="submit" disabled={loading || otp.length < 6} className="w-full">
                    {loading ? 'Verifying…' : 'Verify'}
                  </BigButton>
                  <BigButton variant="ghost" type="button" onClick={() => setSent(false)} className="w-full">
                    {mode === 'phone' ? 'Change number' : 'Change email'}
                  </BigButton>
                </form>
              )}
            </>
          )}

          <p className="mt-6 text-center text-base">
            New here? Sign in above with your email or number — you'll set up your family member next.
          </p>

          <p className="mt-4 flex items-center gap-2 text-sm text-ohara-muted">
            <Icon.Shield className="h-5 w-5 shrink-0" />
            Your data is kept private and only shared with your care team.
          </p>
          <p className="mt-4 border-t border-ohara-line pt-4 text-center text-sm text-ohara-muted">
            <a href="/" className="font-semibold text-ohara-ind-ink no-underline hover:underline">About OHARA</a> · Created by{' '}
            <a href="/#team" className="font-semibold text-ohara-ind-ink no-underline hover:underline">Team Last of Us</a>
          </p>
        </div>
      </main>
    </div>
  );
};
