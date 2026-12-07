import { useState, type ReactNode } from 'react';
import { DetailedAnalysisButton } from '../analysis/AnalysisDashboard';
import { Link } from 'react-router-dom';
import { HUE, Icon, Page, PageHeader, Section } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useAnalysis, type Analysis, type GameAnalysis, type GameStatus, type Recommendation, type TimelineItem } from '../../lib/live';
import type { Hue } from '../../lib/models';
import { usePatientName } from './CaregiverTools';

/* Colours follow the app's rule: no red for the elder's performance, amber means "give this some attention". */
const STATUS: Record<GameStatus, { label: string; chip: string; bar: string }> = {
  strong: { label: 'Strength', chip: 'bg-ohara-tea-soft text-ohara-tea-ink', bar: 'bg-ohara-tea' },
  steady: { label: 'About usual', chip: 'bg-ohara-ind-soft text-ohara-ind-ink', bar: 'bg-ohara-ind' },
  needs_focus: { label: 'Needs focus', chip: 'bg-ohara-amb-soft text-ohara-amb-ink', bar: 'bg-ohara-amb' },
  establishing: { label: 'Learning the usual', chip: 'bg-ohara-sunken text-ohara-muted', bar: 'bg-ohara-line-strong' },
  not_played: { label: 'Not played', chip: 'bg-ohara-sunken text-ohara-muted', bar: 'bg-ohara-line-strong' },
};

const GAME_HUE: Record<string, Hue> = { 'memory-match': 'violet', 'who-is-this': 'rose', 'my-day': 'amber', 'sounds-of-home': 'teal' };
const PRIORITY: Record<Recommendation['priority'], { label: string; chip: string }> = {
  high: { label: 'Do first', chip: 'bg-ohara-amb-soft text-ohara-amb-ink' },
  medium: { label: 'This week', chip: 'bg-ohara-ind-soft text-ohara-ind-ink' },
  low: { label: 'Good to know', chip: 'bg-ohara-sunken text-ohara-muted' },
};
const TREND: Record<Analysis['overall']['trend'], string> = {
  up: 'Better than usual',
  steady: 'About usual',
  down: 'Below usual',
  establishing: 'Still learning the usual',
  'no data': 'No games yet',
};
const PERIOD: Record<string, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };

const pct = (x: number | null | undefined) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
const hoursAgo = (mins: number | null) =>
  mins === null ? 'never' : mins < 60 ? `${mins} min ago` : mins < 48 * 60 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`;

const Chip = ({ className, children }: { className: string; children: ReactNode }) => <span className={`chip whitespace-nowrap ${className}`}>{children}</span>;

/** Caregiver "Care insights": what is strong, what needs focus, game by game, day by day, and what to do. */
export const CaregiverInsights = () => {
  const [range, setRange] = useState<7 | 14 | 30>(7);
  const { analysis, loading, error } = useAnalysis(range);
  const who = usePatientName();

  return (
    <Page wide>
      <PageHeader
        eyebrow="Care insights"
        title={`How ${who} is doing`}
        lead={`Every game is compared only with ${who}'s own usual. These are signals to talk about, not a diagnosis.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <DetailedAnalysisButton to="/caregiver/analysis" />
          <div role="radiogroup" aria-label="Period" className="flex gap-1 rounded-pill bg-ohara-sunken p-1">
            {([7, 14, 30] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={range === r}
                onClick={() => setRange(r)}
                className={`rounded-pill px-4 py-2 text-sm font-semibold ${range === r ? 'bg-ohara-surface text-ohara-ink shadow-sm' : 'text-ohara-muted'}`}
              >
                {r} days
              </button>
            ))}
          </div>
          </div>
        }
      />

      {loading && <p className="text-ohara-muted">Analysing the last {range} days…</p>}
      {error && <p className="text-ohara-cri-ink">{errorMessage(error, 'Could not load the analysis')}</p>}
      {analysis && !analysis.available && (
        <Section title="Analysis is not available right now">
          <p className="text-ohara-muted">{analysis.reason}</p>
          <p className="mt-2 text-sm">
            Last activity: <strong>{analysis.lastActivity ? `${analysis.lastActivity.time}, ${analysis.lastActivity.date}` : 'none yet'}</strong>
          </p>
        </Section>
      )}
      {analysis?.available && <Report a={analysis} who={who} />}
    </Page>
  );
};

const Report = ({ a, who }: { a: Analysis; who: string }) => (
  <>
    <Summary a={a} who={who} />

    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Section title="Strengths" delay={40}>
        <ul className="flex flex-col gap-2.5">
          {a.strengths.map((s) => (
            <li key={s} className="flex gap-2.5 text-sm">
              <Icon.Leaf className="mt-0.5 h-4 w-4 shrink-0 text-ohara-tea-ink" /> {s}
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Needs attention" delay={80}>
        <ul className="flex flex-col gap-2.5">
          {a.weakPoints.map((s) => (
            <li key={s} className="flex gap-2.5 text-sm">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-pill bg-ohara-amb" /> {s}
            </li>
          ))}
        </ul>
      </Section>
    </div>

    <Section title="What to do" delay={100}>
      <ol className="flex flex-col divide-y divide-ohara-line">
        {a.recommendations.map((r, i) => (
          <li key={i} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-4">
            <Chip className={PRIORITY[r.priority].chip}>{PRIORITY[r.priority].label}</Chip>
            <div className="text-sm">
              <p>{r.text}</p>
              {r.everyday && <p className="mt-1 text-ohara-muted">In daily life: {r.everyday}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Section>

    <Section title="Game by game" action={<span className="text-xs text-ohara-muted">Compared with {who}'s own earlier games</span>} delay={120}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {a.games.map((g) => (
          <GameCard key={g.gameId} g={g} />
        ))}
      </div>
    </Section>

    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.3fr_1fr]">
      <Section title="Abilities" delay={140}>
        <ul className="flex flex-col gap-4">
          {a.abilities.map((ab) => (
            <li key={ab.ability}>
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-semibold">{ab.label}</p>
                <Chip className={STATUS[ab.status].chip}>{STATUS[ab.status].label}</Chip>
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <div className="relative h-2.5 flex-1 overflow-hidden rounded-pill bg-ohara-sunken">
                  <div className={`absolute inset-y-0 left-0 rounded-pill ${STATUS[ab.status].bar}`} style={{ width: `${ab.score ?? 0}%` }} />
                  {ab.usualScore !== null && <div className="absolute inset-y-0 w-0.5 bg-ohara-ink/60" style={{ left: `${ab.usualScore}%` }} title={`Usual ${ab.usualScore}`} />}
                </div>
                <span className="w-16 text-right text-sm text-ohara-muted">{ab.score ?? '—'}{ab.usualScore !== null ? ` / ${ab.usualScore}` : ''}</span>
              </div>
              <p className="mt-1 text-xs text-ohara-muted">{ab.everyday}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-ohara-muted">Bar = this period, line = usual level. The daily routine score is the share of reminders done.</p>
      </Section>

      <Section title={`A gentle plan for tomorrow (${a.plan.bestTime})`} delay={160}>
        <ol className="flex flex-col gap-3">
          {a.plan.steps.map((s, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-pill text-sm font-bold ${HUE[GAME_HUE[s.gameId] ?? 'violet'].soft}`}>{i + 1}</span>
              <div className="text-sm">
                <p className="font-semibold">
                  {s.title} <span className="font-normal text-ohara-muted">· {s.minutes} min · level {s.level}</span>
                </p>
                <p className="text-ohara-muted">{s.why}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm">About {a.plan.totalMinutes} minutes in all. Short and kind beats long and tiring.</p>
      </Section>
    </div>

    <Section title="Today, hour by hour" delay={180}>
      <Timeline items={a.today} />
    </Section>

    <Section title={`Day by day, last ${a.rangeDays} days`} delay={200}>
      <DayChart a={a} />
      <DayTable a={a} />
    </Section>

    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Section title="Daily routine (reminders)" delay={220}>
        <ul className="flex flex-col divide-y divide-ohara-line text-sm">
          {a.reminders.byKind.map((k) => (
            <li key={k.kind} className="flex items-center justify-between gap-3 py-2.5">
              <span className="font-semibold">{k.label}</span>
              <span className="text-right text-ohara-muted">
                <span className={k.adherence !== null && k.adherence < 0.8 ? 'font-semibold text-ohara-amb-ink' : ''}>
                  {k.done}/{k.due} done
                </span>
                {k.typicalDelayMinutes !== null && ` · usually ${k.typicalDelayMinutes} min after the ring`}
              </span>
            </li>
          ))}
        </ul>
        {a.reminders.mostMissed.length > 0 && (
          <p className="mt-3 text-sm">
            Missed most: {a.reminders.mostMissed.map((m) => `${m.title} (${m.missed}×)`).join(', ')}.
          </p>
        )}
      </Section>
      <Section title="Time of day" delay={240}>
        <ul className="grid grid-cols-3 gap-3">
          {a.engagement.byPeriod.map((p) => (
            <li key={p.period} className={`rounded-lg p-3 ${a.engagement.bestPeriod === p.period ? 'bg-ohara-tea-soft' : 'bg-ohara-sunken'}`}>
              <p className="text-xs text-ohara-muted">{PERIOD[p.period] ?? p.period}</p>
              <p className="mt-1 text-lg font-extrabold">{p.minutes} min</p>
              <p className="text-xs text-ohara-muted">
                {p.sessions ? `${p.sessions} game${p.sessions === 1 ? '' : 's'} · ${pct(p.accuracy)} right` : 'no games'}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm">
          {a.engagement.bestPeriod
            ? `${who} does best in the ${a.engagement.bestPeriod}.`
            : 'No clear best time of day yet.'}{' '}
          Active on {a.engagement.activeDays} of {a.engagement.days} days.
        </p>
      </Section>
    </div>

    <footer className="flex flex-col gap-2 text-xs text-ohara-muted">
      <p>{a.method}</p>
      <p>{a.disclaimer}</p>
      <p>
        <Link to="/caregiver/report">Open the weekly report</Link> to print or download it with this analysis.
      </p>
    </footer>
  </>
);

const Summary = ({ a, who }: { a: Analysis; who: string }) => {
  const inact = a.inactivity;
  const tone = inact.status === 'inactive' ? 'bg-ohara-amb-soft text-ohara-amb-ink' : inact.status === 'active' ? 'bg-ohara-tea-soft text-ohara-tea-ink' : 'bg-ohara-sunken text-ohara-ink';
  const eng = a.engagement;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
      <Section className="flex flex-col justify-between gap-4">
        <div>
          <p className="eyebrow">Summary · {dayLabel(a.from)} – {dayLabel(a.to)}</p>
          <p className="mt-2 text-xl font-semibold leading-snug">{a.overall.headline}</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Overall', a.overall.score === null ? '—' : `${a.overall.score}${a.overall.usualScore !== null ? ` / ${a.overall.usualScore}` : ''}`, TREND[a.overall.trend]],
            ['Play per day', `${eng.avgMinutesPerDay} min`, eng.usualMinutesPerDay ? `usual ${eng.usualMinutesPerDay} min` : 'usual not known yet'],
            ['Days played', `${eng.gameDays} of ${eng.days}`, eng.daysWithoutGamesInARow ? `${eng.daysWithoutGamesInARow} days without games` : 'no long gaps'],
            ['Reminders', pct(a.reminders.adherence), `${a.reminders.missed} missed`],
          ].map(([k, v, n]) => (
            <div key={k} className="rounded-lg bg-ohara-sunken p-3">
              <dt className="text-xs text-ohara-muted">{k}</dt>
              <dd className="mt-1 text-xl font-extrabold">{v}</dd>
              <dd className="text-xs text-ohara-muted">{n}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <section className={`card flex animate-rise flex-col gap-2 p-5 sm:p-6 ${tone}`} aria-live="polite">
        <p className="text-xs font-semibold uppercase tracking-wider opacity-80">Activity right now</p>
        <p className="text-2xl font-extrabold">{inact.label}</p>
        <p className="text-sm">
          Last did something {hoursAgo(inact.minutesSinceLastActivity)}
          {a.lastActivity ? ` (${a.lastActivity.time})` : ''}.
        </p>
        <p className="text-sm opacity-80">
          {inact.status === 'inactive'
            ? `Please call or check in with ${who}.`
            : `You get an alert if ${who} does nothing for ${Math.round(inact.alertAfterMinutes / 60)} waking hours.`}
        </p>
      </section>
    </div>
  );
};

const Metric = ({ label, value, usual }: { label: string; value: string; usual?: string | null }) => (
  <div>
    <p className="text-xs text-ohara-muted">{label}</p>
    <p className="font-bold">{value}</p>
    {usual && <p className="text-xs text-ohara-muted">usual {usual}</p>}
  </div>
);

const GameCard = ({ g }: { g: GameAnalysis }) => {
  const hue = GAME_HUE[g.gameId] ?? 'violet';
  return (
    <article className="flex flex-col gap-3 rounded-xl border border-ohara-line p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-pill ${HUE[hue].soft}`}>
            <Icon.Brain className="h-5 w-5" />
          </span>
          <div>
            <p className="font-bold">{g.title}</p>
            <p className="text-xs text-ohara-muted">Trains {g.trains.toLowerCase()}</p>
          </div>
        </div>
        <Chip className={STATUS[g.status].chip}>{STATUS[g.status].label}</Chip>
      </header>
      {g.status !== 'not_played' && (
        <div className="grid grid-cols-4 gap-2 text-sm">
          <Metric label="Right first try" value={pct(g.accuracy)} usual={g.usualAccuracy !== null ? pct(g.usualAccuracy) : null} />
          <Metric label="Per answer" value={g.secPerAnswer === null ? '—' : `${g.secPerAnswer}s`} usual={g.usualSecPerAnswer !== null ? `${g.usualSecPerAnswer}s` : null} />
          <Metric label="Hints/game" value={g.hintsPerSession === null ? '—' : String(g.hintsPerSession)} />
          <Metric label="Played" value={`${g.sessions}× · ${g.minutes}m`} usual={g.level ? `level ${g.level}` : null} />
        </div>
      )}
      <ul className="flex flex-col gap-1 text-sm text-ohara-muted">
        {g.findings.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </article>
  );
};

const TL_DOT: Record<TimelineItem['status'], string> = {
  done: 'bg-ohara-tea',
  missed: 'bg-ohara-amb',
  waiting: 'bg-ohara-amb',
  upcoming: 'bg-ohara-line-strong',
};

const Timeline = ({ items }: { items: TimelineItem[] }) => {
  if (!items.length) return <p className="text-sm text-ohara-muted">Nothing yet today.</p>;
  return (
    <ol className="relative flex flex-col gap-3 border-l-2 border-ohara-line pl-5">
      {items.map((t, i) => (
        <li key={i} className="relative">
          <span className={`absolute -left-[27px] top-1.5 h-3 w-3 rounded-pill ring-4 ring-ohara-surface ${TL_DOT[t.status]}`} />
          <p className="text-sm">
            <span className="inline-block w-20 font-semibold tabular-nums">{t.time}</span>
            <span className="font-semibold">{t.title}</span>
            {t.type === 'reminder' && (t.status === 'missed' || t.status === 'waiting') && (
              <Chip className="ml-2 bg-ohara-amb-soft text-ohara-amb-ink">{t.status === 'missed' ? 'Missed' : 'Waiting'}</Chip>
            )}
          </p>
          <p className="pl-20 text-xs text-ohara-muted">{t.detail}</p>
        </li>
      ))}
    </ol>
  );
};

const DayChart = ({ a }: { a: Analysis }) => {
  const max = Math.max(10, a.engagement.usualMinutesPerDay ?? 0, ...a.days.map((d) => d.minutes));
  const usual = a.engagement.usualMinutesPerDay;
  return (
    <div>
      <div className="relative flex h-44 items-end gap-1.5 border-b border-ohara-line">
        {usual !== null && (
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ohara-ink/40" style={{ bottom: `${(usual / max) * 100}%` }}>
            <span className="absolute -top-5 right-0 text-xs text-ohara-muted">usual {usual} min</span>
          </div>
        )}
        {a.days.map((d) => (
          <div key={d.date} className="flex h-full flex-1 flex-col justify-end" title={`${d.date}: ${d.minutes} min`}>
            {Object.entries(d.minutesByGame).map(([gid, m]) => (
              <div key={gid} className={`${HUE[GAME_HUE[gid] ?? 'violet'].solid} first:rounded-t-md`} style={{ height: `${(m / max) * 100}%` }} />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5">
        {a.days.map((d) => (
          <span key={d.date} className="flex-1 truncate text-center text-[11px] text-ohara-muted">
            {a.days.length > 14 ? d.date.slice(8) : dayLabel(d.date)}
          </span>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-4 text-xs text-ohara-muted">
        {a.games.map((g) => (
          <li key={g.gameId} className="flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${HUE[GAME_HUE[g.gameId] ?? 'violet'].solid}`} /> {g.title}
          </li>
        ))}
      </ul>
    </div>
  );
};

const DayTable = ({ a }: { a: Analysis }) => {
  const title = (id: string) => a.games.find((g) => g.gameId === id)?.title ?? id;
  return (
    <div className="mt-5 overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wider text-ohara-muted">
          <tr className="border-b border-ohara-line">
            <th className="py-2 pr-3 font-semibold">Day</th>
            <th className="py-2 pr-3 font-semibold">Games played</th>
            <th className="py-2 pr-3 font-semibold">Total</th>
            <th className="py-2 pr-3 font-semibold">Reminders</th>
            <th className="py-2 font-semibold">Active</th>
          </tr>
        </thead>
        <tbody>
          {[...a.days].reverse().map((d) => (
            <tr key={d.date} className="border-b border-ohara-line last:border-0">
              <td className="py-2 pr-3 font-semibold">{dayLabel(d.date)}</td>
              <td className="py-2 pr-3 text-ohara-muted">
                {Object.keys(d.minutesByGame).length
                  ? Object.entries(d.minutesByGame)
                      .map(([gid, m]) => `${title(gid)} ${m} min`)
                      .join(' · ')
                  : 'No games'}
              </td>
              <td className="py-2 pr-3">{d.minutes} min</td>
              <td className="py-2 pr-3">
                {d.remindersDone}/{d.remindersDue}
                {d.remindersMissed > 0 && <span className="ml-1 text-ohara-amb-ink">· {d.remindersMissed} missed</span>}
              </td>
              <td className="py-2 text-ohara-muted">{d.firstActive ? `${d.firstActive} – ${d.lastActive}` : 'No activity'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
