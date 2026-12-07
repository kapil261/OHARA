import { useState, type ReactNode } from 'react';
import { Icon, Section } from '../../components/ui';
import { LANG_LABEL } from '../../i18n/strings';
import { PATIENT, sayPt, usePt } from '../../i18n/patient';
import { canSpeak, voiceRoute } from '../../lib/voice';
import { errorMessage } from '../../lib/api';
import { updatePatientSettings } from '../../lib/live';
import { enablePush, pushPermission } from '../../lib/push';
import { useAuthStore } from '../../store/authStore';
import { LANG_NAME, useUiStore, type Lang, type Settings } from '../../store/uiStore';

/** A row of big pill choices — one tap, no dropdowns (easier for elders). */
const Choice = <T extends string>({ value, options, onChange, label }: { value: T; options: [T, ReactNode][]; onChange: (v: T) => void; label: string }) => (
  <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
    {options.map(([v, text]) => (
      <button
        key={v}
        type="button"
        role="radio"
        aria-checked={value === v}
        onClick={() => onChange(v)}
        className={`btn ${value === v ? 'bg-ohara-ind text-white' : 'border border-ohara-line-strong bg-ohara-surface text-ohara-ink hover:bg-ohara-sunken'}`}
      >
        {value === v && <Icon.Check className="h-5 w-5" />}
        {text}
      </button>
    ))}
  </div>
);

const Row = ({ title, hint, children }: { title: string; hint: string; children: ReactNode }) => (
  <div className="flex flex-col gap-3 border-t border-ohara-line py-5 first:border-t-0 first:pt-0 last:pb-0">
    <div>
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="text-base text-ohara-muted">{hint}</p>
    </div>
    {children}
  </div>
);

/**
 * Language, text size and voice — used by the patient and by the caregiver on the patient's behalf.
 * Every change is saved on the server (PATCH /patients/:id/settings); the screen shows it straight away.
 */
export const SettingsPanel = ({ forName }: { forName?: string }) => {
  const settings = useUiStore((s) => s.settings);
  const set = useUiStore((s) => s.setSettings);
  const isDevice = useAuthStore((s) => s.isDevice);
  const [error, setError] = useState<string | null>(null);
  const [push, setPush] = useState(pushPermission());
  // The elder sees their own language; the caregiver's copy of this panel stays in English.
  const elderWords = usePt();
  const p = isDevice ? elderWords : PATIENT.en;
  const route = voiceRoute(settings.lang);
  const update = async (patch: Partial<Settings>) => {
    const before = settings;
    set(patch);
    setError(null);
    try {
      await updatePatientSettings({
        ...(patch.lang ? { language: LANG_NAME[patch.lang] } : {}),
        ...(patch.textSize ? { textSize: patch.textSize } : {}),
        ...(patch.voiceOn !== undefined ? { voiceOn: patch.voiceOn } : {}),
        ...(patch.voiceRate ? { voiceRate: patch.voiceRate } : {}),
      });
    } catch (e) {
      set(before);
      setError(errorMessage(e, p.saveFailed));
    }
  };

  return (
    <Section>
      <Row title={p.language} hint={forName ? `The words on ${forName}'s screens, and the voice.` : p.languageHint}>
        <Choice<Lang> label={p.language} value={settings.lang} onChange={(lang) => void update({ lang })} options={(Object.keys(LANG_LABEL) as Lang[]).map((l) => [l, LANG_LABEL[l]])} />
      </Row>
      <Row title={p.textSize} hint={p.textSizeHint}>
        <Choice
          label={p.textSize}
          value={settings.textSize}
          onChange={(textSize) => void update({ textSize })}
          options={[
            ['large', p.large],
            ['xl', <span key="xl" className="text-[1.15em]">{p.xl}</span>],
          ]}
        />
      </Row>
      <Row title={p.voice} hint={canSpeak() ? p.voiceHint : p.cannotSpeak}>
        <Choice
          label={p.voice}
          value={settings.voiceOn ? 'on' : 'off'}
          onChange={(v) => void update({ voiceOn: v === 'on' })}
          options={[
            ['on', p.on],
            ['off', p.off],
          ]}
        />
        <Choice
          label={p.voice}
          value={settings.voiceRate}
          onChange={(voiceRate) => void update({ voiceRate })}
          options={[
            ['slow', p.slow],
            ['normal', p.normal],
          ]}
        />
        <div>
          <button type="button" className="btn-ghost !px-0" onClick={() => sayPt((s) => s.trySpeech, { force: true })}>
            <Icon.Speaker className="h-6 w-6" /> {p.tryVoice}
          </button>
        </div>
        {!isDevice && settings.lang !== 'en' && route !== 'native' && (
          <p className="text-sm text-ohara-muted">
            {route === 'bhashini'
              ? `This device has no ${LANG_NAME[settings.lang]} voice, so OHARA speaks ${LANG_NAME[settings.lang]} from the server (Bhashini, or the built-in open-source voice).`
              : route === 'bengali'
                ? 'This device has no Assamese voice and Bhashini is not set up, so a Bengali voice reads the Assamese text (same script, close sound). Add Bhashini keys on the server for a true Assamese voice.'
                : `This device has no ${LANG_NAME[settings.lang]} voice and Bhashini is not set up, so spoken lines fall back to English. Add Bhashini keys on the server (BHASHINI_USER_ID, BHASHINI_API_KEY) for ${LANG_NAME[settings.lang]} speech.`}
          </p>
        )}
      </Row>
      {isDevice && (
        <Row title={p.notifications} hint={p.notificationsHint}>
          <div>
            <button
              type="button"
              className="btn-secondary"
              disabled={push === 'granted' || push === 'unsupported'}
              onClick={async () => {
                const r = await enablePush().catch(() => 'unsupported' as const);
                setPush(pushPermission());
                if (r === 'not-configured') setError(p.notifNotConfigured);
              }}
            >
              <Icon.Bell className="h-6 w-6" /> {push === 'granted' ? p.notifOn : push === 'unsupported' ? p.notifUnsupported : p.notifTurnOn}
            </button>
          </div>
        </Row>
      )}
      {error && <p className="pt-3 text-base text-ohara-cri-ink">{error}</p>}
    </Section>
  );
};
