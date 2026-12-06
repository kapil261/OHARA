import { create } from 'zustand';

/**
 * Screen state: the reminder that is ringing, and a mirror of the patient's display settings.
 * The settings are owned by the server (Patient.language / textSize / voiceOn / voiceRate); AppGate copies them
 * here after every /me load so the voice and text size follow what the server says.
 */

export type Lang = 'en' | 'as' | 'hi';

export interface Settings {
  lang: Lang;
  textSize: 'large' | 'xl';
  voiceOn: boolean;
  voiceRate: 'slow' | 'normal';
}

export type { SessionResult } from '../lib/data';

/** Server language names <-> the screen's language codes. */
export const LANG_NAME: Record<Lang, string> = { en: 'English', as: 'Assamese', hi: 'Hindi' };
export const langFromName = (name?: string | null): Lang =>
  (Object.entries(LANG_NAME).find(([, n]) => n.toLowerCase() === (name ?? '').toLowerCase())?.[0] as Lang | undefined) ?? 'en';

/** The patient's stored settings, as the screen uses them. */
export const settingsFromPatient = (p?: { language?: string; settings?: { textSize: string; voiceOn: boolean; voiceRate: string } } | null): Settings => ({
  lang: langFromName(p?.language),
  textSize: p?.settings?.textSize === 'xl' ? 'xl' : 'large',
  voiceOn: p?.settings?.voiceOn ?? true,
  voiceRate: p?.settings?.voiceRate === 'normal' ? 'normal' : 'slow',
});

interface UiState {
  settings: Settings;
  /** The SOS was sent from this screen (shows the "help is coming" state). */
  sosSent: boolean;
  /** The reminder ringing full-screen right now, if any. */
  ringingId: string | null;
  /** Reminders that already rang today (so the clock doesn't ring them twice). */
  rung: string[];

  ring: (id: string) => void;
  stopRinging: () => void;
  /** Let a reminder ring again (after it is edited or snoozed). */
  unring: (id: string) => void;
  setSettings: (p: Partial<Settings>) => void;
  setSosSent: (v: boolean) => void;
  reset: () => void;
}

const fresh = () => ({
  settings: { lang: 'en', textSize: 'large', voiceOn: true, voiceRate: 'slow' } as Settings,
  sosSent: false,
  ringingId: null as string | null,
  rung: [] as string[],
});

export const useUiStore = create<UiState>((set) => ({
  ...fresh(),
  ring: (id) => set((st) => ({ ringingId: id, rung: st.rung.includes(id) ? st.rung : [...st.rung, id] })),
  stopRinging: () => set({ ringingId: null }),
  unring: (id) => set((st) => ({ rung: st.rung.filter((r) => r !== id) })),
  setSettings: (p) => set((st) => ({ settings: { ...st.settings, ...p } })),
  setSosSent: (v) => set({ sosSent: v }),
  reset: () => set(fresh()),
}));
