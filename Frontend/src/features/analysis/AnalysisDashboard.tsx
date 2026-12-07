import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Icon, Page, PageHeader, Section } from '../../components/ui';
import { api, errorMessage, isApiError } from '../../lib/api';
import { usePid } from '../../lib/data';
import type { Analysis, AnalysisUnavailable, GameStatus } from '../../lib/live';

// ---------------------------------------------------------------- data

type Point = { date: string; sessions: number; accuracy: number | null; secPerAnswer: number | null; score: number | null };
type PeriodStats = { sessions: number; minutes: number; score: number | null; accuracy: number | null; secPerAnswer: number | null; activeDays: number };
export type AnalysisDashboardData = Analysis & {
  profile: { displayName: string; fullName: string | null; age: number | null; place: string | null; language: string };
  risk: { level: 'stable' | 'watch' | 'attention'; label: string; summary: string; reasons: string[] };
  kpis: { score: number | null; usualScore: number | null; adherence: number | null; activeDays: number; rangeDays: number; minutes: number; sessions: number; gamesPlayed: number; gamesNeedingFocus: number };
  series: { gameId: string; title: string; ability: string | null; points: Point[] }[];
  abilityTrend: { ability: string; label: string; points: { date: string; score: number | null }[] }[];
  adherenceTrend: { date: string; due: number; done: number; missed: number; adherence: number | null }[];
  comparison: { days: number; current: PeriodStats; previous: PeriodStats; previousFrom: string; previousTo: string; change: Record<keyof PeriodStats, number | null> };
};
type Range = 7 | 14 | 30;

const useDashboard = (patientId: string | null, range: Range) =>
  useQuery({
    enabled: !!patientId,
    queryKey: ['analysis-dashboard', patientId, range],
    queryFn: () => api.get<AnalysisDashboardData | AnalysisUnavailable>(`/patients/${encodeURIComponent(patientId!)}/analysis/dashboard?range=${range}`),
    refetchInterval: 120_000,
  });

/** Link to the dashboard from any screen that shows analysis, for the right role. */
export const analysisPath = (base: 'caregiver' | 'healthworker' | 'admin', patientId?: string | null) =>
  base === 'caregiver' ? '/caregiver/analysis' : `/${base}/analysis/${patientId ?? ''}`;

export const DetailedAnalysisButton = ({ to, className = '' }: { to: string; className?: string }) => (
  <Link to={to} className={`btn-secondary !min-h-[36px] whitespace-nowrap !px-3 !text-sm no-underline ${className}`}>
    <Icon.Chart className="h-4 w-4" /> See detailed analysis
  </Link>
);

// ---------------------------------------------------------------- styles

const RISK = {
  stable: { box: 'border-ohara-tea/40 bg-ohara-tea-soft', ink: 'text-ohara-tea-ink', dot: 'bg-ohara-tea' },
  watch: { box: 'border-ohara-amb/40 bg-ohara-amb-soft', ink: 'text-ohara-amb-ink', dot: 'bg-ohara-amb' },
  attention: { box: 'border-ohara-cri-line bg-ohara-cri-soft', ink: 'text-ohara-cri-ink', dot: 'bg-ohara-cri' },
} as const;
const STATUS: Record<GameStatus, { label: string; chip: string }> = {
  strong: { label: 'Strength', chip: 'bg-ohara-tea-soft text-ohara-tea-ink' },
  steady: { label: 'About usual', chip: 'bg-ohara-ind-soft text-ohara-ind-ink' },
  needs_focus: { label: 'Needs focus', chip: 'bg-ohara-amb-soft text-ohara-amb-ink' },
  establishing: { label: 'Learning the usual', chip: 'bg-ohara-sunken text-ohara-muted' },
  not_played: { label: 'Not played', chip: 'bg-ohara-sunken text-ohara-muted' },
};
// Chart colours (text-* so the SVG uses currentColor).
const LINE_COLORS = ['text-ohara-ind', 'text-ohara-rose', 'text-ohara-amb', 'text-ohara-tea', 'text-ohara-sky', 'text-ohara-lime-ink'];
const PRIORITY = { high: 'bg-ohara-cri-soft text-ohara-cri-ink', medium: 'bg-ohara-amb-soft text-ohara-amb-ink', low: 'bg-ohara-sunken text-ohara-muted' } as const;

const pct = (x: number | null | undefined) => (x === null || x === undefined ? '–' : `${Math.round(x * 100)}%`);
const num = (x: number | null | undefined, suffix = '') => (x === null || x === undefined ? '–' : `${x}${suffix}`);
const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

// ---------------------------------------------------------------- charts

type Line = { label: string; color: string; values: (number | null)[] };

/** Line chart for 7–30 daily points; gaps where a day has no value. */
const LineChart = ({ lines, dates, max = 100, height = 160, unit = '' }: { lines: Line[]; dates: string[]; max?: number; height?: number; unit?: string }) => {
  const W = 600;
  const H = height;
  const n = Math.max(dates.length - 1, 1);
  const x = (i: number) => (i / n) * W;
  const y = (v: number) => H - 8 - (Math.min(v, max) / max) * (H - 16);
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} preserveAspectRatio="none" role="img" aria-label={lines.map((l) => l.label).join(', ')}>
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1={0} x2={W} y1={y(max * f)} y2={y(max * f)} className="text-ohara-line" stroke="currentColor" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
          ))}
          {lines.map((l) => {
            // Split into runs of consecutive values so missing days show as gaps.
            const runs: [number, number][][] = [];
            let run: [number, number][] = [];
            l.values.forEach((v, i) => {
              if (v === null) {
                if (run.length) runs.push(run);
                run = [];
              } else run.push([x(i), y(v)]);
            });
            if (run.length) runs.push(run);
            return (
              <g key={l.label} className={l.color}>
                {runs.map((r, k) =>
                  r.length > 1 ? (
                    <polyline key={k} points={r.map((p) => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                  ) : null,
                )}
              </g>
            );
          })}
        </svg>
        {/* Dots as HTML so they stay round when the chart stretches */}
        {lines.map((l) =>
          l.values.map((v, i) =>
            v === null ? null : (
              <span
                key={`${l.label}-${i}`}
                title={`${l.label}, ${shortDate(dates[i]!)}: ${Math.round(v)}${unit}`}
                className={`absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-pill bg-current ${l.color}`}
                style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(v) / H) * 100}%` }}
              />
            ),
          ),
        )}
      </div>
      <div className="flex justify-between text-xs text-ohara-muted">
        <span>{dates[0] ? shortDate(dates[0]) : ''}</span>
        {dates.length > 2 && <span>{shortDate(dates[Math.floor(dates.length / 2)]!)}</span>}
        <span>{dates.length ? shortDate(dates[dates.length - 1]!) : ''}</span>
      </div>
      {lines.length > 1 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {lines.map((l) => (
            <span key={l.label} className="flex items-center gap-1.5">
              <span className={`h-2 w-4 rounded-pill bg-current ${l.color}`} />
              <span className="text-ohara-ink">{l.label}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/** Done (green) and missed (amber) reminders per day. */
const AdherenceBars = ({ days }: { days: AnalysisDashboardData['adherenceTrend'] }) => {
  const max = Math.max(1, ...days.map((d) => d.due));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-36 items-end gap-1">
        {days.map((d) => (
          <div key={d.date} className="flex h-full flex-1 flex-col justify-end" title={`${shortDate(d.date)}: ${d.done} done, ${d.missed} missed of ${d.due}`}>
            <div className="flex flex-col-reverse overflow-hidden rounded-t-md bg-ohara-sunken" style={{ height: `${(d.due / max) * 100}%` }}>
              <div className="bg-ohara-tea" style={{ height: d.due ? `${(d.done / d.due) * 100}%` : 0 }} />
              <div className="bg-ohara-amb" style={{ height: d.due ? `${(d.missed / d.due) * 100}%` : 0 }} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-xs text-ohara-muted">
        <span>{days[0] ? shortDate(days[0].date) : ''}</span>
        <span>{days.length ? shortDate(days[days.length - 1]!.date) : ''}</span>
      </div>
      <div className="flex flex-wrap gap-4 text-xs">
        <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-pill bg-ohara-tea" /> Done</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-pill bg-ohara-amb" /> Missed</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-pill bg-ohara-sunken" /> Pending</span>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- pieces

const Kpi = ({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) => (
  <div className="card flex min-w-0 flex-col gap-1 p-4">
    <span className="text-xs font-semibold uppercase tracking-wide text-ohara-muted">{label}</span>
    <span className="text-2xl font-extrabold tracking-tight">{value}</span>
    {sub && <span className="text-xs text-ohara-muted">{sub}</span>}
  </div>
);

const Delta = ({ value, unit = '', invert = false, scale = 1 }: { value: number | null; unit?: string; invert?: boolean; scale?: number }) => {
  if (value === null) return <span className="text-ohara-muted">–</span>;
  const v = Math.round(value * scale * 10) / 10;
  if (v === 0) return <span className="text-ohara-muted">no change</span>;
  const good = invert ? v < 0 : v > 0;
  return <span className={good ? 'text-ohara-tea-ink' : 'text-ohara-amb-ink'}>{`${v > 0 ? '+' : ''}${v}${unit}`}</span>;
};

const RangeSwitch = ({ range, onChange }: { range: Range; onChange: (r: Range) => void }) => (
  <div role="radiogroup" aria-label="Period" className="flex rounded-pill bg-ohara-sunken p-1">
    {([7, 14, 30] as const).map((r) => (
      <button
        key={r}
        type="button"
        role="radio"
        aria-checked={range === r}
        onClick={() => onChange(r)}
        className={`rounded-pill px-4 py-2 text-sm font-semibold ${range === r ? 'bg-ohara-surface text-ohara-ink shadow-sm' : 'text-ohara-muted'}`}
      >
        {r} days
      </button>
    ))}
  </div>
);

// ---------------------------------------------------------------- page

/**
 * Detailed analysis dashboard. Caregivers see their active patient (/caregiver/analysis);
 * health workers and admins open any patient they may see (/healthworker/analysis/:id, /admin/analysis/:id).
 */
export const AnalysisDashboard = ({ back }: { back?: { to: string; label: string } }) => {
  const params = useParams<{ patientId?: string }>();
  const active = usePid();
  const patientId = params.patientId ?? active;
  const [range, setRange] = useState<Range>(7);
  const q = useDashboard(patientId, range);
  const data = q.data;

  const header = (title: ReactNode, lead?: ReactNode) => (
    <PageHeader
      eyebrow={
        back ? (
          <Link to={back.to} className="inline-flex items-center gap-1 no-underline text-ohara-muted hover:text-ohara-ink">
            <Icon.Back className="h-4 w-4" /> {back.label}
          </Link>
        ) : (
          'Analysis'
        )
      }
      title={title}
      lead={lead}
      actions={<RangeSwitch range={range} onChange={setRange} />}
    />
  );

  if (!patientId) return <Page>{header('Detailed analysis', 'No patient is linked to this account yet.')}</Page>;
  if (q.isPending) return <Page wide>{header('Detailed analysis', `Analysing the last ${range} days…`)}</Page>;
  if (q.error || !data) {
    const consent = isApiError(q.error) && /consent/i.test(q.error.message);
    return (
      <Page wide>
        {header('Detailed analysis')}
        <Section title={consent ? 'Analytics consent is needed' : 'Analysis is not available'}>
          <p className="text-ohara-muted">{consent ? 'The patient’s guardian has not given consent for analytics yet. It can be given in Settings → Privacy.' : errorMessage(q.error, 'Please try again in a minute.')}</p>
        </Section>
      </Page>
    );
  }
  if (!data.available) {
    return (
      <Page wide>
        {header('Detailed analysis')}
        <Section title="The AI analysis service is not reachable">
          <p className="text-ohara-muted">{data.reason}</p>
        </Section>
      </Page>
    );
  }

  const a = data;
  const dates = a.days.map((d) => d.date);
  const risk = RISK[a.risk.level];
  const profile = [a.profile.age ? `${a.profile.age} years` : null, a.profile.place, a.profile.language].filter(Boolean).join(' · ');
  const playedSeries = a.series.filter((s) => s.points.some((p) => p.sessions > 0));
  const cmp = a.comparison;

  return (
    <Page wide>
      {header(`${a.profile.displayName}: detailed analysis`, `${profile ? `${profile} · ` : ''}${shortDate(a.from)} – ${shortDate(a.to)}`)}

      {/* Risk */}
      <section className={`animate-rise rounded-2xl border p-5 ${risk.box}`}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`h-3 w-3 rounded-pill ${risk.dot}`} />
          <h2 className={`text-xl font-extrabold ${risk.ink}`}>{a.risk.label}</h2>
          <span className="text-sm text-ohara-ink">{a.risk.summary}</span>
        </div>
        <p className="mt-2 text-ohara-ink">{a.overall.headline}</p>
        {a.risk.reasons.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 text-sm">
            {a.risk.reasons.map((r) => (
              <li key={r} className="flex gap-2">
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-pill ${risk.dot}`} /> {r}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Key figures */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Game score" value={num(a.kpis.score)} sub={a.kpis.usualScore !== null ? `usual ${a.kpis.usualScore}` : 'learning the usual'} />
        <Kpi label="Reminders done" value={pct(a.kpis.adherence)} sub={`${a.reminders.done} of ${a.reminders.due}`} />
        <Kpi label="Active days" value={`${a.kpis.activeDays}/${a.kpis.rangeDays}`} sub="days with any activity" />
        <Kpi label="Brain games" value={`${a.kpis.minutes} min`} sub={`${a.kpis.sessions} sessions`} />
        <Kpi label="Games played" value={a.kpis.gamesPlayed} sub={`${a.games.length} available`} />
        <Kpi label="Need focus" value={a.kpis.gamesNeedingFocus} sub="games below their usual" />
      </div>

      {/* Period comparison */}
      <Section title={`This ${cmp.days} days vs the ${cmp.days} days before`} action={<span className="text-xs text-ohara-muted">{shortDate(cmp.previousFrom)} – {shortDate(cmp.previousTo)}</span>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-left text-ohara-muted">
                <th className="py-2 font-semibold">Measure</th>
                <th className="py-2 font-semibold">Now</th>
                <th className="py-2 font-semibold">Before</th>
                <th className="py-2 font-semibold">Change</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Game score', num(cmp.current.score), num(cmp.previous.score), <Delta key="s" value={cmp.change.score} />],
                  ['First-try accuracy', pct(cmp.current.accuracy), pct(cmp.previous.accuracy), <Delta key="a" value={cmp.change.accuracy} scale={100} unit=" pts" />],
                  ['Seconds per answer', num(cmp.current.secPerAnswer, 's'), num(cmp.previous.secPerAnswer, 's'), <Delta key="t" value={cmp.change.secPerAnswer} unit="s" invert />],
                  ['Game sessions', cmp.current.sessions, cmp.previous.sessions, <Delta key="n" value={cmp.change.sessions} />],
                  ['Minutes played', cmp.current.minutes, cmp.previous.minutes, <Delta key="m" value={cmp.change.minutes} />],
                  ['Days with games', cmp.current.activeDays, cmp.previous.activeDays, <Delta key="d" value={cmp.change.activeDays} />],
                ] as const
              ).map(([label, now, before, change]) => (
                <tr key={label} className="border-t border-ohara-line">
                  <td className="py-2 font-semibold">{label}</td>
                  <td className="py-2">{now}</td>
                  <td className="py-2 text-ohara-muted">{before}</td>
                  <td className="py-2">{change}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* Games */}
      <div className="grid gap-4 lg:grid-cols-2">
        {a.games.map((g, i) => {
          const s = a.series.find((x) => x.gameId === g.gameId);
          return (
            <section key={g.gameId} className="card flex min-w-0 flex-col gap-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-lg font-bold">{g.title}</h3>
                  <p className="text-xs text-ohara-muted">{g.abilityLabel}</p>
                </div>
                <span className={`chip ${STATUS[g.status].chip}`}>{STATUS[g.status].label}</span>
              </div>
              {s && s.points.some((p) => p.accuracy !== null) ? (
                <LineChart lines={[{ label: 'First-try accuracy', color: LINE_COLORS[i % LINE_COLORS.length]!, values: s.points.map((p) => (p.accuracy === null ? null : p.accuracy * 100)) }]} dates={dates} unit="%" height={120} />
              ) : (
                <p className="py-6 text-center text-sm text-ohara-muted">Not played in this period.</p>
              )}
              <dl className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <dt className="text-xs text-ohara-muted">Accuracy</dt>
                  <dd className="font-semibold">{pct(g.accuracy)} <span className="font-normal text-ohara-muted">/ usual {pct(g.usualAccuracy)}</span></dd>
                </div>
                <div>
                  <dt className="text-xs text-ohara-muted">Sec / answer</dt>
                  <dd className="font-semibold">{num(g.secPerAnswer, 's')} <span className="font-normal text-ohara-muted">/ usual {num(g.usualSecPerAnswer, 's')}</span></dd>
                </div>
                <div>
                  <dt className="text-xs text-ohara-muted">Hints · level</dt>
                  <dd className="font-semibold">{num(g.hintsPerSession)} · L{num(g.level)}</dd>
                </div>
              </dl>
              {g.findings[0] && <p className="text-sm text-ohara-muted">{g.findings[0]}</p>}
            </section>
          );
        })}
      </div>

      {/* Abilities and routine */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Abilities, day by day">
          {a.abilityTrend.some((t) => t.points.some((p) => p.score !== null)) ? (
            <LineChart
              lines={a.abilityTrend
                .filter((t) => t.points.some((p) => p.score !== null))
                .map((t, i) => ({ label: t.label, color: LINE_COLORS[i % LINE_COLORS.length]!, values: t.points.map((p) => p.score) }))}
              dates={dates}
            />
          ) : (
            <p className="text-sm text-ohara-muted">No games in this period.</p>
          )}
          <ul className="mt-4 flex flex-col">
            {a.abilities.map((ab) => (
              <li key={ab.ability} className="flex items-center justify-between gap-3 border-t border-ohara-line py-2 text-sm first:border-t-0">
                <span className="min-w-0 truncate font-semibold">{ab.label}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-ohara-muted">{num(ab.score)}{ab.usualScore !== null ? ` / ${ab.usualScore}` : ''}</span>
                  <span className={`chip ${STATUS[ab.status].chip}`}>{STATUS[ab.status].label}</span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Daily routine (reminders)">
          <AdherenceBars days={a.adherenceTrend} />
          <ul className="mt-4 flex flex-col">
            {a.reminders.byKind.map((k) => (
              <li key={k.kind} className="flex items-center justify-between gap-3 border-t border-ohara-line py-2 text-sm first:border-t-0">
                <span className="font-semibold">{k.label}</span>
                <span className="text-ohara-muted">
                  {k.done}/{k.due} done{k.typicalDelayMinutes !== null ? ` · usually ${k.typicalDelayMinutes} min late` : ''}
                </span>
              </li>
            ))}
            {!a.reminders.byKind.length && <li className="text-sm text-ohara-muted">No reminders were due.</li>}
          </ul>
          {a.reminders.mostMissed.length > 0 && (
            <p className="mt-3 text-sm">
              <span className="text-ohara-muted">Most missed: </span>
              {a.reminders.mostMissed.map((m) => `${m.title} (${m.missed}×)`).join(', ')}
            </p>
          )}
        </Section>
      </div>

      {/* All games together */}
      {playedSeries.length > 1 && (
        <Section title="Game scores side by side" action={<span className="text-xs text-ohara-muted">0–100, higher is better</span>}>
          <LineChart lines={playedSeries.map((s, i) => ({ label: s.title, color: LINE_COLORS[i % LINE_COLORS.length]!, values: s.points.map((p) => p.score) }))} dates={dates} />
        </Section>
      )}

      {/* What to do */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="What to do">
          <ul className="flex flex-col gap-3">
            {a.recommendations.map((r) => (
              <li key={r.text} className="flex gap-3 text-sm">
                <span className={`chip h-fit shrink-0 ${PRIORITY[r.priority]}`}>{r.priority}</span>
                <span>
                  {r.text}
                  {r.everyday && <span className="block text-ohara-muted">{r.everyday}</span>}
                </span>
              </li>
            ))}
            {!a.recommendations.length && <li className="text-sm text-ohara-muted">Nothing to change right now.</li>}
          </ul>
        </Section>
        <Section title={`A gentle plan for tomorrow (${a.plan.bestTime})`}>
          <ol className="flex flex-col gap-3">
            {a.plan.steps.map((s, i) => (
              <li key={`${s.gameId}-${i}`} className="flex gap-3 text-sm">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-pill bg-ohara-ind-soft font-bold text-ohara-ind-ink">{i + 1}</span>
                <span>
                  <b>{s.title}</b> · {s.minutes} min · level {s.level}
                  <span className="block text-ohara-muted">{s.why}</span>
                </span>
              </li>
            ))}
          </ol>
        </Section>
      </div>

      <Section title="How this is worked out">
        <p className="text-sm text-ohara-muted">{a.method}</p>
        <p className="mt-2 text-sm font-semibold">{a.disclaimer}</p>
      </Section>
    </Page>
  );
};
