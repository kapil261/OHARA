import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Page, PageHeader, Section } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { usePid } from '../../lib/data';

type DeviceStatus = 'online' | 'quiet' | 'not_responding' | 'never';
type Sensors = {
  patientName: string;
  thresholdMinutes: number;
  wakingHours: boolean;
  wakeStart: string;
  wakeEnd: string;
  serverTime: string;
  lastActivity: { at: string; minutesAgo: number | null; time: string } | null;
  devices: { id: string; label: string; model: string | null; appVersion: string | null; lastSeenAt: string | null; lastSeenTime: string | null; minutesSinceSeen: number | null; status: DeviceStatus }[];
  openAlert: { id: string; title: string; createdAt: string } | null;
  timeline: { at: string; time: string; kind: 'game' | 'reminder' | 'sos' | 'alert'; title: string; detail: string }[];
  planned: { id: string; name: string; detail: string; icon: string }[];
};

const useSensors = (patientId: string | null) =>
  useQuery({
    enabled: !!patientId,
    queryKey: ['sensors', patientId],
    queryFn: () => api.get<Sensors>(`/patients/${encodeURIComponent(patientId!)}/sensors`),
    refetchInterval: 30_000,
  });

/** Ticks every second so the countdown moves. */
const useNow = () => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return now;
};

const TONE = {
  ok: { ring: 'text-ohara-tea', soft: 'bg-ohara-tea-soft text-ohara-tea-ink', dot: 'bg-ohara-tea', label: 'Responding' },
  warn: { ring: 'text-ohara-amb', soft: 'bg-ohara-amb-soft text-ohara-amb-ink', dot: 'bg-ohara-amb', label: 'Quiet for a while' },
  alert: { ring: 'text-ohara-cri', soft: 'bg-ohara-cri-soft text-ohara-cri-ink', dot: 'bg-ohara-cri', label: 'Not responding' },
  idle: { ring: 'text-ohara-line-strong', soft: 'bg-ohara-sunken text-ohara-muted', dot: 'bg-ohara-line-strong', label: 'No phone yet' },
} as const;

const PLANNED_ICON: Record<string, ReactNode> = {
  fall: <Icon.Shield className="h-7 w-7" />,
  heart: <Icon.Heart className="h-7 w-7" />,
  motion: <Icon.Walk className="h-7 w-7" />,
  bed: <Icon.Moon className="h-7 w-7" />,
  door: <Icon.Home className="h-7 w-7" />,
  pin: <Icon.Pin className="h-7 w-7" />,
  pill: <Icon.Pill className="h-7 w-7" />,
};
const KIND_ICON: Record<Sensors['timeline'][number]['kind'], ReactNode> = {
  game: <Icon.Play className="h-4 w-4" />,
  reminder: <Icon.Bell className="h-4 w-4" />,
  sos: <Icon.Phone className="h-4 w-4" />,
  alert: <Icon.Wifi className="h-4 w-4" />,
};

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Big ring that empties from 40:00 to 0:00 since the phone last checked in. */
const CountdownRing = ({ leftSec, totalSec, tone }: { leftSec: number; totalSec: number; tone: keyof typeof TONE }) => {
  const r = 70;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, leftSec / totalSec));
  return (
    <div className="relative grid h-48 w-48 shrink-0 place-items-center">
      {tone === 'alert' && <span className="absolute inset-6 animate-pulse-ring rounded-pill bg-ohara-cri/30" aria-hidden="true" />}
      <svg viewBox="0 0 160 160" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="80" cy="80" r={r} fill="none" strokeWidth="12" className="text-ohara-sunken" stroke="currentColor" />
        <circle
          cx="80"
          cy="80"
          r={r}
          fill="none"
          strokeWidth="12"
          strokeLinecap="round"
          stroke="currentColor"
          className={`${TONE[tone].ring} transition-[stroke-dashoffset] duration-1000 ease-linear`}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
        />
      </svg>
      <div className="relative text-center">
        <p className="text-4xl font-extrabold tabular-nums tracking-tight">{tone === 'idle' ? '—' : mmss(leftSec)}</p>
        <p className="text-xs font-semibold uppercase tracking-wide text-ohara-muted">{tone === 'alert' ? 'alert sent' : 'until alert'}</p>
      </div>
    </div>
  );
};

/**
 * Sensors: the elder's phone is today's sensor. It checks in every few minutes while OHARA is open; after
 * `thresholdMinutes` (40) without a check-in during waking hours the care team is alerted (push + email).
 * Hardware sensors are listed as coming soon.
 */
export const CaregiverSensors = () => {
  const pid = usePid();
  const q = useSensors(pid);
  const now = useNow();
  const s = q.data;

  if (q.error) {
    return (
      <Page>
        <PageHeader eyebrow="Sensors" title="Sensors" />
        <p className="text-ohara-cri-ink">{errorMessage(q.error)}</p>
      </Page>
    );
  }
  if (!s) {
    return (
      <Page>
        <PageHeader eyebrow="Sensors" title="Sensors" lead="Loading…" />
      </Page>
    );
  }

  const phone = s.devices[0] ?? null;
  // Correct for any clock difference between this computer and the server.
  const skew = Date.parse(s.serverTime) - (q.dataUpdatedAt || now);
  const totalSec = s.thresholdMinutes * 60;
  const sinceSec = phone?.lastSeenAt ? Math.max(0, (now + skew - Date.parse(phone.lastSeenAt)) / 1000) : null;
  const leftSec = sinceSec === null ? 0 : Math.max(0, totalSec - sinceSec);
  const tone: keyof typeof TONE = !phone ? 'idle' : leftSec <= 0 ? 'alert' : sinceSec! >= 30 * 60 ? 'warn' : 'ok';
  const who = s.patientName;

  return (
    <Page wide>
      <PageHeader
        eyebrow="Sensors"
        title={`${who}'s sensors`}
        lead={`${who}'s phone is the first sensor: it checks in every few minutes while OHARA is open. If it stays silent for ${s.thresholdMinutes} minutes during waking hours (${s.wakeStart}–${s.wakeEnd}), the family is alerted.`}
      />

      {/* Live status */}
      <section className={`card flex animate-rise flex-col items-center gap-6 p-6 sm:flex-row sm:p-8 ${tone === 'alert' ? 'border-ohara-cri-line' : ''}`}>
        <CountdownRing leftSec={leftSec} totalSec={totalSec} tone={tone} />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <span className={`chip w-fit ${TONE[tone].soft}`}>
            <span className={`mr-1.5 inline-block h-2 w-2 rounded-pill ${TONE[tone].dot}`} /> {TONE[tone].label}
          </span>
          <h2 className="text-2xl font-extrabold tracking-tight">
            {!phone
              ? `No phone is paired for ${who} yet`
              : tone === 'alert'
                ? `${who}'s phone has not responded for ${Math.round(sinceSec! / 60)} minutes`
                : `Last check-in ${Math.round(sinceSec! / 60)} min ago (${phone.lastSeenTime})`}
          </h2>
          <p className="text-ohara-muted">
            {!phone
              ? 'Pair the elder’s phone from Care team to start the check-ins.'
              : tone === 'alert'
                ? s.wakingHours
                  ? 'The care team has been alerted by push notification and email. Please call or check on them.'
                  : 'It is outside waking hours, so no alert is sent until morning.'
                : `If there is no check-in in the next ${mmss(leftSec)}, everyone on the care team gets an alert.`}
          </p>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="chip bg-ohara-sunken text-ohara-ink">Last activity: {s.lastActivity ? `${s.lastActivity.time}` : 'none yet'}</span>
            <span className="chip bg-ohara-sunken text-ohara-ink">{s.wakingHours ? 'Waking hours: alerts on' : 'Night: alerts paused'}</span>
            {s.openAlert && (
              <Link to="/caregiver/alerts" className="chip bg-ohara-cri-soft text-ohara-cri-ink no-underline">
                Open alert: {s.openAlert.title} →
              </Link>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Phones */}
        <Section title="Phones" className="xl:col-span-1">
          <ul className="flex flex-col gap-3">
            {s.devices.map((d) => {
              const t = d.status === 'online' ? 'ok' : d.status === 'quiet' ? 'warn' : d.status === 'never' ? 'idle' : 'alert';
              return (
                <li key={d.id} className="flex items-center gap-3 rounded-lg bg-ohara-sunken p-3">
                  <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-pill bg-ohara-surface">
                    <Icon.Phone className="h-5 w-5" />
                    <span className={`absolute -right-0.5 -top-0.5 h-3 w-3 rounded-pill border-2 border-ohara-surface ${TONE[t].dot}`} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{d.label}</p>
                    <p className="truncate text-xs text-ohara-muted">{[d.model, d.appVersion && `app ${d.appVersion}`].filter(Boolean).join(' · ') || 'Phone'}</p>
                  </div>
                  <span className="text-right text-xs text-ohara-muted">
                    {d.minutesSinceSeen === null ? 'never' : d.minutesSinceSeen < 1 ? 'just now' : `${d.minutesSinceSeen} min ago`}
                  </span>
                </li>
              );
            })}
            {!s.devices.length && (
              <li className="text-sm text-ohara-muted">
                No phone yet. <Link to="/caregiver/team">Pair one from Care team</Link>.
              </li>
            )}
          </ul>
        </Section>

        {/* Today */}
        <Section title="Today, from the phone" className="xl:col-span-2">
          <ol className="relative flex flex-col gap-0 border-l-2 border-ohara-line pl-5">
            {s.timeline.map((e, i) => (
              <li key={`${e.at}-${i}`} className="relative py-2" style={{ animationDelay: `${i * 30}ms` }}>
                <span
                  className={`absolute -left-[31px] top-2.5 grid h-6 w-6 place-items-center rounded-pill ${
                    e.kind === 'sos' ? 'bg-ohara-cri text-white' : e.kind === 'alert' ? 'bg-ohara-amb-soft text-ohara-amb-ink' : e.kind === 'game' ? 'bg-ohara-ind-soft text-ohara-ind-ink' : 'bg-ohara-tea-soft text-ohara-tea-ink'
                  }`}
                >
                  {KIND_ICON[e.kind]}
                </span>
                <p className="text-sm">
                  <span className="font-semibold">{e.time}</span> · <span className="capitalize">{e.title}</span>{' '}
                  <span className="text-ohara-muted">· {e.detail}</span>
                </p>
              </li>
            ))}
            {!s.timeline.length && <li className="py-2 text-sm text-ohara-muted">Nothing from the phone yet today.</li>}
          </ol>
        </Section>
      </div>

      {/* Coming soon */}
      <Section title="More sensors" action={<span className="chip bg-ohara-ind-soft text-ohara-ind-ink">Coming soon</span>}>
        <p className="-mt-2 mb-4 text-sm text-ohara-muted">Low-cost home sensors that will plug into the same alerts. Planned for the next version.</p>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {s.planned.map((p, i) => (
            <li key={p.id} className="relative flex animate-rise flex-col gap-2 overflow-hidden rounded-xl border border-dashed border-ohara-line-strong p-4" style={{ animationDelay: `${i * 50}ms` }}>
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-ohara-sunken text-ohara-ind-ink">{PLANNED_ICON[p.icon] ?? <Icon.Sparkle className="h-7 w-7" />}</span>
              <p className="font-bold">{p.name}</p>
              <p className="text-sm text-ohara-muted">{p.detail}</p>
              <span className="chip absolute right-3 top-3 bg-ohara-sunken text-[11px] text-ohara-muted">Soon</span>
            </li>
          ))}
        </ul>
      </Section>
    </Page>
  );
};
