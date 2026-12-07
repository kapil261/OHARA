import { env, features, isProd } from '../config/env.js';
import { logger } from '../lib/logger.js';

/**
 * Client for the optional ML service (FastAPI in ai/). Every call returns null when
 * ML_URL is blank, the service is down, or it times out; callers then use local heuristics.
 */
async function call<T>(path: string, body: unknown, timeoutMs = env.ML_TIMEOUT_MS): Promise<T | null> {
  if (!features.ml) return null;
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const key = env.ML_API_KEY || (!isProd ? 'dev-only-ml-secret-key' : undefined);
    if (key) {
      headers['X-ML-Key'] = key;
    }

    const res = await fetch(`${env.ML_URL!.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      if (res.status === 401) {
        logger.warn({ path, status: 401 }, 'ML auth failed: check ML_API_KEY');
      } else {
        logger.warn({ path, status: res.status }, 'ML request failed, using local fallback');
      }
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    logger.warn({ path, err: (err as Error).message }, 'ML service unavailable, using local fallback');
    return null;
  }
}

export interface DifficultyIn {
  patientId: string;
  gameId: string;
  level: number;
  accuracy: number;
  responseTimeMs: number;
  hintsUsed: number;
}
export const mlDifficulty = (input: DifficultyIn) => call<{ level: number }>('/difficulty', input);

export interface BaselineMetricIn {
  median?: number;
  ewma: number;
  std: number;
  count?: number;
  sampleSize?: number;
}

export interface DeclineIn {
  patientId: string;
  sessions: { accuracy: number; responseTimeMs: number; playedAt?: string }[];
  baseline?: Record<string, BaselineMetricIn>;
}
/** `flagged: false` with `decline: true` means a mild change, logged for trend monitoring but not alerted. */
export const mlDecline = (input: DeclineIn) =>
  call<{ decline: boolean; score?: number; reason?: string; flagged?: boolean; severity?: string; metric?: string }>('/decline', input);

export interface AnalysisIn {
  patientId: string;
  name: string;
  today: string;
  nowMinute: number;
  dates: string[];
  sessions: {
    gameId: string;
    level: number;
    accuracy: number;
    responseTimeMs: number;
    hintsUsed: number;
    rounds: number;
    durationMs: number;
    date: string;
    minute: number;
  }[];
  reminders: { title: string; kind: string; date: string; dueMinute: number; status: string; doneMinute: number | null; delayMinutes: number | null }[];
  minutesSinceLastActivity: number | null;
  activityBaselineMinutes: number | null;
  wakeStartMinute: number;
  wakeEndMinute: number;
}
/** Full care analysis (per game, per ability, routine, inactivity, recommendations). Null when the AI service is unavailable. */
export const mlAnalysis = (input: AnalysisIn) => call<Record<string, unknown>>('/analysis', input);
/** The detailed dashboard: the analysis plus day-by-day series, trends, period comparison and risk level. */
export const mlAnalysisDashboard = (input: AnalysisIn) => call<Record<string, unknown>>('/analysis/dashboard', input);

/** Open-source speech (Meta MMS-TTS in the AI service). The first sentence in a language also loads its model, so allow longer. */
export const mlTts = (text: string, language: string) =>
  call<{ audioBase64: string; mimeType: string }>('/tts', { text, language }, 30_000);
