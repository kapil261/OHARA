import { useUiStore, type Lang } from '../store/uiStore';
import { api } from './api';
import { queryClient } from './queryClient';

/**
 * Speaking to the patient.
 *
 * 1. A recorded family voice (playClip) always comes first where one exists.
 * 2. The browser's own voice (Web Speech API) when it has one for the language: instant and offline.
 * 3. Server text-to-speech (/voice/tts): Bhashini when the server has its keys, otherwise the open-source
 *    Meta MMS-TTS voices (Assamese, Hindi, English) in the AI service.
 *    Most browsers have no Assamese voice, so without this Assamese text would be read by an English voice.
 * 4. Otherwise the English version of the sentence (opts.en) when the caller gave one, because an English voice
 *    reading Assamese or Hindi script is unintelligible; failing that, the closest browser voice.
 */
const LANG_CODE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', as: 'as-IN' };
const LANG_NAME: Record<Lang, string> = { en: 'English', hi: 'Hindi', as: 'Assamese' };

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

const voices = () => (canSpeak() ? window.speechSynthesis.getVoices() : []);

/** True when the browser has a voice that really speaks this language (not an English stand-in). */
export const hasBrowserVoice = (lang: Lang) => voices().some((v) => v.lang.toLowerCase().startsWith(LANG_CODE[lang].split('-')[0]));

const pickVoice = (code: string) => {
  const all = voices();
  const base = code.split('-')[0];
  return all.find((v) => v.lang === code) ?? all.find((v) => v.lang.startsWith(base)) ?? all.find((v) => v.lang === 'en-IN') ?? all.find((v) => v.lang.startsWith('en')) ?? null;
};

// The server can speak Indian languages: Bhashini, or the open-source voices in the AI service (features.tts).
const bhashiniOn = () => {
  const f = queryClient.getQueryData<{ bhashini?: boolean; tts?: boolean }>(['features']);
  return !!(f?.tts || f?.bhashini);
};

/** The server's feature list (same query as useFeatures). The patient screens do not load it otherwise. */
const ensureFeatures = () =>
  queryClient
    .fetchQuery({ queryKey: ['features'], queryFn: async () => (await api.get<{ features: Record<string, boolean> }>('/health')).features, staleTime: 5 * 60_000 })
    .catch(() => null);

// One sound at a time: a new request stops the old one. `turn` drops answers that arrive after a newer request.
let current: HTMLAudioElement | null = null;
let turn = 0;
const ttsCache = new Map<string, string>(); // text+lang -> object URL
let bhashiniFailedAt = 0;

const stopAudio = () => {
  if (current) {
    current.pause();
    current.src = '';
    current = null;
  }
};

/** Play an audio file. Resolves true when it played to the end, false if it could not play (missing, blocked, stopped). */
function playAudio(url: string, myTurn: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (myTurn !== turn) return resolve(false);
    stopAudio();
    const a = new Audio(url);
    current = a;
    a.onended = () => resolve(true);
    a.onerror = () => resolve(false);
    a.onpause = () => {
      if (!a.ended) resolve(false);
    };
    a.play().catch(() => resolve(false));
  });
}

/**
 * Chrome loads its voice list asynchronously: on the first call getVoices() is often empty, which made OHARA
 * think there was no voice at all. Wait (briefly) for the list before choosing how to speak.
 */
let voicesLoaded: Promise<void> | null = null;
const voicesReady = (): Promise<void> => {
  if (!canSpeak() || voices().length) return Promise.resolve();
  voicesLoaded ??= new Promise<void>((resolve) => {
    const done = () => resolve();
    window.speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    window.setTimeout(done, 1500);
  });
  return voicesLoaded;
};

// Chrome drops an utterance that is garbage-collected mid-sentence (no sound, no onend): keep a reference.
let currentUtterance: SpeechSynthesisUtterance | null = null;

function browserSpeak(text: string, lang: Lang, rate: number, codeOverride?: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!canSpeak()) return resolve(false);
    const synth = window.speechSynthesis;
    synth.cancel();
    const code = codeOverride ?? LANG_CODE[lang];
    const u = new SpeechSynthesisUtterance(text);
    u.lang = code;
    const v = pickVoice(code);
    if (v) u.voice = v;
    u.rate = rate;
    u.pitch = 1;
    currentUtterance = u;
    let finished = false;
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      if (currentUtterance === u) currentUtterance = null;
      resolve(ok);
    };
    u.onend = () => finish(true);
    u.onerror = (e) => finish(e.error === 'interrupted' || e.error === 'canceled');
    // Chrome bug: speak() straight after cancel() is often silent. Give the engine a moment first,
    // and un-pause it (Chrome can leave the queue paused after a tab was in the background).
    window.setTimeout(() => {
      synth.resume();
      synth.speak(u);
    }, 80);
    // Never leave the caller waiting if the engine goes quiet without an event (~15 chars per second, slow rate).
    window.setTimeout(() => finish(synth.speaking), 4000 + (text.length / 12) * 1000);
  });
}

async function bhashiniUrl(text: string, lang: Lang): Promise<string | null> {
  const key = `${lang}:${text}`;
  const hit = ttsCache.get(key);
  if (hit) return hit;
  // After a failure, give the server a minute before asking again rather than delaying every sentence.
  if (Date.now() - bhashiniFailedAt < 60_000) return null;
  try {
    const r = await api.post<{ audioBase64: string; mimeType: string }>('/voice/tts', { text: text.slice(0, 500), language: LANG_NAME[lang] });
    const bytes = Uint8Array.from(atob(r.audioBase64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: r.mimeType || 'audio/wav' }));
    if (ttsCache.size > 60) {
      const [oldKey, oldUrl] = ttsCache.entries().next().value as [string, string];
      URL.revokeObjectURL(oldUrl);
      ttsCache.delete(oldKey);
    }
    ttsCache.set(key, url);
    return url;
  } catch {
    bhashiniFailedAt = Date.now();
    return null;
  }
}

async function say(text: string, lang: Lang, rate: number, myTurn: number, en?: string): Promise<boolean> {
  await voicesReady();
  if (myTurn !== turn) return false;
  if (hasBrowserVoice(lang)) return browserSpeak(text, lang, rate);
  await ensureFeatures();
  if (myTurn !== turn) return false;
  if (bhashiniOn()) {
    const url = await bhashiniUrl(text, lang);
    if (myTurn !== turn) return false;
    if (url && (await playAudio(url, myTurn))) return true;
    if (myTurn !== turn) return false;
  }
  // Assamese with no Assamese voice: a Bengali voice reads the same script closely enough to be understood.
  // Only the two letters Bengali lacks are swapped (ৰ -> র, ৱ -> ৱ's nearest sound ও).
  if (lang === 'as' && voices().some((v) => v.lang.toLowerCase().startsWith('bn'))) {
    return browserSpeak(text.replace(/ৰ/g, 'র').replace(/ৱ/g, 'ও'), 'as', rate, 'bn-IN');
  }
  return en ? browserSpeak(en, 'en', rate) : browserSpeak(text, lang, rate);
}

/** How this device will speak a language: its own voice, Bhashini, a close stand-in, or English. */
export function voiceRoute(lang: Lang): 'native' | 'bhashini' | 'bengali' | 'english' {
  if (hasBrowserVoice(lang)) return 'native';
  if (bhashiniOn()) return 'bhashini';
  if (lang === 'as' && voices().some((v) => v.lang.toLowerCase().startsWith('bn'))) return 'bengali';
  return 'english';
}

export type SpeakOpts = {
  lang?: Lang;
  force?: boolean;
  /** The same sentence in English, said when nothing on this device can speak the patient's language. */
  en?: string;
};

const settingsFor = (opts: SpeakOpts) => {
  const { settings } = useUiStore.getState();
  return { allowed: settings.voiceOn || !!opts.force, lang: opts.lang ?? settings.lang, rate: settings.voiceRate === 'slow' ? 0.82 : 1 };
};

/**
 * Speak text using the patient's settings. Cancels anything already playing.
 * Returns false straight away if voice is off or the device cannot speak; `done` resolves when it has finished.
 */
export function speak(text: string, opts: SpeakOpts = {}): boolean {
  return speakAsync(text, opts).started;
}

export function speakAsync(text: string, opts: SpeakOpts = {}): { started: boolean; done: Promise<boolean> } {
  const s = settingsFor(opts);
  if (!s.allowed || !text.trim()) return { started: false, done: Promise.resolve(false) };
  stopSpeaking();
  const myTurn = ++turn;
  return { started: true, done: say(text, s.lang, s.rate, myTurn, opts.en) };
}

/**
 * A family member's recorded message, then nothing else; if the clip cannot play (missing, offline, blocked)
 * the fallback text is spoken instead, so the patient is never left with silence.
 */
export function playClip(url: string | undefined, fallbackText: string, opts: SpeakOpts = {}): Promise<'clip' | 'speech' | 'none'> {
  const s = settingsFor(opts);
  if (!s.allowed) return Promise.resolve('none');
  stopSpeaking();
  const myTurn = ++turn;
  return (async () => {
    if (url && (await playAudio(url, myTurn))) return 'clip';
    if (myTurn !== turn) return 'none';
    return (await say(fallbackText, s.lang, s.rate, myTurn, opts.en)) ? 'speech' : 'none';
  })();
}

// ---------- alarm bell ----------

let audioCtx: AudioContext | null = null;
/**
 * Short game sounds: 'right' = two bright rising notes, 'gentle' = one soft low note (never a buzzer).
 * Plays alongside the spoken praise or "try again".
 */
export function gameTone(kind: 'right' | 'gentle'): void {
  const c = ctx();
  if (!c) return;
  void c.resume();
  const notes = kind === 'right' ? [523.25, 783.99] : [392.0];
  const start = c.currentTime + 0.02;
  notes.forEach((f, i) => {
    const t = start + i * 0.13;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = kind === 'right' ? 'triangle' : 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(kind === 'right' ? 0.18 : 0.1, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'right' ? 0.45 : 0.6));
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + 0.65);
  });
}

const ctx = () => {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  audioCtx ??= new AudioContext();
  return audioCtx;
};

/**
 * Browsers only allow sound after the person has touched the page once. Unlock the bell and speech on
 * the first touch, so a reminder that rings later (with nobody touching the screen) is heard.
 */
export function unlockAudioOnFirstTouch() {
  if (typeof window === 'undefined') return;
  const unlock = () => {
    void ctx()?.resume();
    if (canSpeak()) window.speechSynthesis.getVoices();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}

/**
 * A soft three-note bell, like a wall clock, repeated `times`. Gentle on purpose: a harsh siren
 * frightens people with dementia. Plays even when voice is off (it is an alarm). Resolves when done.
 */
export function chime(times = 2): Promise<void> {
  const c = ctx();
  if (!c) return Promise.resolve();
  void c.resume();
  const notes = [659.25, 523.25, 783.99]; // E5 C5 G5
  const start = c.currentTime + 0.05;
  const step = 0.55;
  const gap = 0.9;
  for (let r = 0; r < times; r++) {
    notes.forEach((f, i) => {
      const t = start + r * (notes.length * step + gap) + i * step;
      for (const [mult, vol] of [[1, 0.22], [2, 0.06]] as const) {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'sine';
        o.frequency.value = f * mult;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
        o.connect(g).connect(c.destination);
        o.start(t);
        o.stop(t + 1.25);
      }
    });
  }
  const total = times * (notes.length * step + gap) * 1000 + 600;
  if ('vibrate' in navigator) navigator.vibrate?.([400, 200, 400, 200, 400]);
  return new Promise((r) => window.setTimeout(r, total));
}

export const stopSpeaking = () => {
  turn++;
  stopAudio();
  if (canSpeak()) window.speechSynthesis.cancel();
};
