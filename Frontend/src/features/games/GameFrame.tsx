import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Page, TreeLines, TreeMark } from '../../components/ui';
import { Guide, TeaHills, portraitUri } from '../../components/illustrations';
import { sayPt, usePt, type PatientStrings } from '../../i18n/patient';
import { stopSpeaking } from '../../lib/voice';
import { recordSession } from '../../lib/data';
import type { Game } from '../../lib/models';
import type { SessionStats } from './engine';

/** Progress as leaves on a branch — how far along, never a score. */
const LeafProgress = ({ step, total }: { step: number; total: number }) => (
  <div className="flex items-center gap-1.5" aria-label={`Step ${Math.min(step + 1, total)} of ${total}`}>
    {Array.from({ length: total }).map((_, i) => (
      <Icon.Leaf key={i} className={`h-6 w-6 transition-colors duration-300 ${i < step ? 'text-ohara-tea' : 'text-ohara-line-strong'}`} />
    ))}
  </div>
);

/**
 * Shared game frame: title, the spoken instruction, leaf progress, and a way back.
 * `say` picks the instruction from the strings table, so it is shown and spoken in the patient's language.
 */
export const GameFrame = ({
  gameId,
  say,
  step,
  total,
  children,
}: {
  gameId: keyof PatientStrings['game'];
  say: (s: PatientStrings) => string;
  step: number;
  total: number;
  children: ReactNode;
}) => {
  const p = usePt();
  const instruction = say(p);
  useEffect(() => {
    // After the first round, wait for the spoken praise to finish before the next instruction.
    const t = window.setTimeout(() => sayPt(say), step > 0 ? 1500 : 350);
    return () => {
      window.clearTimeout(t);
      stopSpeaking();
    };
  }, [instruction]); // eslint-disable-line react-hooks/exhaustive-deps

  // The guide smiles for a moment after each right answer (each new step).
  const [happy, setHappy] = useState(false);
  const prevStep = useRef(step);
  useEffect(() => {
    if (step > prevStep.current) {
      setHappy(true);
      const t = window.setTimeout(() => setHappy(false), 1600);
      prevStep.current = step;
      return () => window.clearTimeout(t);
    }
    prevStep.current = step;
  }, [step]);

  return (
    <Page>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Link to="/patient/play" className="btn-secondary no-underline">
          <Icon.Back /> {p.games}
        </Link>
        <LeafProgress step={step} total={total} />
      </header>
      <section className="relative animate-rise overflow-hidden rounded-2xl border border-ohara-line shadow-card">
        <TeaHills className="absolute inset-0 h-full w-full" />
        <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
          <div className="min-w-0 flex-1">
            <p className="eyebrow mb-3 inline-block rounded-pill bg-white/80 px-3 py-1 !text-ohara-ink">{p.game[gameId].title}</p>
            <Guide mood={happy ? 'happy' : 'calm'}>
              <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{instruction}</h1>
            </Guide>
          </div>
          <button type="button" className="btn-secondary shrink-0 bg-white" onClick={() => sayPt(say, { force: true })} aria-label={p.again}>
            <Icon.Speaker className="h-7 w-7" /> {p.again}
          </button>
        </div>
      </section>
      {children}
    </Page>
  );
};

/** A gentle hint line — honey, never red. */
export const HintNote = ({ text }: { text: string | null }) =>
  text ? (
    <div role="status" className="flex animate-rise items-center gap-3 rounded-xl bg-ohara-lime-soft p-4 text-lg font-semibold text-ohara-lime-ink">
      <Icon.Leaf className="h-7 w-7 shrink-0" /> {text}
    </div>
  ) : null;

/** The game as the backend set it up for this patient (level + that level's settings) and when play started. */
export const GameRun = createContext<{ game: Game; startedAt: number } | null>(null);

/** The current level's setting, clamped to a sensible range. */
export const useSetting = (name: string, fallback: number, min = 1, max = 99) => {
  const v = useContext(GameRun)?.game.settings[name];
  return Math.min(max, Math.max(min, Math.round(typeof v === 'number' ? v : fallback)));
};

/** Every session ends here, on a win. Records the session (for the caregiver) exactly once. */
export const WinScreen = ({ gameId, stats, onAgain }: { gameId: string; stats: SessionStats; onAgain: () => void }) => {
  const run = useContext(GameRun);
  const p = usePt();
  const saved = useRef(false);
  useEffect(() => {
    if (!saved.current) {
      saved.current = true;
      // The backend stores it, picks the next level and checks for changes against the personal baseline.
      void recordSession({ gameId, level: run?.game.level ?? 1, durationMs: run ? Date.now() - run.startedAt : 0, ...stats });
    }
    const t = window.setTimeout(() => sayPt((s) => s.winSpeech), 300);
    return () => window.clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Page>
      <section className="relative flex animate-rise flex-col items-center gap-6 overflow-hidden rounded-2xl bg-ohara-ind px-6 py-14 text-center text-white">
        <TreeLines className="absolute inset-0 h-full w-full text-white/10" />
        <span className="relative">
          <span className="absolute inset-0 animate-pulse-ring rounded-pill bg-ohara-lime/40" aria-hidden="true" />
          <img src={portraitUri('OHARA guide Mira', 'amber')} alt="" className="relative h-32 w-32 animate-pop rounded-pill border-4 border-white shadow-lift" draggable={false} />
          <span className="absolute -bottom-2 -right-2 grid h-12 w-12 place-items-center rounded-pill bg-ohara-lime text-ohara-night shadow-lift">
            <TreeMark className="h-8 w-8" />
          </span>
        </span>
        <div className="relative">
          <h1 className="text-4xl font-extrabold tracking-tight">{p.youDidIt} 🌿</h1>
          <p className="mt-2 text-xl text-white/85">{p.newLeaf}</p>
        </div>
        <div className="relative flex flex-col gap-3 sm:flex-row">
          <button type="button" className="btn bg-white text-ohara-night hover:bg-ohara-lime" onClick={onAgain}>
            <Icon.Refresh className="h-6 w-6" /> {p.playAgain}
          </button>
          <Link to="/patient/play" className="btn border border-white/40 text-white no-underline hover:bg-white/10">
            <Icon.Play className="h-6 w-6" /> {p.otherGames}
          </Link>
        </div>
      </section>
    </Page>
  );
};

/** A big answer button. A wrong tap only dims it; the right one glows honey after a hint. */
export const ChoiceButton = ({
  children,
  onClick,
  glow,
  dim,
  className = '',
}: {
  children: ReactNode;
  onClick: () => void;
  glow?: boolean;
  dim?: boolean;
  className?: string;
}) => (
  <button
    type="button"
    onClick={onClick}
    data-choice
    data-glow={glow ? '' : undefined}
    className={`flex min-h-[96px] items-center justify-center gap-3 rounded-xl border-2 p-5 text-2xl font-bold transition-[transform,background-color,border-color,opacity] duration-200 hover:-translate-y-0.5 active:translate-y-0 ${
      glow ? 'border-ohara-lime bg-ohara-lime-soft shadow-lift' : 'border-ohara-line bg-ohara-surface shadow-card hover:border-ohara-ind/50'
    } ${dim ? 'opacity-50' : ''} ${className}`}
  >
    {children}
  </button>
);
