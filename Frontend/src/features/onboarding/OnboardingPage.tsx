import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useGateMe } from '../../app/AppGate';
import { BigButton, BrandMark, Icon } from '../../components/ui';
import { api, errorMessage, queries } from '../../lib/api';
import { createPairingCode, useDevices } from '../../lib/live';
import { useAuthStore } from '../../store/authStore';
import type { MeResponse } from '../../types';

const STEPS = ['About them', 'Consent', 'Their phone'] as const;

/** Step indicator: numbered pills joined by a track — the current one violet, done ones lime. */
const Stepper = ({ step }: { step: number }) => (
  <ol className="flex items-center gap-2" aria-label="Setup progress">
    {STEPS.map((label, i) => {
      const n = i + 1;
      const state = n < step ? 'done' : n === step ? 'now' : 'next';
      return (
        <li key={label} className="flex flex-1 items-center gap-2" aria-current={state === 'now' ? 'step' : undefined}>
          <span
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-pill text-base font-bold ${
              state === 'done'
                ? 'bg-ohara-lime text-ohara-lime-ink'
                : state === 'now'
                  ? 'bg-ohara-ind text-white'
                  : 'bg-ohara-sunken text-ohara-muted'
            }`}
          >
            {state === 'done' ? <Icon.Check className="h-5 w-5" /> : n}
          </span>
          <span className={`hidden text-sm font-semibold sm:inline ${state === 'next' ? 'text-ohara-muted' : 'text-ohara-ink'}`}>
            {label}
          </span>
          {n < STEPS.length && <span className={`h-1 flex-1 rounded-pill ${n < step ? 'bg-ohara-lime' : 'bg-ohara-line'}`} />}
        </li>
      );
    })}
  </ol>
);

const LANGUAGES = ['English', 'Assamese', 'Hindi', 'Bengali', 'Bodo', 'Manipuri'];

const CONSENT_ITEMS: { scope: 'care_data' | 'location'; title: string; text: string; required?: boolean }[] = [
  {
    scope: 'care_data',
    title: 'Reminders, games and progress',
    text: 'Reminder answers and game results are saved so the care team can see how they are doing compared with their own usual.',
    required: true,
  },
  { scope: 'location', title: 'Location with SOS (optional)', text: 'When they press SOS, their phone shares where they are with the care team.' },
];

/** The 6-digit code the elder types on their phone, with a live countdown and the pairing status from the API. */
const PairStep = ({ onDone }: { onDone: () => void }) => {
  const [code, setCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const { devices } = useDevices();
  const paired = devices.length > 0;

  const newCode = async () => {
    setError(null);
    try {
      const r = await createPairingCode();
      setCode({ code: r.code, expiresAt: new Date(r.expiresAt).getTime() });
    } catch (e) {
      setError(errorMessage(e, 'Could not create a code'));
    }
  };

  useEffect(() => {
    void newCode();
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const left = code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0;

  return (
    <>
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Set up their phone</h1>
        <p className="mt-1 text-base text-ohara-muted">
          On the elder's phone, open OHARA, tap <b>Elder's phone</b> and type this code.
        </p>
      </header>
      <div className="flex flex-col items-center gap-3 rounded-lg border-2 border-dashed border-ohara-line-strong bg-ohara-surface p-8">
        {paired ? (
          <span className="inline-flex items-center gap-2 rounded-pill bg-ohara-tea-soft px-4 py-2 text-base font-semibold text-ohara-tea-ink">
            <Icon.Check className="h-5 w-5" /> Phone connected
          </span>
        ) : code && left > 0 ? (
          <>
            <span className="font-mono text-4xl font-bold tracking-[0.3em] text-ohara-ind-ink">{code.code}</span>
            <span className="inline-flex items-center gap-2 rounded-pill bg-ohara-lime-soft px-4 py-1.5 text-sm font-semibold text-ohara-lime-ink">
              <span className="h-2.5 w-2.5 animate-pulse rounded-pill bg-ohara-lime ring-1 ring-ohara-lime-ink/30" />
              Waiting for the phone · {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
            </span>
          </>
        ) : (
          <button type="button" className="btn-secondary" onClick={newCode}>
            <Icon.Refresh className="h-5 w-5" /> {code ? 'Code expired — get a new one' : 'Get a code'}
          </button>
        )}
        {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
      </div>
      <BigButton variant="primary" className="w-full" onClick={onDone}>
        {paired ? 'Go to the dashboard' : "I'll do this later"} <Icon.Arrow className="h-6 w-6" />
      </BigButton>
    </>
  );
};

/**
 * Onboarding for a signed-in caregiver: create the patient (POST /patients with guardian consent),
 * then pair the elder's phone with a caregiver-generated code. Every step is done by the API.
 */
export const OnboardingPage = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useGateMe();
  const pairing = new URLSearchParams(useLocation().search).has('pair');
  const [step, setStep] = useState(pairing ? 3 : 1);
  const [form, setForm] = useState({ caregiverName: '', relation: '', displayName: '', fullName: '', age: '', place: '', language: 'English' });
  const [location, setLocation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const needsName = !me.displayName || me.displayName.includes('@') || me.displayName.startsWith('+');

  const create = async () => {
    setError(null);
    setSaving(true);
    try {
      const age = Number(form.age);
      const r = await api.post<{ me: MeResponse }>('/patients', {
        displayName: form.displayName.trim(),
        fullName: form.fullName.trim() || undefined,
        age: Number.isFinite(age) && age > 0 ? age : undefined,
        place: form.place.trim() || undefined,
        language: form.language,
        relation: form.relation.trim() || undefined,
        caregiverName: form.caregiverName.trim() || undefined,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || undefined,
        consent: true,
        consentText: CONSENT_ITEMS.filter((c) => c.required || (c.scope === 'location' && location)).map((c) => c.text).join(' '),
        consentScopes: ['care_data', ...(location ? ['location'] : [])],
      });
      useAuthStore.getState().setAuth(r.me, '');
      // The account now has a patient; ?pair keeps this page open for the last step.
      navigate('/onboarding?pair=1', { replace: true });
      qc.setQueryData(queries.me, r.me);
      setStep(3);
    } catch (e) {
      setError(errorMessage(e, 'Could not save. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const finish = async () => {
    await qc.invalidateQueries({ queryKey: queries.me });
    navigate('/caregiver', { replace: true });
  };

  const aboutValid = form.displayName.trim().length > 0 && (!needsName || form.caregiverName.trim().length > 0);

  return (
    <div data-size="elder" className="flex min-h-screen flex-col items-center bg-ohara-bg px-4 py-8 sm:py-12">
      <div className="mb-8 flex w-full max-w-2xl items-center justify-between">
        <BrandMark />
      </div>

      <div className="card w-full max-w-2xl animate-rise p-6 sm:p-10">
        <Stepper step={step} />

        <div key={step} className="mt-8 flex animate-rise flex-col gap-5">
          {step === 1 && (
            <>
              <header>
                <h1 className="text-2xl font-bold tracking-tight">Who are you caring for?</h1>
                <p className="mt-1 text-base text-ohara-muted">Let's plant their tree. It takes about a minute.</p>
              </header>
              {needsName && (
                <label className="flex flex-col gap-2">
                  <span className="eyebrow">Your name</span>
                  <input className="input" value={form.caregiverName} onChange={set('caregiverName')} placeholder="e.g. Rina" maxLength={80} />
                </label>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-2">
                  <span className="eyebrow">What they like to be called</span>
                  <input className="input" value={form.displayName} onChange={set('displayName')} placeholder="e.g. Aita" maxLength={40} required />
                </label>
                <label className="flex flex-col gap-2">
                  <span className="eyebrow">Full name</span>
                  <input className="input" value={form.fullName} onChange={set('fullName')} placeholder="Optional" maxLength={80} />
                </label>
                <label className="flex flex-col gap-2">
                  <span className="eyebrow">Age</span>
                  <input className="input" type="number" min={1} max={130} value={form.age} onChange={set('age')} placeholder="Optional" />
                </label>
                <label className="flex flex-col gap-2">
                  <span className="eyebrow">Town or village</span>
                  <input className="input" value={form.place} onChange={set('place')} placeholder="Optional" maxLength={80} />
                </label>
                <label className="flex flex-col gap-2">
                  <span className="eyebrow">Language they speak</span>
                  <select className="input appearance-none" value={form.language} onChange={set('language')}>
                    {LANGUAGES.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-2">
                  <span className="eyebrow">You are their…</span>
                  <input className="input" value={form.relation} onChange={set('relation')} placeholder="e.g. Daughter" maxLength={40} />
                </label>
              </div>
              <BigButton variant="primary" className="w-full" disabled={!aboutValid} onClick={() => setStep(2)}>
                Continue <Icon.Arrow className="h-6 w-6" />
              </BigButton>
            </>
          )}

          {step === 2 && (
            <>
              <header>
                <h1 className="text-2xl font-bold tracking-tight">Guardian consent</h1>
                <p className="mt-1 text-base text-ohara-muted">A guardian must agree before any data is collected (DPDP Act, 2023). You can change this later.</p>
              </header>
              <ul className="flex flex-col gap-3 rounded-lg bg-ohara-sunken p-5">
                {CONSENT_ITEMS.map((c) => (
                  <li key={c.scope} className="flex gap-3 text-base">
                    <input
                      type="checkbox"
                      className="mt-1 h-5 w-5 shrink-0 accent-[var(--ohara-ind,#5b4bd6)]"
                      checked={c.required ? true : location}
                      disabled={c.required}
                      onChange={(e) => setLocation(e.target.checked)}
                      aria-label={c.title}
                    />
                    <span>
                      <span className="font-semibold">{c.title}</span>
                      <span className="block text-ohara-muted">{c.text}</span>
                    </span>
                  </li>
                ))}
                <li className="text-sm text-ohara-muted">Data is shared only with the care team you choose. You can export or delete everything at any time.</li>
              </ul>
              {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
              <div className="flex flex-col-reverse gap-3 sm:flex-row">
                <BigButton variant="secondary" className="sm:flex-1" onClick={() => setStep(1)} disabled={saving}>
                  Back
                </BigButton>
                <BigButton variant="primary" className="sm:flex-[2]" onClick={create} disabled={saving}>
                  <Icon.Shield className="h-6 w-6" /> {saving ? 'Saving…' : 'I consent'}
                </BigButton>
              </div>
            </>
          )}

          {step === 3 && <PairStep onDone={finish} />}
        </div>
      </div>
    </div>
  );
};
