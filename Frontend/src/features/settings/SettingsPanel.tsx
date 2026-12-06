import { useState, type ReactNode } from 'react';
import { Icon, Section } from '../../components/ui';
import { LANG_LABEL } from '../../i18n/strings';
import { canSpeak, speak } from '../../lib/voice';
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
  const update = async (p: Partial<Settings>) => {
    const before = settings;
    set(p);
    setError(null);
    try {
      await updatePatientSettings({
        ...(p.lang ? { language: LANG_NAME[p.lang] } : {}),
        ...(p.textSize ? { textSize: p.textSize } : {}),
        ...(p.voiceOn !== undefined ? { voiceOn: p.voiceOn } : {}),
        ...(p.voiceRate ? { voiceRate: p.voiceRate } : {}),
      });
    } catch (e) {
      set(before);
      setError(errorMessage(e, 'Could not save. Please try again.'));
    }
  };

  return (
    <Section>
      <Row title="Language" hint={`The words on ${forName ? `${forName}'s` : 'your'} home screen and menu, and the voice.`}>
        <Choice<Lang> label="Language" value={settings.lang} onChange={(lang) => void update({ lang })} options={(Object.keys(LANG_LABEL) as Lang[]).map((l) => [l, LANG_LABEL[l]])} />
      </Row>
      <Row title="Text size" hint="Make everything bigger and easier to read.">
        <Choice
          label="Text size"
          value={settings.textSize}
          onChange={(textSize) => void update({ textSize })}
          options={[
            ['large', 'Large'],
            ['xl', <span key="xl" className="text-[1.15em]">Extra large</span>],
          ]}
        />
      </Row>
      <Row title="Voice" hint={canSpeak() ? 'OHARA reads reminders, games and family greetings aloud.' : 'This browser cannot speak aloud.'}>
        <Choice
          label="Voice on or off"
          value={settings.voiceOn ? 'on' : 'off'}
          onChange={(v) => void update({ voiceOn: v === 'on' })}
          options={[
            ['on', 'On'],
            ['off', 'Off'],
          ]}
        />
        <Choice
          label="Voice speed"
          value={settings.voiceRate}
          onChange={(voiceRate) => void update({ voiceRate })}
          options={[
            ['slow', 'Slow'],
            ['normal', 'Normal'],
          ]}
        />
        <div>
          <button type="button" className="btn-ghost !px-0" onClick={() => speak('Hello. This is how I will sound.', { force: true })}>
            <Icon.Speaker className="h-6 w-6" /> Try the voice
          </button>
        </div>
      </Row>
      {isDevice && (
        <Row title="Reminders on this phone" hint="Let OHARA ring reminders even when the app is closed.">
          <div>
            <button
              type="button"
              className="btn-secondary"
              disabled={push === 'granted' || push === 'unsupported'}
              onClick={async () => {
                const r = await enablePush().catch(() => 'unsupported' as const);
                setPush(pushPermission());
                if (r === 'not-configured') setError('Notifications are not set up on the server yet.');
              }}
            >
              <Icon.Bell className="h-6 w-6" /> {push === 'granted' ? 'Notifications are on' : push === 'unsupported' ? 'This phone cannot show notifications' : 'Turn on notifications'}
            </button>
          </div>
        </Row>
      )}
      {error && <p className="pt-3 text-base text-ohara-cri-ink">{error}</p>}
    </Section>
  );
};
