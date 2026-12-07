import { useEffect, useState } from 'react';
import { useT } from '../../i18n/strings';
import { Link } from 'react-router-dom';
import { Avatar, HoldToConfirm, Icon } from '../../components/ui';
import { useConsentStatus, useTeam } from '../../lib/live';
import { sendSos } from '../../lib/data';
import { sayPt, usePt } from '../../i18n/patient';
import { stopSpeaking } from '../../lib/voice';
import { useUiStore } from '../../store/uiStore';

/** SOS: hold-to-confirm sends POST /patients/:id/sos; the server alerts the care team. Calm, no countdown. */
export const SosPage = () => {
  const sent = useUiStore((s) => s.sosSent);
  const setSent = useUiStore((s) => s.setSosSent);
  const [failed, setFailed] = useState(false);
  const consent = useConsentStatus();
  const p = usePt();
  const str = useT();
  // Say what to do (the elder may not read), and confirm out loud once help was called.
  useEffect(() => {
    const t = window.setTimeout(() => sayPt((s) => (sent ? s.sosSentSpeech : s.sosSpeech)), 300);
    return () => {
      window.clearTimeout(t);
      stopSpeaking();
    };
  }, [sent]);

  /** Where the phone is, only if the guardian agreed to share location; gives up after 5 s so help is never delayed. */
  const locate = () =>
    new Promise<{ lat: number; lng: number; accuracy?: number } | undefined>((resolve) => {
      if (!consent?.location || !('geolocation' in navigator)) return resolve(undefined);
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
        () => resolve(undefined),
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 60_000 },
      );
    });

  const onConfirm = async () => {
    setFailed(false);
    const ok = await sendSos(await locate());
    if (ok) setSent(true);
    else setFailed(true);
  };
  const contacts = useTeam().slice(0, 2);

  return (
    <div className={`flex min-h-full flex-col items-center justify-center gap-10 px-4 py-10 transition-colors duration-500 ${sent ? 'bg-ohara-tea-soft' : 'bg-ohara-cri-soft'}`}>
      <div className="flex max-w-xl animate-rise flex-col items-center gap-3 text-center">
        <h1 className={`text-4xl font-extrabold tracking-tight ${sent ? 'text-ohara-tea-ink' : 'text-ohara-cri-ink'}`}>
          {sent ? p.helpComing : p.needHelp}
        </h1>
        <p className="text-lg text-ohara-ink">
          {sent ? p.toldLead : p.holdLead}
        </p>
      </div>

      <HoldToConfirm onConfirm={() => void onConfirm()} done={sent}>
        {p.holdButton}
      </HoldToConfirm>
      {failed && <p role="alert" className="text-lg font-semibold text-ohara-cri-ink">{p.sendFailed}</p>}

      <div className="flex w-full max-w-2xl animate-rise flex-col gap-4" style={{ animationDelay: '120ms' }}>
        <p className="text-center text-base font-semibold text-ohara-muted">{sent ? p.weTold : p.weWillTell}</p>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {contacts.map((c) => (
            <li key={c.id} className="flex items-center gap-4 rounded-xl bg-ohara-surface/80 p-4">
              <Avatar name={c.name} hue={c.hue} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-bold">{c.name}</p>
                <p className="truncate text-sm text-ohara-muted">{c.role}</p>
              </div>
              {sent && <Icon.Check className="h-7 w-7 shrink-0 text-ohara-tea" />}
            </li>
          ))}
        </ul>
        {/* India's public emergency lines: always available, no personal numbers on the elder's phone. */}
        <div className="flex flex-col gap-2">
          <p className="text-center text-base font-semibold text-ohara-muted">{str.emergencyNumbers}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(
              [
                ['112', str.emergency112],
                ['108', str.ambulance108],
                ['14567', str.elderline],
              ] as const
            ).map(([n, label]) => (
              <a key={n} href={`tel:${n}`} className="flex items-center gap-3 rounded-xl bg-ohara-surface p-4 text-ohara-ink no-underline shadow-card hover:shadow-lift">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-pill bg-ohara-cri text-white">
                  <Icon.Phone className="h-6 w-6" />
                </span>
                <span className="min-w-0">
                  <span className="block text-2xl font-extrabold tracking-tight">{n}</span>
                  <span className="block truncate text-sm text-ohara-muted">{label}</span>
                </span>
              </a>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-pill bg-ohara-surface/70 px-4 py-2 text-sm font-medium text-ohara-muted">
            <Icon.Wifi className="h-5 w-5" /> {p.needsInternet}
          </span>
          <Link to="/patient" className="btn-secondary no-underline">
            <Icon.Back /> {p.backHome}
          </Link>
        </div>
      </div>
    </div>
  );
};
