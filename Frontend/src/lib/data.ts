import { useQuery } from '@tanstack/react-query';
import { api, isApiError } from './api';
import type { CareAlert, FamilyMember, Game, Hue, ScheduleItem, ScheduleKind, ScheduleStatus } from './models';
import { queryClient } from './queryClient';
import { useAuthStore } from '../store/authStore';

/**
 * Patient data, read from and written to the API. The backend decides everything (statuses, levels, alerts);
 * the frontend only shows what it returns. Each write calls the API, then refetches so the screen shows the server's truth.
 */

/** One finished game. Shown to caregivers, never to the elder. */
export interface SessionResult {
  id: string;
  gameId: string;
  level: number;
  accuracy: number; // 0..1, first-try answers
  responseTimeMs: number; // average per answer
  hintsUsed: number;
  rounds: number;
  durationMs: number;
  playedAt: number;
}

export type AlertStatus = 'open' | 'acknowledged' | 'resolved';
export type Alert = CareAlert & {
  acknowledged: boolean;
  resolved: boolean;
  status: AlertStatus;
  resolutionNote?: string | null;
  type?: string;
  location?: { lat: number; lng: number; accuracy?: number } | null;
};

type ApiScheduleItem = { id: string; time: string; title: string; detail: string; kind: string; voice?: string | null; status: string; photoUrl?: string; voiceClipUrl?: string };
type ApiFamily = { id: string; name: string; relation: string; place?: string | null; hue?: string | null; memory?: string | null; photo?: string | null; voice?: string | null };
type ApiSession = { id: string; gameId: string; level: number; accuracy: number; responseTimeMs: number; hintsUsed: number; rounds: number; durationMs: number; completedAt: string };
type ApiGame = { gameId: string; title: string; trains: string; blurb: string; minutes: number; hue: string; level: number; settings: Record<string, number>; playedToday: boolean; suggested: boolean };

const KINDS: ScheduleKind[] = ['medicine', 'water', 'meal', 'walk'];
const STATUSES: ScheduleStatus[] = ['done', 'next', 'later', 'snoozed', 'missed'];
export const HUES: Hue[] = ['violet', 'lime', 'sky', 'amber', 'rose', 'teal'];
const asHue = (h: string | null | undefined): Hue => (HUES.includes(h as Hue) ? (h as Hue) : 'violet');

const toItem = (r: ApiScheduleItem): ScheduleItem & { photoUrl?: string; voiceClipUrl?: string } => ({
  id: r.id,
  time: r.time,
  title: r.title,
  detail: r.detail ?? '',
  kind: (KINDS.includes(r.kind as ScheduleKind) ? r.kind : 'medicine') as ScheduleKind,
  voice: r.voice ?? '',
  status: (STATUSES.includes(r.status as ScheduleStatus) ? r.status : 'later') as ScheduleStatus,
  photoUrl: r.photoUrl,
  voiceClipUrl: r.voiceClipUrl,
});

const toFamily = (f: ApiFamily): FamilyMember => ({
  id: f.id,
  name: f.name,
  relation: f.relation,
  place: f.place ?? '',
  hue: asHue(f.hue),
  memory: f.memory ?? '',
  photo: f.photo ?? undefined,
  voice: f.voice ?? undefined,
});

const toSession = (s: ApiSession): SessionResult => ({
  id: s.id,
  gameId: s.gameId,
  level: s.level,
  accuracy: s.accuracy,
  responseTimeMs: s.responseTimeMs,
  hintsUsed: s.hintsUsed,
  rounds: s.rounds,
  durationMs: s.durationMs,
  playedAt: new Date(s.completedAt).getTime(),
});

const toGame = (g: ApiGame): Game => ({
  id: g.gameId,
  title: g.title,
  trains: g.trains,
  blurb: g.blurb,
  minutes: g.minutes,
  hue: asHue(g.hue),
  level: g.level,
  settings: g.settings ?? {},
  playedToday: g.playedToday,
  suggested: g.suggested,
});

/** The patient this session reads and writes (a caregiver acts on their active patient). */
export const pid = () => {
  const s = useAuthStore.getState();
  return s.actingPatientId ?? s.patientId;
};

export const usePid = () => useAuthStore((s) => s.actingPatientId ?? s.patientId);

/** `/patients/:id`, or throws when no patient is linked to this account. */
export const base = (id: string | null = pid()) => {
  if (!id) throw new Error('No patient is linked to this account');
  return `/patients/${encodeURIComponent(id)}`;
};

export const keys = {
  schedule: (id: string | null) => ['schedule', id] as const,
  family: (id: string | null) => ['family', id] as const,
  alerts: (id: string | null, status = 'all') => ['alerts', id, status] as const,
  sessions: (id: string | null) => ['sessions', id] as const,
  games: (id: string | null) => ['games', id] as const,
};

const REFRESH = 30_000;

export function useSchedule() {
  const id = usePid();
  const q = useQuery({
    enabled: !!id,
    queryKey: keys.schedule(id),
    queryFn: () => api.get<{ items: ApiScheduleItem[] }>(`${base(id)}/schedule`).then((r) => withOutbox(id, r.items.map(toItem))),
    refetchInterval: REFRESH,
  });
  return { schedule: q.data ?? [], loading: q.isPending && !!id, error: q.error };
}

export function useFamily() {
  const id = usePid();
  const q = useQuery({
    enabled: !!id,
    queryKey: keys.family(id),
    queryFn: async () => (await api.get<ApiFamily[]>(`${base(id)}/family`)).map(toFamily),
  });
  return { family: q.data ?? [], loading: q.isPending && !!id, error: q.error };
}

/** Alerts filtered by the server (open / acknowledged / resolved / all). */
export function useAlerts(status: AlertStatus | 'all' = 'all') {
  const id = usePid();
  const isDevice = useAuthStore((s) => s.isDevice);
  const q = useQuery({
    enabled: !!id && !isDevice,
    queryKey: keys.alerts(id, status),
    queryFn: async () => api.get<Alert[]>(`${base(id)}/alerts?status=${status}`),
    refetchInterval: REFRESH,
  });
  return { alerts: q.data ?? [], loading: q.isPending && !!id, error: q.error };
}

export function useSessions(limit = 50) {
  const id = usePid();
  const q = useQuery({
    enabled: !!id,
    queryKey: [...keys.sessions(id), limit],
    queryFn: async () => (await api.get<ApiSession[]>(`${base(id)}/sessions?limit=${limit}`)).map(toSession),
  });
  return { sessions: q.data ?? [], loading: q.isPending && !!id, error: q.error };
}

/** The games, each at the level the backend picked for this patient, plus "suggested today". */
export function useGames() {
  const id = usePid();
  const q = useQuery({
    enabled: !!id,
    queryKey: keys.games(id),
    queryFn: async () => (await api.get<ApiGame[]>(`${base(id)}/games`)).map(toGame),
  });
  return { games: q.data ?? [], loading: q.isPending && !!id, error: q.error };
}

/** Cached schedule, for code outside React (the reminder clock). */
export const cachedSchedule = () => queryClient.getQueryData<ScheduleItem[]>(keys.schedule(pid())) ?? [];

export const refresh = (...which: string[]) => Promise.all(which.map((k) => queryClient.invalidateQueries({ queryKey: [k] })));

/** Run a write, then refetch. Resolves true on success; failures are logged. */
const write = async (fn: () => Promise<unknown>, ...which: string[]): Promise<boolean> => {
  try {
    await fn();
    return true;
  } catch (e) {
    console.error('[ohara] API write failed', e);
    return false;
  } finally {
    await refresh(...which);
  }
};

/** Like `write`, but throws the API error so a form can show it. */
export const mutate = async <T>(fn: () => Promise<T>, ...which: string[]): Promise<T> => {
  try {
    return await fn();
  } finally {
    await refresh(...which);
  }
};

// ---------- actions ----------

/** Show the answer on screen at once (also offline), before the server confirms it. */
const markLocally = (id: string, status: ScheduleStatus) =>
  queryClient.setQueryData<ScheduleItem[]>(keys.schedule(pid()), (old) => old?.map((s) => (s.id === id ? { ...s, status } : s)));

/**
 * Answers to reminders (Done / Undo) wait in an outbox until the server has them, so a weak network
 * never loses a "Done". Losing one would raise a false "missed" alert for the family, and the elder might
 * be reminded to take a medicine again. Each answer carries its own id and time, so a retry is never counted twice.
 */
type Queued = { clientId: string; patientId: string; reminderId: string; status: 'done' | 'pending'; at: string };
const OUTBOX = 'ohara.outbox';
const readOutbox = (): Queued[] => {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX) ?? '[]') as Queued[];
  } catch {
    return [];
  }
};
const writeOutbox = (q: Queued[]) => {
  try {
    localStorage.setItem(OUTBOX, JSON.stringify(q));
  } catch {
    /* storage full or private mode: the answer is still sent once */
  }
};

let flushing: Promise<void> | null = null;
/** Send everything waiting in the outbox. Safe to call any time. */
export function flushOutbox(): Promise<void> {
  flushing ??= (async () => {
    for (const q of readOutbox()) {
      try {
        await api.post(`/patients/${encodeURIComponent(q.patientId)}/reminders/${encodeURIComponent(q.reminderId)}/events`, {
          status: q.status,
          clientId: q.clientId,
          at: q.at,
        });
      } catch (e) {
        // Offline or a server hiccup: keep it for the next try. A 4xx will never succeed: drop it.
        if (!(isApiError(e) && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 408 && e.status !== 429)) continue;
      }
      writeOutbox(readOutbox().filter((x) => x.clientId !== q.clientId));
    }
  })().finally(() => {
    flushing = null;
    void refresh('schedule', 'alerts');
  });
  return flushing;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flushOutbox());
  window.setInterval(() => readOutbox().length && void flushOutbox(), 60_000);
}

/** Answers not yet on the server, shown on screen as if they were. */
const withOutbox = <T extends ScheduleItem>(patientId: string | null, items: T[]): T[] => {
  const q = readOutbox().filter((x) => x.patientId === patientId);
  if (!q.length) return items;
  return items.map((s) => {
    const last = q.filter((x) => x.reminderId === s.id).pop();
    return last ? { ...s, status: last.status === 'done' ? ('done' as const) : s.status === 'done' ? ('later' as const) : s.status } : s;
  });
};

export const setStatus = async (id: string, status: ScheduleStatus) => {
  markLocally(id, status);
  if (status === 'snoozed') return (await snoozeReminder(id)) === 'ok';
  const patientId = pid();
  if (!patientId) return false;
  const clientId = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  writeOutbox([...readOutbox(), { clientId, patientId, reminderId: id, status: status === 'done' ? 'done' : 'pending', at: new Date().toISOString() }]);
  await flushOutbox();
  return !readOutbox().some((x) => x.clientId === clientId);
};

/**
 * "In 5 min" on a ringing reminder. 'limit' when the server refuses more snoozes for this reminder;
 * 'offline' when it could not be reached (the screen still snoozes locally and rings again).
 */
export async function snoozeReminder(id: string): Promise<'ok' | 'limit' | 'offline'> {
  try {
    await api.post(`${base()}/reminders/${encodeURIComponent(id)}/events`, { status: 'snoozed', snoozeMinutes: 5 });
    return 'ok';
  } catch (e) {
    return isApiError(e) && e.status === 409 ? 'limit' : 'offline';
  } finally {
    await refresh('schedule');
  }
}

/** `voiceMediaId`: a new recording's id, null to remove the recording, undefined to keep it as it is. */
export const upsertReminder = (item: Omit<ScheduleItem, 'id' | 'status'> & { id?: string; voiceMediaId?: string | null }) => {
  const body = {
    kind: item.kind.toUpperCase(),
    time: item.time,
    title: item.title,
    detail: item.detail || undefined,
    voiceBy: item.voice || undefined,
    ...(item.voiceMediaId !== undefined ? { voiceMediaId: item.voiceMediaId } : {}),
  };
  return mutate(
    () => (item.id ? api.patch(`${base()}/reminders/${encodeURIComponent(item.id)}`, body) : api.post(`${base()}/reminders`, body)),
    'schedule',
  );
};

export const removeReminder = (id: string) => write(() => api.delete(`${base()}/reminders/${encodeURIComponent(id)}`), 'schedule');

export type FamilyInput = { name: string; relation: string; place?: string; memory?: string; hue?: Hue; photoMediaId?: string | null };
const familyBody = (m: FamilyInput) => ({
  name: m.name,
  relation: m.relation,
  place: m.place || undefined,
  hue: m.hue,
  memory: m.memory || undefined,
  ...(m.photoMediaId !== undefined ? { photoMediaId: m.photoMediaId } : {}),
});

export const addFamily = (m: FamilyInput) => mutate(() => api.post(`${base()}/family`, familyBody(m)), 'family', 'games');
export const updateFamily = (id: string, m: FamilyInput) => mutate(() => api.patch(`${base()}/family/${encodeURIComponent(id)}`, familyBody(m)), 'family');
export const removeFamily = (id: string) => write(() => api.delete(`${base()}/family/${encodeURIComponent(id)}`), 'family');

export const acknowledge = (id: string) => write(() => api.post(`${base()}/alerts/${encodeURIComponent(id)}/ack`), 'alerts');
export const resolveAlert = (id: string, note?: string) =>
  mutate(() => api.post(`${base()}/alerts/${encodeURIComponent(id)}/resolve`, note ? { note } : {}), 'alerts');

/** The server stores the session, picks the next level and raises any alerts itself. */
export const recordSession = (r: { gameId: string; level: number; accuracy: number; responseTimeMs: number; hintsUsed: number; rounds: number; durationMs: number }) =>
  write(
    () =>
      api.post(`${base()}/sessions`, {
        gameId: r.gameId,
        level: Math.min(5, Math.max(1, Math.round(r.level))),
        accuracy: Math.min(1, Math.max(0, r.accuracy)),
        responseTimeMs: Math.round(r.responseTimeMs),
        hintsUsed: r.hintsUsed,
        rounds: r.rounds,
        durationMs: Math.round(r.durationMs),
        clientId: crypto.randomUUID(),
      }),
    'sessions',
    'alerts',
    'games',
    'progress',
  );

export const sendSos = (location?: { lat: number; lng: number; accuracy?: number }) =>
  write(() => api.post(`${base()}/sos`, location ? { location } : {}), 'alerts');
