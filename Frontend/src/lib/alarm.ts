import type { ScheduleItem } from './models';

/**
 * Reminders behave like an alarm clock on the elder's screen:
 * - at its time the reminder rings full-screen (bell + voice);
 * - until the patient taps Done it rings again every REPEAT minutes;
 * - "In 5 min" (snooze) silences it for SNOOZE minutes, then it rings again;
 * - it gives up after RING_FOR minutes (by then the family has been alerted by the server).
 * Snoozes are kept in localStorage so a reload or a closed tab does not lose them.
 */
export const ALARM = { REPEAT_MIN: 5, SNOOZE_MIN: 5, RING_FOR_MIN: 180 } as const;

const KEY = 'ohara.alarm.snoozes';
type Snoozes = Record<string, { day: string; until: number }>;

const today = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

function load(now: Date): Snoozes {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Snoozes;
    // Forget yesterday's snoozes.
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v.day === today(now)));
  } catch {
    return {};
  }
}

const save = (s: Snoozes) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode: snoozes then only live for this page */
  }
};

export function snoozeLocally(id: string, now = new Date()) {
  const s = load(now);
  s[id] = { day: today(now), until: now.getTime() + ALARM.SNOOZE_MIN * 60_000 };
  save(s);
}

export function clearSnooze(id: string, now = new Date()) {
  const s = load(now);
  delete s[id];
  save(s);
}

const minuteOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Minutes since the reminder was due today (negative = not yet). */
export const minutesLate = (item: Pick<ScheduleItem, 'time'>, now = new Date()) => now.getHours() * 60 + now.getMinutes() - minuteOf(item.time);

/**
 * The reminder that should be ringing now, if any: the earliest one that is due, not done,
 * not snoozed, and due less than RING_FOR minutes ago.
 */
export function dueToRing(schedule: ScheduleItem[], now = new Date()): ScheduleItem | null {
  const snoozes = load(now);
  const t = now.getTime();
  const open = schedule
    .filter((s) => s.status !== 'done')
    .filter((s) => {
      const late = minutesLate(s, now);
      return late >= 0 && late < ALARM.RING_FOR_MIN;
    })
    .filter((s) => {
      const local = snoozes[s.id];
      if (local) return local.until <= t;
      // Snoozed from another screen: the server turns it back to pending when the snooze ends.
      return s.status !== 'snoozed';
    })
    .sort((a, b) => a.time.localeCompare(b.time));
  return open[0] ?? null;
}
