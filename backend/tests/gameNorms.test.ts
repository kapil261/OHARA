import { describe, expect, it } from 'vitest';
import { gameNorms, normalise } from '../src/utils/gameNorms.js';

const rows = (gameId: string, accuracy: number, responseTimeMs: number, n: number) => Array.from({ length: n }, () => ({ gameId, accuracy, responseTimeMs }));

describe('gameNorms / normalise', () => {
  const norms = gameNorms([...rows('memory-match', 0.9, 2000, 5), ...rows('my-day', 0.7, 6000, 5), ...rows('sounds-of-home', 0.5, 9000, 2)]);

  it('keeps a usual only for games with 3+ sessions', () => {
    expect(Object.keys(norms.perGame).sort()).toEqual(['memory-match', 'my-day']);
  });

  it('maps each game at its own usual onto the same overall usual', () => {
    const a = normalise({ gameId: 'memory-match', accuracy: 0.9, responseTimeMs: 2000 }, norms)!;
    const b = normalise({ gameId: 'my-day', accuracy: 0.7, responseTimeMs: 6000 }, norms)!;
    expect(a.accuracy).toBeCloseTo(b.accuracy);
    expect(a.responseTimeMs).toBe(b.responseTimeMs);
  });

  it('keeps a slowdown visible as the same relative change', () => {
    const usual = normalise({ gameId: 'my-day', accuracy: 0.7, responseTimeMs: 6000 }, norms)!;
    const slow = normalise({ gameId: 'my-day', accuracy: 0.7, responseTimeMs: 9000 }, norms)!;
    expect(slow.responseTimeMs / usual.responseTimeMs).toBeCloseTo(1.5);
  });

  it('returns null for a game without a usual and clamps accuracy', () => {
    expect(normalise({ gameId: 'sounds-of-home', accuracy: 0.5, responseTimeMs: 9000 }, norms)).toBeNull();
    expect(normalise({ gameId: 'memory-match', accuracy: 1, responseTimeMs: 2000 }, gameNorms(rows('memory-match', 0.2, 2000, 3)))!.accuracy).toBe(1);
  });
});
