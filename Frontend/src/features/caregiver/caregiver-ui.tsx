import { useEffect, useState, type ReactNode } from 'react';
import { Avatar, Icon } from '../../components/ui';
import { type AlertLevel } from '../../lib/models';
import { useProgress, useTeam } from '../../lib/live';
import { acknowledge, resolveAlert, useAlerts, type Alert, type AlertStatus } from '../../lib/data';
import { errorMessage } from '../../lib/api';

/** A stat tile: label, the big figure, one line of context. */
export const StatTile = ({
  icon,
  label,
  value,
  note,
  tint,
  delay = 0,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  note: ReactNode;
  tint: string;
  delay?: number;
}) => (
  <div className="card flex animate-rise flex-col gap-4 p-5" style={{ animationDelay: `${delay}ms` }}>
    <div className="flex items-center justify-between">
      <span className="text-sm font-semibold text-ohara-muted">{label}</span>
      <span className={`grid h-10 w-10 place-items-center rounded-pill [&>svg]:h-5 [&>svg]:w-5 ${tint}`}>{icon}</span>
    </div>
    <span className="text-3xl font-extrabold tracking-tight">{value}</span>
    <span className="text-sm text-ohara-muted">{note}</span>
  </div>
);

/** Weekly activity bars vs the patient's own baseline (dashed line). No scores, no comparison with others. */
export const ActivityChart = () => {
  const { weekActivity, activityBaseline } = useProgress();
  if (!weekActivity.length) return <p className="text-sm text-ohara-muted">No activity recorded yet this week.</p>;
  const max = Math.max(...weekActivity.map((d) => d.minutes), activityBaseline) * 1.15;
  const basePct = (activityBaseline / max) * 100;
  return (
    <figure>
      <div className="relative flex h-56 items-end gap-3 sm:gap-5">
        <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-ohara-ind/50" style={{ bottom: `${basePct}%` }}>
          <span className="chip absolute -top-3.5 right-0 bg-ohara-ind-soft text-ohara-ind-ink">Usual · {activityBaseline} min</span>
        </div>
        {weekActivity.map((d, i) => {
          const below = d.minutes < activityBaseline * 0.7;
          const last = i === weekActivity.length - 1;
          return (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col items-center justify-end gap-2">
              <span className="text-xs font-semibold text-ohara-muted opacity-0 transition-opacity group-hover:opacity-100">{d.minutes}m</span>
              <div
                className={`w-full max-w-[44px] rounded-t-[10px] rounded-b-[4px] transition-colors ${
                  last ? 'bg-ohara-lime' : below ? 'bg-ohara-amb/70' : 'bg-ohara-ind'
                }`}
                style={{ height: `${(d.minutes / max) * 100}%` }}
                title={`${d.day}: ${d.minutes} min`}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-3 sm:gap-5">
        {weekActivity.map((d) => (
          <span key={d.day} className="flex-1 text-center text-xs font-semibold text-ohara-muted">
            {d.day}
          </span>
        ))}
      </div>
      <figcaption className="mt-4 flex flex-wrap gap-4 text-xs text-ohara-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-pill bg-ohara-ind" /> Minutes active</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-pill bg-ohara-amb/70" /> Well below the usual</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-pill bg-ohara-lime" /> Today</span>
      </figcaption>
    </figure>
  );
};

const LEVEL: Record<AlertLevel, { dot: string; chip: string; label: string }> = {
  urgent: { dot: 'bg-ohara-cri', chip: 'bg-ohara-cri-soft text-ohara-cri-ink', label: 'Urgent' },
  warn: { dot: 'bg-ohara-amb', chip: 'bg-ohara-amb-soft text-ohara-amb-ink', label: 'Check' },
  info: { dot: 'bg-ohara-ind', chip: 'bg-ohara-ind-soft text-ohara-ind-ink', label: 'Update' },
};

/** A short confirmation toast; clears itself. */
export const Notice = ({ text, onDone }: { text: string | null; onDone: () => void }) => {
  useEffect(() => {
    if (!text) return;
    const t = window.setTimeout(onDone, 4000);
    return () => window.clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!text) return null;
  return (
    <div role="status" className="fixed bottom-6 right-6 z-50 flex max-w-sm animate-rise items-center gap-2 rounded-xl bg-ohara-night px-5 py-3 text-sm font-semibold text-white shadow-lift">
      <span className="h-2.5 w-2.5 shrink-0 rounded-pill bg-ohara-lime" /> {text}
    </div>
  );
};

const AlertRow = ({ a }: { a: Alert }) => {
  const L = LEVEL[a.level] ?? LEVEL.info;
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const done = a.status !== 'open';
  const resolve = async () => {
    setError(null);
    try {
      await resolveAlert(a.id, note.trim() || undefined);
      setResolving(false);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <li className={`flex gap-3 rounded-lg border p-4 transition-opacity ${done ? 'border-ohara-line' : 'border-ohara-line bg-ohara-surface'} ${a.status === 'resolved' ? 'opacity-60' : ''} ${a.level === 'urgent' && !done ? 'border-ohara-cri-line bg-ohara-cri-soft' : ''}`}>
      <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-pill ${L.dot}`} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold">{a.title}</p>
          <span className={`chip !py-0.5 ${L.chip}`}>{L.label}</span>
        </div>
        {a.detail && <p className="mt-0.5 text-sm text-ohara-muted">{a.detail}</p>}
        {a.location && (
          <a className="mt-1 inline-flex text-sm font-semibold text-ohara-ind-ink" href={`https://www.google.com/maps?q=${a.location.lat},${a.location.lng}`} target="_blank" rel="noreferrer">
            Open location on a map
          </a>
        )}
        {a.resolutionNote && <p className="mt-1 text-sm italic text-ohara-muted">“{a.resolutionNote}”</p>}
        {resolving && (
          <div className="mt-3 flex flex-wrap gap-2">
            <input className="input !min-h-[38px] !rounded-lg flex-1 text-sm" placeholder="What happened? (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            <button type="button" className="btn-primary !min-h-[38px] !px-3.5 !text-sm" onClick={resolve}>
              Resolve
            </button>
            <button type="button" className="btn-ghost !min-h-[38px] !px-3 !text-sm" onClick={() => setResolving(false)}>
              Cancel
            </button>
          </div>
        )}
        {error && <p className="mt-1 text-sm text-ohara-cri-ink">{error}</p>}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-ohara-muted">{a.time}</span>
          {a.status === 'resolved' ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-ohara-tea-ink">
              <Icon.Check className="h-4 w-4" /> Resolved
            </span>
          ) : (
            !resolving && (
              <div className="flex gap-2">
                {a.status === 'open' ? (
                  <button type="button" onClick={() => acknowledge(a.id)} className="btn-secondary !min-h-[34px] !px-3.5 !text-sm">
                    Acknowledge
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-ohara-tea-ink">
                    <Icon.Check className="h-4 w-4" /> Seen
                  </span>
                )}
                <button type="button" onClick={() => setResolving(true)} className="btn-ghost !min-h-[34px] !px-3 !text-sm">
                  Resolve
                </button>
              </div>
            )
          )}
        </div>
      </div>
    </li>
  );
};

/** Alerts as the server filters them, with Acknowledge and Resolve (with a note). */
export const AlertList = ({ limit, filter = 'all' }: { limit?: number; filter?: AlertStatus | 'all' }) => {
  const { alerts, loading } = useAlerts(filter);
  const list = alerts.slice(0, limit);

  if (loading) return <p className="py-6 text-center text-sm text-ohara-muted">Loading…</p>;
  if (!list.length)
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-pill bg-ohara-tea-soft text-ohara-tea-ink">
          <Icon.Leaf className="h-6 w-6" />
        </span>
        <p className="font-semibold">All caught up</p>
        <p className="text-sm text-ohara-muted">Nothing here.</p>
      </div>
    );

  return (
    <ul className="flex flex-col gap-3">
      {list.map((a) => (
        <AlertRow key={a.id} a={a} />
      ))}
    </ul>
  );
};

export const TeamList = ({ compact }: { compact?: boolean }) => {
  const careTeam = useTeam();
  return (
  <ul className={compact ? 'flex flex-col gap-1' : 'grid grid-cols-1 gap-4 md:grid-cols-2'}>
    {careTeam.map((m) => (
      <li key={m.id} className={`flex items-center gap-3 ${compact ? 'rounded-lg px-1 py-2' : 'card p-5'}`}>
        <Avatar name={m.name} hue={m.hue} size={compact ? 'md' : 'lg'} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{m.name}</p>
          <p className="truncate text-sm text-ohara-muted">{m.role}</p>
        </div>
        <span className={`chip shrink-0 ${m.access === 'Owner' ? 'bg-ohara-night text-white' : 'bg-ohara-sunken text-ohara-muted'}`}>{m.access}</span>
      </li>
    ))}
  </ul>
  );
};
