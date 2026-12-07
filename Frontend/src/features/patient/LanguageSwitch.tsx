import { useState } from 'react';
import { updatePatientSettings } from '../../lib/live';
import { stopSpeaking } from '../../lib/voice';
import { LANG_NAME, useUiStore, type Lang } from '../../store/uiStore';

/** Each language written in its own script, so anyone can find theirs. */
const OPTIONS: [Lang, string][] = [
  ['as', 'অসমীয়া'],
  ['hi', 'हिन्दी'],
  ['en', 'English'],
];

/** One tap switches every elder screen (and the voice) to another language; saved for this patient. */
export const LanguageSwitch = () => {
  const lang = useUiStore((s) => s.settings.lang);
  const set = useUiStore((s) => s.setSettings);
  const [busy, setBusy] = useState(false);
  const choose = async (next: Lang) => {
    if (next === lang || busy) return;
    stopSpeaking();
    const before = lang;
    set({ lang: next });
    setBusy(true);
    try {
      await updatePatientSettings({ language: LANG_NAME[next] });
    } catch {
      set({ lang: before });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="radiogroup" aria-label="Language / ভাষা / भाषा" className="inline-flex rounded-pill bg-white/10 p-1">
      {OPTIONS.map(([code, label]) => (
        <button
          key={code}
          type="button"
          role="radio"
          aria-checked={lang === code}
          onClick={() => void choose(code)}
          className={`rounded-pill px-3 py-1.5 text-base font-semibold transition-colors ${lang === code ? 'bg-white text-ohara-night' : 'text-white/80 hover:text-white'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
};
