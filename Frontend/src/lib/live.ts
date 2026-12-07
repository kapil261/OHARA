import { useQuery } from '@tanstack/react-query';
import { api, queries } from './api';
import { base, mutate, pid, usePid } from './data';
import type { CareTeamMember, Hue, HwPatient } from './models';
import { useMe } from './queries';
import { queryClient } from './queryClient';
import { useAuthStore } from '../store/authStore';
import type { MeResponse, Permission } from '../types';

/** Profile, progress, care team, devices, notes and server features. All data comes from the API. */

const HUES: Hue[] = ['violet', 'lime', 'sky', 'amber', 'rose', 'teal'];
const asHue = (h: string | null | undefined, i: number): Hue => (HUES.includes(h as Hue) ? (h as Hue) : HUES[i % HUES.length]);

const useLive = () => {
  const token = useAuthStore((s) => s.token);
  const patient = usePid();
  return { live: !!token && !!patient, patient };
};

// ---------- server features ----------

export type Features = { smtp: boolean; cloudinary: boolean; push: boolean; bhashini: boolean; ml: boolean; sms: boolean; tts?: boolean };

/** Which integrations the backend has configured (photo upload, SMS...), from GET /health. */
export function useFeatures(): Features | null {
  const q = useQuery({
    queryKey: ['features'],
    queryFn: async () => (await api.get<{ features: Features }>('/health')).features,
    staleTime: 5 * 60_000,
  });
  return q.data ?? null;
}

// ---------- patient profile ----------

export type PatientInfo = { id: string; displayName: string; fullName: string; age: number | null; place: string; language: string };

/** Name, age, place and language of the patient this session is about. */
export function usePatientInfo(): PatientInfo {
  const { data } = useMe(false);
  const p = data?.patient;
  if (!p) return { id: '', displayName: '', fullName: '', age: null, place: '', language: '' };
  return {
    id: p.id,
    displayName: p.displayName,
    fullName: p.fullName || p.displayName,
    age: p.age ?? null,
    place: p.place ?? '',
    language: p.language ?? '',
  };
}

/** "78 years · Jorhat · speaks Assamese", skipping missing parts. */
export const patientLine = (p: PatientInfo) =>
  [p.age ? `${p.age} years` : null, p.place || null, p.language ? `speaks ${p.language}` : null].filter(Boolean).join(' · ');

/** Language, text size and voice for the elder's screen. Saved on the server; the phone picks it up on its next refresh. */
export const updatePatientSettings = (s: { language?: string; textSize?: 'large' | 'xl'; voiceOn?: boolean; voiceRate?: 'slow' | 'normal' }) =>
  mutate(() => api.patch(`${base()}/settings`, s), 'me');

export const updatePatient = (p: { displayName?: string; fullName?: string; age?: number; place?: string; language?: string; photoMediaId?: string | null }) =>
  mutate(() => api.patch(base(), p), 'me', 'hw-patients');

/** Switch which patient a caregiver with several patients is looking at. */
export async function switchPatient(patientId: string) {
  const me = await api.patch<MeResponse>('/me', { activePatientId: patientId });
  useAuthStore.getState().setAuth(me, '');
  queryClient.setQueryData(queries.me, me);
  await queryClient.invalidateQueries();
}

export const updateMyName = (name: string) => mutate(() => api.patch<MeResponse>('/me', { name }), 'me');

/** Prove and save a mobile number: send a code with requestPhoneCode, then confirm it here. */
export const requestPhoneCode = (phone: string) => api.post('/auth/otp/request', { phone });
export const confirmPhone = (phone: string, code: string) => mutate(() => api.post<MeResponse>('/me/phone', { phone, code }), 'me');
export const removeMyPhone = () => mutate(() => api.delete<MeResponse>('/me/phone'), 'me');

// ---------- progress ----------

type Domain = { domain: string; score: number | null; baseline: number | null; trend: string; sessions?: number };
type ApiProgress = {
  weekActivity: { date: string; day: string; minutes: number }[];
  activityBaseline: number;
  totalMinutes: number;
  adherence: number | null;
  remindersDue: number;
  remindersDone: number;
  remindersMissed: number;
  adherenceByDay: { date: string; day: string; due: number; done: number }[];
  recentSessions: { id: string; gameId: string; completedAt: string }[];
  domains: Domain[];
  disclaimer: string;
};
export type Progress = ApiProgress;

const EMPTY_PROGRESS: Progress = {
  weekActivity: [],
  activityBaseline: 0,
  totalMinutes: 0,
  adherence: null,
  remindersDue: 0,
  remindersDone: 0,
  remindersMissed: 0,
  adherenceByDay: [],
  recentSessions: [],
  domains: [],
  disclaimer: '',
};

/** Last 7 days of activity, reminders and brain-game scores vs the patient's own usual, computed by the backend. */
export function useProgress(): Progress & { loading: boolean; error: unknown } {
  const { live, patient } = useLive();
  const q = useQuery({
    enabled: live,
    queryKey: ['progress', patient],
    queryFn: () => api.get<ApiProgress>(`/patients/${encodeURIComponent(patient!)}/progress`),
    refetchInterval: 30_000,
  });
  return { ...(q.data ?? EMPTY_PROGRESS), loading: live && q.isPending, error: q.error };
}

// ---------- care team ----------

type ApiMember = {
  id: string;
  userId: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  memberRole: 'CAREGIVER' | 'HEALTH_WORKER';
  relation: string | null;
  permissions: Permission[];
  isOwner: boolean;
  hue?: string | null;
  notifyEmail: boolean;
  notifySms: boolean;
};
export type TeamMember = CareTeamMember & Omit<ApiMember, 'hue' | 'role'>;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

export function useTeam(): TeamMember[] {
  const { live, patient } = useLive();
  const q = useQuery({
    enabled: live,
    queryKey: ['team', patient],
    queryFn: async () => {
      const rows = await api.get<ApiMember[]>(`/patients/${encodeURIComponent(patient!)}/team`);
      return rows.map<TeamMember>((m, i) => ({
        ...m,
        role: m.role,
        access: m.isOwner ? 'Owner' : (m.permissions ?? []).map(cap).join(', ') || 'View',
        hue: asHue(m.hue, i),
      }));
    },
  });
  return q.data ?? [];
}

export type Invite = { email?: string; phone?: string; name?: string; relation?: string; role: 'CAREGIVER' | 'HEALTH_WORKER'; permissions: Permission[] };
export const inviteMember = (i: Invite) => mutate(() => api.post(`${base()}/team`, i), 'team');
export const updateMember = (id: string, p: { permissions?: Permission[]; relation?: string | null; notifyEmail?: boolean; notifySms?: boolean }) =>
  mutate(() => api.patch(`${base()}/team/${encodeURIComponent(id)}`, p), 'team');
export const removeMember = (id: string) => mutate(() => api.delete(`${base()}/team/${encodeURIComponent(id)}`), 'team', 'me');

// ---------- devices / pairing ----------

export type Device = { id: string; label: string | null; model: string | null; appVersion: string | null; lastSeenAt: string | null; pairedAt: string };

export function useDevices() {
  const { live, patient } = useLive();
  const isDevice = useAuthStore((s) => s.isDevice);
  const q = useQuery({
    enabled: live && !isDevice,
    queryKey: ['devices', patient],
    queryFn: () => api.get<Device[]>(`/patients/${encodeURIComponent(patient!)}/devices`),
    refetchInterval: 15_000,
  });
  return { devices: q.data ?? [], loading: live && q.isPending };
}

/** A 6-digit code, valid 10 minutes, that the elder types on their phone to pair it. */
export const createPairingCode = () => api.post<{ code: string; expiresAt: string; expiresInSec: number }>(`${base()}/devices/codes`);
export const unpairDevice = (id: string) => mutate(() => api.delete(`${base()}/devices/${encodeURIComponent(id)}`), 'devices');

/** "online" when the phone checked in within the last 30 minutes. */
export const deviceOnline = (d: Device) => Boolean(d.lastSeenAt && Date.now() - new Date(d.lastSeenAt).getTime() < 30 * 60_000);

// ---------- media (Cloudinary, signed direct upload) ----------

/** Upload a photo straight from the browser to Cloudinary, then register it with the API. Returns the media id. */
type UploadOpts = { label?: string; personName?: string; purpose?: string };

async function uploadMedia(kind: 'photo' | 'voice', file: Blob, opts: UploadOpts): Promise<string> {
  const sign = await api.post<{ uploadUrl: string; fields: Record<string, string | number> }>(`${base()}/media/sign`, { kind });
  const form = new FormData();
  for (const [k, v] of Object.entries(sign.fields)) form.append(k, String(v));
  form.append('file', file);
  const res = await fetch(sign.uploadUrl, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`The ${kind === 'photo' ? 'photo' : 'recording'} could not be uploaded. Please try again.`);
  const uploaded = (await res.json()) as { public_id: string };
  const m = await api.post<{ id: string }>(`${base()}/media`, { kind, publicId: uploaded.public_id, ...opts });
  return m.id;
}

export const uploadPhoto = (file: File, opts: UploadOpts = {}) => uploadMedia('photo', file, opts);

/** A recorded voice message (e.g. a family member reading out a reminder). Returns the media id. */
export const uploadVoice = (clip: Blob, opts: UploadOpts = {}) => uploadMedia('voice', clip, opts);

// ---------- health worker ----------

type ApiHwPatient = Omit<HwPatient, 'age'> & { age: number | null; caregiverPhone: string | null; flags: string[]; openAlerts: number };
export type HwRow = HwPatient & { caregiverPhone: string | null; flags: string[]; openAlerts: number };

/** Patients on this health worker's list (an admin sees everyone). */
export function useHwPatients(): { patients: HwRow[]; loading: boolean } {
  const token = useAuthStore((s) => s.token);
  const q = useQuery({
    enabled: !!token,
    queryKey: ['hw-patients'],
    queryFn: async () => (await api.get<ApiHwPatient[]>('/health-worker/patients')).map((p) => ({ ...p, age: p.age ?? 0, activity: p.activity ?? [] })),
    refetchInterval: 30_000,
  });
  return { patients: q.data ?? [], loading: !!token && q.isPending };
}

export type VisitNote = { id: string; text: string; author: string; authorId: string | null; visitedAt: string };

export function useNotes(patientId: string | null) {
  const q = useQuery({
    enabled: !!patientId,
    queryKey: ['notes', patientId],
    queryFn: () => api.get<VisitNote[]>(`/patients/${encodeURIComponent(patientId!)}/notes`),
  });
  return { notes: q.data ?? [], loading: !!patientId && q.isPending };
}

export const addNote = (patientId: string, text: string) =>
  mutate(() => api.post(`/patients/${encodeURIComponent(patientId)}/notes`, { text }), 'notes', 'hw-patients');

// ---------- privacy ----------

export type ConsentStatus = Record<'care_data' | 'reminders' | 'games' | 'analytics' | 'location', boolean>;

export function useConsentStatus() {
  const { live, patient } = useLive();
  const q = useQuery({
    enabled: live,
    queryKey: ['consent', patient],
    queryFn: () => api.get<ConsentStatus>(`/patients/${encodeURIComponent(patient!)}/consent/status`),
  });
  return q.data ?? null;
}

export const deletePatient = () => mutate(() => api.delete(`${base()}`), 'me');

export const currentPatientPath = () => base(pid());

// ---------- care analysis (AI service) ----------

export type GameStatus = 'strong' | 'steady' | 'needs_focus' | 'establishing' | 'not_played';
export type GameAnalysis = {
  gameId: string;
  title: string;
  ability: string;
  abilityLabel: string;
  trains: string;
  status: GameStatus;
  sessions: number;
  minutes: number;
  score: number | null;
  usualScore: number | null;
  accuracy: number | null;
  usualAccuracy: number | null;
  secPerAnswer: number | null;
  usualSecPerAnswer: number | null;
  referenceSecPerAnswer: number | null;
  slowerByPct: number | null;
  hintsPerSession: number | null;
  level: number | null;
  levelChange: number;
  findings: string[];
};
export type AbilityAnalysis = { ability: string; label: string; what: string; everyday: string; games: string[]; score: number | null; usualScore: number | null; status: GameStatus };
export type DayAnalysis = {
  date: string;
  minutes: number;
  minutesByGame: Record<string, number>;
  sessions: number;
  score: number | null;
  remindersDue: number;
  remindersDone: number;
  remindersMissed: number;
  firstActive: string | null;
  lastActive: string | null;
  active: boolean;
};
export type TimelineItem = { minute: number; time: string; type: 'game' | 'reminder'; gameId?: string; kind?: string; title: string; detail: string; status: 'done' | 'missed' | 'waiting' | 'upcoming' };
export type Recommendation = { priority: 'high' | 'medium' | 'low'; area: string; text: string; gameId?: string; everyday?: string | null };
export type Analysis = {
  available: true;
  rangeDays: number;
  from: string;
  to: string;
  generatedAt: string;
  overall: { score: number | null; usualScore: number | null; trend: 'up' | 'steady' | 'down' | 'establishing' | 'no data'; headline: string };
  games: GameAnalysis[];
  abilities: AbilityAnalysis[];
  days: DayAnalysis[];
  today: TimelineItem[];
  engagement: {
    totalMinutes: number;
    avgMinutesPerDay: number;
    usualMinutesPerDay: number | null;
    vsUsualPct: number | null;
    activeDays: number;
    gameDays: number;
    days: number;
    daysWithoutGamesInARow: number;
    byPeriod: { period: string; sessions: number; minutes: number; accuracy: number | null }[];
    bestPeriod: string | null;
    minutesShareByGame: Record<string, number>;
  };
  reminders: {
    due: number;
    done: number;
    missed: number;
    adherence: number | null;
    byKind: { kind: string; label: string; due: number; done: number; missed: number; adherence: number | null; typicalDelayMinutes: number | null }[];
    mostMissed: { title: string; missed: number }[];
    missedByPeriod: Record<string, number>;
  };
  inactivity: { status: 'active' | 'quiet' | 'inactive' | 'unknown'; label: string; minutesSinceLastActivity: number | null; alertAfterMinutes: number; wakingHours: boolean };
  lastActivity: { at: string; date: string; time: string } | null;
  strengths: string[];
  weakPoints: string[];
  recommendations: Recommendation[];
  plan: { bestTime: string; totalMinutes: number; steps: { gameId: string; title: string; minutes: number; level: number; why: string }[] };
  method: string;
  disclaimer: string;
};
export type AnalysisUnavailable = { available: false; reason: string; lastActivity: Analysis['lastActivity']; minutesSinceLastActivity: number | null };

/** Per-game, per-ability, routine and inactivity analysis computed by the AI service for the chosen range. */
export function useAnalysis(range: 7 | 14 | 30 = 7) {
  const { live, patient } = useLive();
  const q = useQuery({
    enabled: live,
    queryKey: ['analysis', patient, range],
    queryFn: () => api.get<Analysis | AnalysisUnavailable>(`/patients/${encodeURIComponent(patient!)}/analysis?range=${range}`),
    refetchInterval: 60_000,
  });
  return { analysis: q.data ?? null, loading: live && q.isPending, error: q.error };
}
