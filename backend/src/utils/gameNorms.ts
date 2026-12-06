/**
 * Per-game normalisation for decline detection.
 *
 * The four games differ a lot in pace (My Day takes longer per answer than Who is this?) and in how
 * often the first try is right. Mixing them into one "usual" made a day spent on a slower game look
 * like a decline. Each session is therefore re-expressed relative to the patient's usual for THAT game,
 * on the scale of their overall usual: a session exactly at the game's usual maps onto the overall usual.
 * Units stay in accuracy (0..1) and milliseconds, so the AI service contract is unchanged.
 */
import { median } from './baseline.js';

/** A game needs this many earlier sessions before it has its own usual. */
export const MIN_GAME_SESSIONS = 3;

interface Sample {
  gameId: string;
  accuracy: number;
  responseTimeMs: number;
}

export interface GameNorms {
  overall: { accuracy: number; responseTimeMs: number };
  perGame: Record<string, { accuracy: number; responseTimeMs: number; sessions: number }>;
}

/** Median accuracy and response time per game (games with enough history only) and overall. */
export function gameNorms(history: Sample[]): GameNorms {
  const byGame = new Map<string, Sample[]>();
  for (const s of history) byGame.set(s.gameId, [...(byGame.get(s.gameId) ?? []), s]);
  const perGame: GameNorms['perGame'] = {};
  for (const [gameId, rows] of byGame) {
    if (rows.length < MIN_GAME_SESSIONS) continue;
    perGame[gameId] = { accuracy: median(rows.map((r) => r.accuracy)), responseTimeMs: median(rows.map((r) => r.responseTimeMs)), sessions: rows.length };
  }
  return {
    overall: { accuracy: median(history.map((r) => r.accuracy)), responseTimeMs: median(history.map((r) => r.responseTimeMs)) },
    perGame,
  };
}

/**
 * The session relative to its own game's usual, on the overall scale. Null when the game has no
 * usual yet: such a session cannot be judged fairly, so it is left out of decline detection.
 */
export function normalise<T extends Sample>(s: T, norms: GameNorms): (T & { accuracy: number; responseTimeMs: number }) | null {
  const g = norms.perGame[s.gameId];
  if (!g || g.responseTimeMs <= 0) return null;
  return {
    ...s,
    accuracy: Math.min(1, Math.max(0, s.accuracy - g.accuracy + norms.overall.accuracy)),
    responseTimeMs: Math.round((s.responseTimeMs * norms.overall.responseTimeMs) / g.responseTimeMs),
  };
}
