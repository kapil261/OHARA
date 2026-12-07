import { useEffect, useRef, useState } from 'react';
import { gameTone } from '../../lib/voice';
import { praise, tryAgain } from './feedback';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Door, FamilyPhoto, FullPageLoader, Icon } from '../../components/ui';
import { playSound, type SoundId } from '../../lib/sounds';
import { PATIENT, sayPt, usePt, type DayStepId } from '../../i18n/patient';
import { useFamily, useGames, usePid } from '../../lib/data';
import { Session, shuffle, type SessionStats } from './engine';
import { ChoiceButton, GameFrame, GameRun, HintNote, useSetting, WinScreen } from './GameFrame';
import { useChoiceGame } from './useChoiceGame';

/* ------------------------------------------------------------------ */
/* Who is this? — recognise family from their pictures                */
/* ------------------------------------------------------------------ */

const WhoIsThis = ({ onAgain }: { onAgain: () => void }) => {
  const { family } = useFamily();
  const p = usePt();
  const rounds = useSetting('rounds', 4, 1, 12);
  const choices = useSetting('choices', 3, 2, 4);
  const g = useChoiceGame('who-is-this', () => {
    // Cycle through the album when the level asks for more rounds than there are people.
    const order = shuffle(family);
    const picks = Array.from({ length: Math.min(rounds, Math.max(order.length, 1) * 2) }, (_, i) => order[i % order.length]).filter(Boolean);
    return {
      steps: picks.map((m) => ({
        prompt: m.id,
        answer: m.name,
        choices: shuffle([m.name, ...shuffle(family.filter((f) => f.id !== m.id)).slice(0, choices - 1).map((f) => f.name)]),
        hint: p.whoHint(m.relation, m.name[0]),
        hintEn: PATIENT.en.whoHint(m.relation, m.name[0]),
      })),
    };
  });
  if (g.stats) return <WinScreen gameId="who-is-this" stats={g.stats} onAgain={onAgain} />;
  const person = family.find((f) => f.id === g.round.prompt)!;
  return (
    <GameFrame gameId="who-is-this" say={(s) => s.whoInstr} step={g.step} total={g.total}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center">
        <FamilyPhoto key={person.id} m={person} letter="text-[9rem]" className="aspect-square w-full max-w-md animate-rise justify-self-center rounded-2xl shadow-lift" />
        <div className="flex flex-col gap-4">
          {g.round.choices.map((c) => (
            <ChoiceButton key={c} onClick={() => g.answerWith(c)} glow={!!g.hint && c === g.answer} dim={g.dimmed.includes(c)}>
              {c}
            </ChoiceButton>
          ))}
          <HintNote text={g.hint} />
        </div>
      </div>
    </GameFrame>
  );
};

/* ------------------------------------------------------------------ */
/* Sounds of Home — listen and pick what makes the sound             */
/* ------------------------------------------------------------------ */

const SOUND_EMOJI: Record<SoundId, string> = { rain: '🌧️', bell: '🔔', birds: '🐦', clock: '🕰️' };

const SoundsOfHome = ({ onAgain }: { onAgain: () => void }) => {
  const p = usePt();
  const choices = useSetting('choices', 3, 2, 4);
  const plays = useSetting('plays', 3, 1, 9);
  const g = useChoiceGame('sounds-of-home', () => {
    const ids = shuffle(Object.keys(SOUND_EMOJI) as SoundId[]);
    return {
      steps: ids.map((id) => ({
        prompt: id,
        answer: id,
        choices: shuffle([id, ...shuffle(ids.filter((x) => x !== id)).slice(0, choices - 1)]),
        hint: `${p.listenAgain} ${p.sound[id].hint}`,
        hintEn: `${PATIENT.en.listenAgain} ${PATIENT.en.sound[id].hint}`,
      })),
    };
  });
  const [heard, setHeard] = useState(0);
  useEffect(() => setHeard(0), [g.round.id]);
  if (g.stats) return <WinScreen gameId="sounds-of-home" stats={g.stats} onAgain={onAgain} />;
  const id = g.round.prompt as SoundId;
  // The level sets how often the sound may be replayed; a hint always allows one more listen.
  const canPlay = heard < plays || !!g.hint;
  const play = () => {
    if (!canPlay) return;
    playSound(id);
    setHeard((n) => n + 1);
  };
  return (
    <GameFrame gameId="sounds-of-home" say={(s) => s.soundsInstr} step={g.step} total={g.total}>
      <div className="flex flex-col items-center gap-6">
        <button
          type="button"
          onClick={play}
          disabled={!canPlay}
          className={`grid h-44 w-44 place-items-center rounded-pill text-white shadow-lift transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] disabled:opacity-50 ${heard ? 'bg-ohara-ind-hover' : 'bg-ohara-ind'}`}
          aria-label={heard ? p.playSoundAgain : p.playSound}
        >
          <span className="flex flex-col items-center gap-1">
            <Icon.Speaker className="h-16 w-16" />
            <span className="text-lg font-bold">{heard ? p.playSoundAgain : p.playSound}</span>
          </span>
        </button>
        <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
          {g.round.choices.map((c) => {
            const sid = c as SoundId;
            return (
              <ChoiceButton key={c} onClick={() => g.answerWith(c)} glow={!!g.hint && c === g.answer} dim={g.dimmed.includes(c)} className="flex-col !gap-2 py-6">
                <span className="text-6xl leading-none" aria-hidden="true">
                  {SOUND_EMOJI[sid]}
                </span>
                {p.sound[sid].label}
              </ChoiceButton>
            );
          })}
        </div>
        <div className="w-full">
          <HintNote text={g.hint} />
        </div>
      </div>
    </GameFrame>
  );
};

/* ------------------------------------------------------------------ */
/* My Day — put the routine in order                                  */
/* ------------------------------------------------------------------ */

// Steps are ids; the words come from the patient's language.
const DAYS: { name: 'morning' | 'evening'; steps: [string, DayStepId][] }[] = [
  {
    name: 'morning',
    steps: [
      ['🌅', 'wake'],
      ['🪥', 'brush'],
      ['🍵', 'tea'],
      ['💊', 'medicine'],
      ['🍚', 'breakfast'],
    ],
  },
  {
    name: 'evening',
    steps: [
      ['🚶', 'walk'],
      ['🪔', 'lamp'],
      ['🍽️', 'dinner'],
      ['💊', 'nightMedicine'],
      ['🛏️', 'sleep'],
    ],
  },
];

const partOf = (id: DayStepId): 'morning' | 'evening' => (DAYS[0].steps.some((s) => s[1] === id) ? 'morning' : 'evening');

const MyDay = ({ onAgain }: { onAgain: () => void }) => {
  const p = usePt();
  const [placed, setPlaced] = useState<string[]>([]);
  const stepsPerPart = useSetting('steps', 3, 2, 5);
  const days = DAYS.map((d) => ({ ...d, steps: d.steps.slice(0, stepsPerPart) }));
  const g = useChoiceGame(
    'my-day',
    () => {
      const hintIn = (t: typeof p, ids: DayStepId[], k: number) =>
        k === 0 ? t.hintFirst(t.part[partOf(ids[0])], t.step[ids[0]]) : t.hintAfter(t.step[ids[k - 1]], t.step[ids[k]]);
      const steps = days.flatMap((day) => {
        const ids = day.steps.map((s) => s[1]);
        return ids.map((id, k) => ({
          prompt: day.name,
          answer: id,
          choices: shuffle(ids.slice(k)),
          hint: hintIn(p, ids, k),
          hintEn: hintIn(PATIENT.en, ids, k),
        }));
      });
      return { steps, roundOf: (i) => (i < days[0].steps.length ? 0 : 1) };
    },
    (choice) => setPlaced((p) => [...p, choice]),
  );
  const dayIndex = g.round.prompt === 'morning' ? 0 : 1;
  const day = days[dayIndex];
  const emojiOf = (id: string) => DAYS.flatMap((d) => d.steps).find((s) => s[1] === id)?.[0] ?? '';
  const placedHere = placed.filter((p) => day.steps.some((s) => s[1] === p));

  // A new part of the day: speak it.
  const lastDay = useRef(dayIndex);
  useEffect(() => {
    if (lastDay.current !== dayIndex) {
      lastDay.current = dayIndex;
      sayPt((s) => s.nowEvening);
    }
  }, [dayIndex]);

  if (g.stats)
    return (
      <WinScreen
        gameId="my-day"
        stats={g.stats}
        onAgain={() => {
          setPlaced([]);
          onAgain();
        }}
      />
    );

  return (
    <GameFrame gameId="my-day" say={(s) => (dayIndex === 0 ? s.morningInstr : s.eveningInstr)} step={g.step} total={g.total}>
      <section className="card p-5">
        <p className="eyebrow mb-3">{dayIndex === 0 ? p.yourMorning : p.yourEvening}</p>
        <ol className={`grid grid-cols-1 gap-3 ${['', '', 'sm:grid-cols-2', 'sm:grid-cols-3', 'sm:grid-cols-4', 'sm:grid-cols-5'][day.steps.length]}`}>
          {day.steps.map((_, k) => {
            const label = placedHere[k];
            return (
              <li
                key={k}
                className={`flex min-h-[88px] items-center gap-3 rounded-xl border-2 border-dashed p-3 sm:flex-col sm:justify-center sm:text-center ${
                  label ? 'animate-rise border-transparent bg-ohara-tea-soft' : 'border-ohara-line-strong'
                }`}
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-pill bg-ohara-surface text-base font-bold text-ohara-muted">{k + 1}</span>
                {label && (
                  <span className="flex items-center gap-2 text-lg font-bold sm:flex-col sm:gap-1">
                    <span className="text-3xl" aria-hidden="true">
                      {emojiOf(label)}
                    </span>
                    {p.step[label as DayStepId]}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </section>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {g.round.choices.map((c) => (
          <ChoiceButton key={c} onClick={() => g.answerWith(c)} glow={!!g.hint && c === g.answer} dim={g.dimmed.includes(c)} className="flex-col !gap-2 !text-xl">
            <span className="text-5xl leading-none" aria-hidden="true">
              {emojiOf(c)}
            </span>
            {p.step[c as DayStepId]}
          </ChoiceButton>
        ))}
      </div>
      <HintNote text={g.hint} />
    </GameFrame>
  );
};

/* ------------------------------------------------------------------ */
/* Memory Match — flip cards, find the pairs                          */
/* ------------------------------------------------------------------ */

const PICTURES = ['🍵', '🔔', '🍚', '☂️', '🐟', '🌺', '🐘', '🥭'];

interface Card {
  key: string;
  pic: string;
}

const MemoryMatch = ({ onAgain }: { onAgain: () => void }) => {
  // Pairs and preview time come from the level the backend picked; two rounds, the second at full size.
  const pairs = useSetting('pairs', 3, 2, 8);
  const revealMs = useSetting('revealMs', 2000, 0, 10_000);
  const LEVELS = [Math.max(2, pairs - 1), pairs];
  const [peek, setPeek] = useState(false);
  const session = useRef(new Session());
  const [round, setRound] = useState(0);
  const [cards, setCards] = useState<Card[]>([]);
  const [open, setOpen] = useState<string[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [glow, setGlow] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [stats, setStats] = useState<SessionStats | null>(null);
  const misses = useRef(0);
  const p = usePt();

  useEffect(() => {
    const pics = shuffle(PICTURES).slice(0, LEVELS[round]);
    setCards(shuffle(pics.flatMap((p) => [{ key: `${p}-a`, pic: p }, { key: `${p}-b`, pic: p }])));
    setOpen([]);
    setFound([]);
    setHint(null);
    misses.current = 0;
    // Show every card for a moment first, as long as the level allows.
    setPeek(revealMs > 0);
    const t = window.setTimeout(() => setPeek(false), revealMs);
    return () => window.clearTimeout(t);
  }, [round]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = (c: Card) => {
    if (peek || open.length === 2 || open.includes(c.key) || found.includes(c.pic)) return;
    const nowOpen = [...open, c.key];
    setOpen(nowOpen);
    if (nowOpen.length < 2) return;
    const [a, b] = nowOpen.map((k) => cards.find((x) => x.key === k)!);
    if (a.pic === b.pic) {
      gameTone('right');
      praise();
      session.current.correct();
      misses.current = 0;
      setHint(null);
      setGlow(null);
      const nf = [...found, a.pic];
      setFound(nf);
      setOpen([]);
      if (nf.length === LEVELS[round]) {
        session.current.roundDone();
        window.setTimeout(() => {
          if (round + 1 < LEVELS.length) {
            sayPt((s) => s.moreCards);
            setRound(round + 1);
          } else setStats(session.current.finish());
        }, 700);
      }
    } else {
      session.current.miss();
      misses.current++;
      gameTone('gentle');
      // The glow hint below speaks its own line; otherwise a kind "try again".
      if (misses.current < 2) tryAgain();
      window.setTimeout(() => setOpen([]), 1100);
      if (misses.current >= 2) {
        // Gentle hint: light up one pair that hasn't been found yet.
        const left = cards.find((x) => !found.includes(x.pic));
        if (left) {
          session.current.hint();
          misses.current = 0;
          setGlow(left.pic);
          setHint('glow');
          sayPt((s) => s.glowHint);
        }
      }
    }
  };

  if (stats) return <WinScreen gameId="memory-match" stats={stats} onAgain={onAgain} />;

  const total = LEVELS.reduce((a, b) => a + b, 0);
  const doneSoFar = LEVELS.slice(0, round).reduce((a, b) => a + b, 0) + found.length;

  return (
    <GameFrame gameId="memory-match" say={(s) => s.memoryInstr} step={doneSoFar} total={total}>
      <div className={`mx-auto grid w-full gap-4 ${cards.length <= 6 ? 'max-w-xl grid-cols-3' : 'max-w-2xl grid-cols-4'}`}>
        {cards.map((c) => {
          const shown = peek || open.includes(c.key) || found.includes(c.pic);
          const isFound = found.includes(c.pic);
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => flip(c)}
              data-card
              aria-label={shown ? c.pic : p.hiddenCard}
              className={`grid aspect-square place-items-center rounded-xl border-2 text-5xl shadow-card transition-[transform,background-color,border-color] duration-300 sm:text-7xl ${
                isFound
                  ? 'border-ohara-tea/40 bg-ohara-tea-soft'
                  : shown
                    ? 'border-ohara-ind/40 bg-ohara-surface'
                    : glow === c.pic
                      ? 'border-ohara-lime bg-ohara-lime-soft'
                      : 'border-transparent bg-ohara-ind hover:-translate-y-0.5'
              }`}
            >
              {shown ? <span className="animate-rise">{c.pic}</span> : <Icon.Leaf className={`h-12 w-12 ${glow === c.pic ? 'text-ohara-lime-ink' : 'text-white/40'}`} />}
            </button>
          );
        })}
      </div>
      <HintNote text={hint ? p.glowHint : null} />
    </GameFrame>
  );
};

/* ------------------------------------------------------------------ */
/* Route                                                               */
/* ------------------------------------------------------------------ */

const BY_ID = { 'memory-match': MemoryMatch, 'who-is-this': WhoIsThis, 'my-day': MyDay, 'sounds-of-home': SoundsOfHome } as const;

export const GamePage = () => {
  const { gameId = '' } = useParams();
  const [run, setRun] = useState(0); // bump to play again with a fresh session
  const { games, loading } = useGames();
  const { family, loading: familyLoading } = useFamily();
  const startedAt = useRef(Date.now());
  const pt = usePt();
  const G = BY_ID[gameId as keyof typeof BY_ID];
  const game = games.find((g) => g.id === gameId);
  // After a reload the patient id arrives a moment after the first render; wait for it instead of bouncing to the list.
  const patientId = usePid();
  if (!patientId || loading || (gameId === 'who-is-this' && familyLoading)) return <FullPageLoader />;
  if (!G || !game) return <Navigate to="/patient/play" replace />;
  if (gameId === 'who-is-this' && family.length < 2)
    return (
      <Door>
        <h1>{pt.addFamilyFirst}</h1>
        <p className="text-ohara-muted">{pt.addFamilyLead}</p>
        <Link to="/patient/play" className="btn-primary no-underline">{pt.otherGames}</Link>
      </Door>
    );
  return (
    <GameRun.Provider value={{ game, startedAt: startedAt.current }}>
      <G
        key={run}
        onAgain={() => {
          startedAt.current = Date.now();
          setRun((r) => r + 1);
        }}
      />
    </GameRun.Provider>
  );
};
