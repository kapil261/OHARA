import { useEffect, useRef, useState } from 'react';
import { FamilyPhoto, Icon, TreeLines } from '../../components/ui';
import { STRINGS, useT } from '../../i18n/strings';
import { ALARM, clearSnooze, dueToRing, minutesLate, snoozeLocally } from '../../lib/alarm';
import { cachedSchedule, setStatus, snoozeReminder, useFamily, useSchedule } from '../../lib/data';
import { fmtTime } from '../../lib/models';
import { chime, playClip, stopSpeaking, unlockAudioOnFirstTouch } from '../../lib/voice';
import { useUiStore } from '../../store/uiStore';
import { KindBadge } from './schedule-ui';

/** Show a system notification too when OHARA is open but not in front (another tab, screen off). */
async function notifyInBackground(title: string, body: string, id: string) {
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body, tag: `rem-${id}`, requireInteraction: true, data: { url: '/patient', reminderId: id } };
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch {
    /* notifications are a bonus; the full-screen alarm is the real thing */
  }
}

/**
 * The alarm clock. Every 15 s it looks for a reminder that is due and not done (see lib/alarm.ts)
 * and rings it full-screen. It reads the schedule already fetched from the API, so it also works offline.
 */
const checkAlarm = () => {
  const { ringingId, ring } = useUiStore.getState();
  if (ringingId) return;
  const due = dueToRing(cachedSchedule());
  if (due) ring(due.id);
};

export const useReminderClock = () => {
  // As soon as the schedule arrives (opening the app, after a refresh), not only on the next tick.
  const { schedule } = useSchedule();
  useEffect(checkAlarm, [schedule]);
  useEffect(() => {
    unlockAudioOnFirstTouch();
    const check = checkAlarm;
    check();
    const t = window.setInterval(check, 15_000);
    // Coming back to the tab or waking the screen: check at once instead of waiting.
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
};

/**
 * Full-screen reminder: the family member whose voice it is, the reminder said aloud in the patient's
 * language, and two big answers. It keeps ringing (bell + voice) every 5 minutes until Done.
 * No countdown, no flashing, no siren.
 */
export const ReminderRinging = () => {
  const ringingId = useUiStore((s) => s.ringingId);
  const { schedule } = useSchedule();
  const item = schedule.find((x) => x.id === ringingId) ?? null;
  const { family } = useFamily();
  const stopRinging = useUiStore((s) => s.stopRinging);
  const t = useT();
  const who = item ? family.find((f) => f.name === item.voice) : undefined;
  const [note, setNote] = useState<string | null>(null);
  const busy = useRef(false);

  const late = item ? minutesLate(item) : 0;
  // On time: the friendly reminder. Already late: plainer words that it is still waiting.
  const lateNow = late >= ALARM.REPEAT_MIN;
  const message = item ? (lateNow ? t.stillWaiting(item.title) : t.reminderSpeech(who?.name ?? null, item.title, item.detail)) : '';
  const en = item ? (lateNow ? STRINGS.en.stillWaiting(item.title) : STRINGS.en.reminderSpeech(who?.name ?? null, item.title, item.detail)) : '';
  // The family's own recorded message for this reminder, when they made one.
  const clip = item?.voiceClipUrl;
  const latest = useRef({ clip, message, en });
  latest.current = { clip, message, en };

  // Ring now (bell, then say it twice), and again every REPEAT minutes while nobody answers.
  useEffect(() => {
    if (!item) return;
    setNote(null);
    let cancelled = false;
    let timer = 0;
    const wait = (ms: number) => new Promise((r) => (timer = window.setTimeout(r, ms)));
    const round = async () => {
      if (cancelled) return;
      void notifyInBackground(item.title, item.detail || item.title, item.id);
      await chime(2);
      for (let i = 0; i < 2 && !cancelled; i++) {
        const { clip: c, message: m, en: e } = latest.current;
        await playClip(c, m, { en: e, force: true });
        if (i === 0 && !cancelled) await wait(5000);
      }
      if (!cancelled) timer = window.setTimeout(() => void round(), ALARM.REPEAT_MIN * 60_000);
    };
    void round();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stopSpeaking();
    };
  }, [ringingId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!item) return null;

  const done = () => {
    if (busy.current) return;
    busy.current = true;
    stopSpeaking();
    clearSnooze(item.id);
    stopRinging();
    void setStatus(item.id, 'done').finally(() => (busy.current = false));
  };

  const later = async () => {
    if (busy.current) return;
    busy.current = true;
    stopSpeaking();
    const r = await snoozeReminder(item.id);
    busy.current = false;
    if (r === 'limit') {
      // Snoozed too many times: keep ringing and say so plainly.
      setNote(t.doItNow);
      void playClip(undefined, t.doItNow, { en: STRINGS.en.doItNow, force: true });
      return;
    }
    snoozeLocally(item.id);
    stopRinging();
  };

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="ring-title" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ohara-night/80 p-4 backdrop-blur-sm" data-size="elder">
      <div className="relative w-full max-w-2xl animate-rise overflow-hidden rounded-2xl bg-ohara-bg shadow-lift">
        <div className="relative flex flex-col items-center gap-5 bg-ohara-ind px-6 pb-8 pt-10 text-center text-white">
          <TreeLines className="absolute inset-0 h-full w-full text-white/10" />
          {who ? (
            <FamilyPhoto m={who} className="relative h-36 w-36 rounded-pill ring-8 ring-white/20" letter="text-6xl" />
          ) : (
            <span className="relative grid h-36 w-36 place-items-center rounded-pill bg-white/15">
              <Icon.Bell className="h-16 w-16" />
            </span>
          )}
          <div className="relative">
            <p className="text-lg text-white/80">
              {who ? t.remindingYou(who.name) : t.reminder} · {fmtTime(item.time)}
              {late >= 1 && <span className="ml-2 rounded-pill bg-white/15 px-3 py-0.5 text-base">{t.dueAgo(late)}</span>}
            </p>
            <h2 id="ring-title" className="mt-1 text-4xl font-extrabold tracking-tight">
              {item.title}
            </h2>
          </div>
        </div>

        <div className="flex flex-col gap-6 p-6 sm:p-8">
          <div className="flex items-center gap-4 rounded-xl bg-ohara-surface p-4">
            <KindBadge kind={item.kind} size="lg" />
            <p className="flex-1 text-xl font-semibold">{item.detail || item.title}</p>
            <button type="button" className="btn-secondary px-5" onClick={() => void playClip(clip, message, { force: true, en })} aria-label={t.sayAgain}>
              <Icon.Speaker className="h-7 w-7" />
            </button>
          </div>
          {item.photoUrl && (
            // A photo of the actual tablet or bottle: easier than reading a name.
            <img src={item.photoUrl} alt={item.title} className="mx-auto max-h-48 rounded-xl object-contain shadow-card" />
          )}
          {note && (
            <p role="status" className="rounded-xl bg-ohara-amb-soft p-4 text-center text-ohara-amb-ink text-xl font-bold">
              {note}
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <button type="button" className="btn-primary !min-h-[96px] text-3xl" onClick={done} autoFocus>
              <Icon.Check className="h-10 w-10" /> {t.done}
            </button>
            <button type="button" className="btn-secondary !min-h-[96px] text-2xl" onClick={() => void later()}>
              <Icon.Clock className="h-9 w-9" /> {t.inFiveMin}
            </button>
          </div>
          <p className="text-center text-base text-ohara-muted">{t.ringsAgain}</p>
        </div>
      </div>
    </div>
  );
};
