import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { DetailedAnalysisButton } from '../analysis/AnalysisDashboard';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FamilyPhoto, HUE, Icon, Page, PageHeader, Section, TreeMark } from '../../components/ui';
import { api, downloadFile, errorMessage } from '../../lib/api';
import { fmtTime, type FamilyMember, type ScheduleItem, type ScheduleKind } from '../../lib/models';
import {
  addFamily,
  base,
  HUES,
  removeFamily,
  removeReminder,
  updateFamily,
  upsertReminder,
  useAlerts,
  useFamily,
  useGames,
  useSchedule,
  useSessions,
} from '../../lib/data';
import {
  confirmPhone,
  deletePatient,
  patientLine,
  removeMyPhone,
  requestPhoneCode,
  updateMember,
  updateMyName,
  uploadPhoto,
  uploadVoice,
  useAnalysis,
  useFeatures,
  usePatientInfo,
  useProgress,
  useTeam,
} from '../../lib/live';
import { useMe } from '../../lib/queries';
import { enablePush, pushPermission } from '../../lib/push';
import { useAuthStore } from '../../store/authStore';
import { KIND, KindBadge, StatusChip } from '../patient/schedule-ui';
import { SettingsPanel } from '../settings/SettingsPanel';
import { ActivityChart, AlertList, Notice } from './caregiver-ui';

const label = 'flex flex-col gap-1.5 text-sm font-semibold';
const field = 'input !rounded-lg';

/** The patient's short name for headings, from the API. */
export const usePatientName = () => usePatientInfo().displayName || 'your family member';

/* ------------------------------------------------------------------ */
/* Schedule editor                                                     */
/* ------------------------------------------------------------------ */

/** clipUrl: the recording already saved. clip: a new recording (not uploaded yet). removeClip: drop the saved one. */
type Draft = { id?: string; time: string; kind: ScheduleKind; title: string; detail: string; voice: string; clipUrl?: string; clip?: Blob; removeClip?: boolean };
const emptyDraft = (voice: string): Draft => ({ time: '09:00', kind: 'medicine', title: '', detail: '', voice });

const ReminderForm = ({ draft, onCancel, onSave }: { draft: Draft; onCancel: () => void; onSave: (d: Draft) => Promise<void> }) => {
  const { family } = useFamily();
  const who = usePatientName();
  const [d, setD] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setD(draft), [draft]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!d.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...d, title: d.title.trim(), detail: d.detail.trim() });
    } catch (err) {
      setError(errorMessage(err, 'Could not save the reminder'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="card flex animate-rise flex-col gap-4 border-ohara-ind/30 p-5 sm:p-6" aria-label={d.id ? 'Edit reminder' : 'New reminder'}>
      <h2 className="text-lg font-bold">{d.id ? 'Edit reminder' : 'New reminder'}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <label className={label}>
          Time
          <input type="time" className={field} value={d.time} onChange={(e) => setD({ ...d, time: e.target.value })} required />
        </label>
        <label className={label}>
          Type
          <select className={field} value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as ScheduleKind })}>
            <option value="medicine">Medicine</option>
            <option value="water">Water</option>
            <option value="meal">Meal</option>
            <option value="walk">Walk</option>
          </select>
        </label>
        <label className={label}>
          Whose voice
          <select className={field} value={d.voice} onChange={(e) => setD({ ...d, voice: e.target.value })}>
            <option value="">OHARA's voice</option>
            {family.map((f) => (
              <option key={f.id} value={f.name}>
                {f.name} ({f.relation})
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={label}>
        What {who} will see
        <input className={field} placeholder="e.g. Evening medicine" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} required maxLength={40} />
      </label>
      <label className={label}>
        A short note
        <input className={field} placeholder="e.g. One white tablet after dinner" value={d.detail} onChange={(e) => setD({ ...d, detail: e.target.value })} maxLength={80} />
      </label>
      <VoiceMessage draft={d} onChange={(patch) => setD({ ...d, ...patch })} />
      {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary" disabled={saving}>
          <Icon.Check className="h-5 w-5" /> {saving ? 'Saving…' : d.id ? 'Save changes' : 'Add reminder'}
        </button>
        <button type="button" className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
};

const MAX_RECORDING_S = 30;

/**
 * A family member records the reminder in their own voice. It plays on the elder's phone when the reminder
 * rings, before (instead of) the spoken text. Recordings are stored in Cloudinary, so this needs it set up.
 */
const VoiceMessage = ({ draft, onChange }: { draft: Draft; onChange: (patch: Partial<Draft>) => void }) => {
  const features = useFeatures();
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!draft.clip) return setPreviewUrl(null);
    const url = URL.createObjectURL(draft.clip);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [draft.clip]);

  // Stop the microphone if the form closes mid-recording.
  useEffect(() => () => {
    window.clearInterval(timerRef.current);
    if (recRef.current?.state === 'recording') recRef.current.stop();
  }, []);

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const parts: BlobPart[] = [];
      rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        window.clearInterval(timerRef.current);
        setRecording(false);
        const blob = new Blob(parts, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 0) onChange({ clip: blob, removeClip: false });
      };
      recRef.current = rec;
      rec.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setSeconds((n) => {
          if (n + 1 >= MAX_RECORDING_S && rec.state === 'recording') rec.stop();
          return n + 1;
        });
      }, 1000);
    } catch {
      setError('The microphone could not be used. Allow microphone access for this site and try again.');
    }
  };
  const stop = () => recRef.current?.state === 'recording' && recRef.current.stop();

  const canRecord = typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia;
  const savedUrl = draft.removeClip ? undefined : draft.clipUrl;
  const playUrl = previewUrl ?? savedUrl;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-ohara-line p-4">
      <p className="text-sm font-semibold">Recorded message (optional)</p>
      <p className="text-sm text-ohara-muted">
        Record the reminder in your own voice. It plays when the reminder rings; without a recording OHARA reads the reminder aloud.
      </p>
      {features && !features.cloudinary ? (
        <p className="text-sm text-ohara-muted">Recording needs media storage (Cloudinary) set up on the server.</p>
      ) : !canRecord ? (
        <p className="text-sm text-ohara-muted">This browser cannot record audio.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {recording ? (
            <button type="button" className="btn-primary" onClick={stop}>
              <Icon.Check className="h-5 w-5" /> Stop ({MAX_RECORDING_S - seconds}s left)
            </button>
          ) : (
            <button type="button" className="btn-secondary" onClick={start}>
              <Icon.Speaker className="h-5 w-5" /> {playUrl ? 'Record again' : 'Record'}
            </button>
          )}
          {playUrl && !recording && (
            <>
              <audio controls src={playUrl} className="h-10 max-w-full" aria-label="Recorded message" />
              <button type="button" className="btn-ghost" onClick={() => onChange({ clip: undefined, removeClip: true })}>
                Remove
              </button>
            </>
          )}
          {draft.clip && !recording && <span className="text-sm text-ohara-muted">New recording, saved with the reminder.</span>}
        </div>
      )}
      {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
    </div>
  );
};

export const CaregiverSchedule = () => {
  const { schedule, loading } = useSchedule();
  const { family } = useFamily();
  const who = usePatientName();
  const canEdit = useAuthStore((s) => s.permissions.includes('schedule'));
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<Draft | null>(params.get('new') && canEdit ? emptyDraft(family[0]?.name ?? '') : null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const edit = (s: ScheduleItem & { voiceClipUrl?: string }) =>
    setDraft({ id: s.id, time: s.time, kind: s.kind, title: s.title, detail: s.detail, voice: s.voice, clipUrl: s.voiceClipUrl });
  const close = () => {
    setDraft(null);
    if (params.get('new')) setParams({}, { replace: true });
  };

  /** Ask the backend to push this reminder to the elder's phone right now. */
  const ringNow = async (s: ScheduleItem) => {
    try {
      const r = await api.post<{ sent: number; devices: number; pushEnabled: boolean }>(`${base()}/reminders/${encodeURIComponent(s.id)}/ring`);
      setNotice(
        r.sent > 0
          ? `Ringing “${s.title}” on ${who}'s phone.`
          : !r.pushEnabled
            ? 'Push notifications are not set up on the server (VAPID keys), so the phone cannot be rung remotely.'
            : r.devices === 0
              ? `${who}'s phone is not paired yet. Pair it from the Care team page.`
              : `${who}'s phone has notifications turned off. Turn them on in OHARA's settings on that phone.`,
      );
    } catch (e) {
      setNotice(errorMessage(e));
    }
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Schedule"
        title={`${who}'s day`}
        lead={`Reminders ring on ${who}'s phone at these times — even without internet — in the voice you pick.`}
        actions={
          !draft &&
          canEdit && (
            <button type="button" className="btn-primary" onClick={() => setDraft(emptyDraft(family[0]?.name ?? ''))}>
              <Icon.Plus className="h-5 w-5" /> Add reminder
            </button>
          )
        }
      />

      {draft && (
        <ReminderForm
          draft={draft}
          onCancel={close}
          onSave={async ({ clip, clipUrl: _saved, removeClip, ...d }) => {
            const voiceMediaId = clip ? await uploadVoice(clip, { personName: d.voice || undefined, purpose: 'reminder', label: d.title }) : removeClip ? null : undefined;
            await upsertReminder({ ...d, voiceMediaId });
            close();
          }}
        />
      )}

      <Section>
        {loading ? (
          <p className="py-8 text-center text-ohara-muted">Loading…</p>
        ) : schedule.length === 0 ? (
          <p className="py-8 text-center text-ohara-muted">No reminders yet. Add the first one.</p>
        ) : (
          <ol className="flex flex-col">
            {schedule.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-4 border-t border-ohara-line py-4 first:border-t-0 sm:flex-nowrap">
                <span className="w-20 shrink-0 text-sm font-bold">{fmtTime(s.time)}</span>
                <KindBadge kind={s.kind} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.title}</p>
                  <p className="truncate text-sm text-ohara-muted">
                    {s.detail || '—'}
                    {s.voice ? ` · voice of ${s.voice}` : ''}
                  </p>
                </div>
                <StatusChip status={s.status} />
                {canEdit && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" className="btn-ghost !px-3" title={`Ring on ${who}'s phone now`} aria-label={`Ring ${s.title} now`} onClick={() => ringNow(s)}>
                      <Icon.Bell className="h-5 w-5" />
                    </button>
                    <button type="button" className="btn-ghost !px-3" aria-label={`Edit ${s.title}`} onClick={() => edit(s)}>
                      <Icon.Edit className="h-5 w-5" />
                    </button>
                    {confirm === s.id ? (
                      <button
                        type="button"
                        className="btn !min-h-[36px] bg-ohara-cri-soft !px-3 !text-sm text-ohara-cri-ink"
                        onClick={() => {
                          void removeReminder(s.id);
                          setConfirm(null);
                        }}
                      >
                        Delete?
                      </button>
                    ) : (
                      <button type="button" className="btn-ghost !px-3" aria-label={`Delete ${s.title}`} onClick={() => setConfirm(s.id)}>
                        <Icon.Trash className="h-5 w-5" />
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </Section>
      <Notice text={notice} onDone={() => setNotice(null)} />
    </Page>
  );
};

/* ------------------------------------------------------------------ */
/* Family album                                                        */
/* ------------------------------------------------------------------ */

type FamilyForm = { name: string; relation: string; place: string; memory: string };
const blankFamily: FamilyForm = { name: '', relation: '', place: '', memory: '' };

const FamilyEditor = ({ editing, onClose }: { editing: FamilyMember | null; onClose: () => void }) => {
  const { family } = useFamily();
  const features = useFeatures();
  const who = usePatientName();
  const [form, setForm] = useState<FamilyForm>(editing ? { name: editing.name, relation: editing.relation, place: editing.place, memory: editing.memory } : blankFamily);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | undefined>(editing?.photo);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const canUpload = features?.cloudinary ?? false;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.relation.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const photoMediaId = file ? await uploadPhoto(file, { personName: form.name.trim(), purpose: 'family' }) : undefined;
      const input = { ...form, name: form.name.trim(), relation: form.relation.trim(), ...(photoMediaId ? { photoMediaId } : {}) };
      if (editing) await updateFamily(editing.id, input);
      else await addFamily({ ...input, hue: HUES[family.length % HUES.length] });
      onClose();
    } catch (err) {
      setError(errorMessage(err, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="card flex animate-rise flex-col gap-4 p-5 sm:flex-row sm:p-6">
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => canUpload && fileRef.current?.click()}
          disabled={!canUpload}
          className="grid h-36 w-36 place-items-center overflow-hidden rounded-xl border-2 border-dashed border-ohara-line-strong bg-ohara-sunken text-ohara-muted hover:border-ohara-ind disabled:cursor-not-allowed disabled:opacity-60"
          aria-label="Choose a photo"
        >
          {preview ? (
            <img src={preview} alt="Chosen photo" className="h-full w-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-sm font-semibold">
              <Icon.Camera className="h-8 w-8" /> Add photo
            </span>
          )}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setFile(f);
            setPreview(URL.createObjectURL(f));
          }}
        />
        <span className="max-w-[9rem] text-center text-xs text-ohara-muted">{canUpload ? 'Optional' : 'Photo upload needs Cloudinary set up on the server'}</span>
      </div>
      <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
        <label className={label}>
          Name
          <input className={field} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Pallavi" required maxLength={60} />
        </label>
        <label className={label}>
          Relation to {who}
          <input className={field} value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} placeholder="e.g. Niece" required maxLength={40} />
        </label>
        <label className={label}>
          Lives in
          <input className={field} value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} placeholder="e.g. Tezpur" maxLength={60} />
        </label>
        <label className={label}>
          A memory together
          <input className={field} value={form.memory} onChange={(e) => setForm({ ...form, memory: e.target.value })} placeholder="e.g. Cooking pitha at Bihu" maxLength={300} />
        </label>
        {error && <p className="text-sm text-ohara-cri-ink sm:col-span-2">{error}</p>}
        <div className="flex gap-3 sm:col-span-2">
          <button type="submit" className="btn-primary" disabled={saving}>
            <Icon.Check className="h-5 w-5" /> {saving ? 'Saving…' : editing ? 'Save changes' : 'Add to album'}
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
};

export const CaregiverFamily = () => {
  const { family, loading } = useFamily();
  const who = usePatientName();
  const canEdit = useAuthStore((s) => s.permissions.includes('upload'));
  const [editor, setEditor] = useState<{ editing: FamilyMember | null } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  return (
    <Page>
      <PageHeader
        eyebrow="Family album"
        title={`Faces ${who} knows`}
        lead={`Photos here appear on ${who}'s My Family page and in the Who is this? game.`}
        actions={
          !editor &&
          canEdit && (
            <button type="button" className="btn-primary" onClick={() => setEditor({ editing: null })}>
              <Icon.Plus className="h-5 w-5" /> Add family member
            </button>
          )
        }
      />

      {editor && <FamilyEditor key={editor.editing?.id ?? 'new'} editing={editor.editing} onClose={() => setEditor(null)} />}

      {loading ? (
        <p className="text-ohara-muted">Loading…</p>
      ) : !family.length ? (
        <Section>
          <p className="py-6 text-center text-ohara-muted">No one in the album yet. Add at least two people for the Who is this? game.</p>
        </Section>
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {family.map((f) => (
            <li key={f.id} className="card overflow-hidden">
              <FamilyPhoto m={f} letter="text-6xl" className="aspect-[4/3] w-full" />
              <div className="flex items-start gap-2 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{f.name}</p>
                  <span className={`chip mt-1 ${HUE[f.hue].soft}`}>{f.relation}</span>
                  {f.memory && <p className="mt-2 line-clamp-2 text-sm text-ohara-muted">{f.memory}</p>}
                </div>
                {canEdit && (
                  <div className="flex shrink-0 flex-col gap-1">
                    <button type="button" className="btn-ghost !min-h-[32px] !px-2" aria-label={`Edit ${f.name}`} onClick={() => setEditor({ editing: f })}>
                      <Icon.Edit className="h-4 w-4" />
                    </button>
                    {confirm === f.id ? (
                      <button
                        type="button"
                        className="btn !min-h-[32px] bg-ohara-cri-soft !px-2 !text-xs text-ohara-cri-ink"
                        onClick={() => {
                          void removeFamily(f.id);
                          setConfirm(null);
                        }}
                      >
                        Remove?
                      </button>
                    ) : (
                      <button type="button" className="btn-ghost !min-h-[32px] !px-2" aria-label={`Remove ${f.name}`} onClick={() => setConfirm(f.id)}>
                        <Icon.Trash className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
};

/* ------------------------------------------------------------------ */
/* Game history                                                        */
/* ------------------------------------------------------------------ */

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m} min ago`;
  const d = new Date(t);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export const GameHistory = ({ limit }: { limit?: number }) => {
  const { sessions, loading } = useSessions(limit ?? 50);
  const { games } = useGames();
  const who = usePatientName();
  if (loading) return <p className="text-sm text-ohara-muted">Loading…</p>;
  if (!sessions.length) return <p className="py-4 text-sm text-ohara-muted">No games played yet.</p>;
  return (
    <ul className="flex flex-col">
      {sessions.slice(0, limit).map((s) => {
        const g = games.find((x) => x.id === s.gameId);
        return (
          <li key={s.id} className="flex items-center gap-3 border-t border-ohara-line py-3 first:border-t-0">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-pill ${g ? HUE[g.hue].soft : 'bg-ohara-sunken'}`}>
              <Icon.Brain className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">
                {g?.title ?? s.gameId} <span className="text-xs font-normal text-ohara-muted">· level {s.level}</span>
              </p>
              <p className="truncate text-xs text-ohara-muted">
                {ago(s.playedAt)} · {s.rounds} round{s.rounds === 1 ? '' : 's'} · {s.hintsUsed} hint{s.hintsUsed === 1 ? '' : 's'} · ~{Math.max(1, Math.round(s.responseTimeMs / 1000))}s per answer
              </p>
            </div>
            <span className="chip shrink-0 bg-ohara-sunken text-ohara-muted" title={`Answers right on the first try. Compared only with ${who}'s own usual.`}>
              {Math.round(s.accuracy * 100)}% first try
            </span>
          </li>
        );
      })}
    </ul>
  );
};

/* ------------------------------------------------------------------ */
/* Weekly report: computed by the backend, PDF generated by the backend */
/* ------------------------------------------------------------------ */

const DOMAIN_LABEL: Record<string, string> = { memory: 'Memory', attention: 'Attention', recognition: 'Recognition', routine: 'Routine' };
const TREND_LABEL: Record<string, string> = {
  'above baseline': 'Better than usual',
  steady: 'About usual',
  watch: 'Below usual — keep an eye',
  'establishing baseline': 'Still learning the usual',
  'no data': 'Not played this week',
};

export const CaregiverReport = () => {
  const progress = useProgress();
  const { alerts } = useAlerts();
  const info = usePatientInfo();
  const who = usePatientName();
  const canExport = useAuthStore((s) => s.permissions.includes('export'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const week = progress.weekActivity.length
    ? `${progress.weekActivity[0].date} – ${progress.weekActivity[progress.weekActivity.length - 1].date}`
    : 'Last 7 days';
  const avg = Math.round(progress.totalMinutes / Math.max(1, progress.weekActivity.length));

  const pdf = async () => {
    setBusy(true);
    setError(null);
    try {
      await downloadFile(`${base()}/report.pdf`, 'ohara-report.pdf');
    } catch (e) {
      setError(errorMessage(e, 'Could not create the PDF'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to="/caregiver" className="btn-secondary no-underline">
          <Icon.Back className="h-5 w-5" /> Overview
        </Link>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => window.print()}>
            <Icon.Printer className="h-5 w-5" /> Print
          </button>
          {canExport && (
            <button type="button" className="btn-primary" onClick={pdf} disabled={busy}>
              <Icon.Download className="h-5 w-5" /> {busy ? 'Preparing…' : 'Download PDF'}
            </button>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-ohara-cri-ink print:hidden">{error}</p>}

      <article className="card flex flex-col gap-8 p-6 sm:p-10 print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b border-ohara-line pb-6">
          <div>
            <p className="eyebrow">Weekly report · {week}</p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight">{info.fullName}</h1>
            <p className="text-ohara-muted">{patientLine(info)}</p>
          </div>
          <span className="flex items-center gap-2 text-ohara-ind">
            <TreeMark className="h-10 w-10" />
            <span className="text-lg font-black tracking-wide text-ohara-ink">OHARA</span>
          </span>
        </header>

        {progress.loading ? (
          <p className="text-ohara-muted">Loading the report…</p>
        ) : (
          <>
            <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                ['Active this week', `${progress.totalMinutes} min`],
                ['Daily average', `${avg} min`],
                ['Usual level', `${progress.activityBaseline} min/day`],
                ['Reminders done', progress.adherence === null ? '—' : `${progress.remindersDone} of ${progress.remindersDue}`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-ohara-sunken p-4 print:border print:border-ohara-line">
                  <p className="text-xs text-ohara-muted">{k}</p>
                  <p className="mt-1 text-xl font-extrabold">{v}</p>
                </div>
              ))}
            </section>

            <section>
              <h2 className="mb-4 text-lg font-bold">Activity compared with {who}'s own usual</h2>
              <ActivityChart />
            </section>

            {progress.domains.length > 0 && (
              <section>
                <h2 className="mb-2 text-lg font-bold">Brain-game scores vs personal baseline</h2>
                <ul className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                  {progress.domains.map((d) => (
                    <li key={d.domain} className="flex items-center justify-between border-b border-ohara-line py-2.5 text-sm">
                      <span className="font-semibold">{DOMAIN_LABEL[d.domain] ?? d.domain}</span>
                      <span className="text-ohara-muted">
                        {d.score === null ? 'not played' : d.score}
                        {d.baseline !== null ? ` (usual ${d.baseline})` : ''} · {TREND_LABEL[d.trend] ?? d.trend}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <ReportAnalysis />

            {progress.adherenceByDay.length > 0 && (
              <section>
                <h2 className="mb-2 text-lg font-bold">Reminders by day</h2>
                <ul className="grid grid-cols-2 gap-x-8 text-sm sm:grid-cols-4">
                  {progress.adherenceByDay.map((d) => (
                    <li key={d.date} className="flex justify-between border-b border-ohara-line py-2">
                      <span className="font-semibold">{d.day}</span>
                      <span className={d.due && d.done < d.due ? 'text-ohara-amb-ink' : 'text-ohara-muted'}>
                        {d.done}/{d.due}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <section>
                <h2 className="mb-2 text-lg font-bold">Games</h2>
                <GameHistory limit={6} />
              </section>
              <section>
                <h2 className="mb-2 text-lg font-bold">Alerts</h2>
                {!alerts.length ? (
                  <p className="text-sm text-ohara-muted">None.</p>
                ) : (
                  <ul className="flex flex-col text-sm">
                    {alerts.slice(0, 10).map((a) => (
                      <li key={a.id} className="border-b border-ohara-line py-2.5">
                        <span className="font-semibold">{a.title}</span> <span className="text-ohara-muted">· {a.time}</span>
                        <span className={`ml-2 ${a.status === 'open' ? 'text-ohara-amb-ink' : 'text-ohara-tea-ink'}`}>{a.status}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}

        <footer className="border-t border-ohara-line pt-4 text-xs text-ohara-muted">{progress.disclaimer}</footer>
      </article>
    </Page>
  );
};

const GAME_STATUS_LABEL: Record<string, string> = {
  strong: 'Strength',
  steady: 'About usual',
  needs_focus: 'Needs focus',
  establishing: 'Learning the usual',
  not_played: 'Not played',
};

/** The AI care analysis inside the printable weekly report: strengths, weak points, advice and each game. */
const ReportAnalysis = () => {
  const { analysis } = useAnalysis(7);
  if (!analysis?.available) return null;
  const a = analysis;
  return (
    <section className="flex flex-col gap-5 print:break-before-page">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Care analysis</h2>
          <DetailedAnalysisButton to="/caregiver/analysis" className="print:hidden" />
        </div>
        <p className="mt-1 text-ohara-muted">{a.overall.headline}</p>
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div>
          <h3 className="mb-1.5 font-semibold">Strengths</h3>
          <ul className="list-disc pl-5 text-sm">
            {a.strengths.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-1.5 font-semibold">Needs attention</h3>
          <ul className="list-disc pl-5 text-sm">
            {a.weakPoints.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </div>
      <div>
        <h3 className="mb-1.5 font-semibold">What to do</h3>
        <ol className="list-decimal pl-5 text-sm">
          {a.recommendations.map((r, i) => (
            <li key={i}>{r.text}</li>
          ))}
        </ol>
      </div>
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wider text-ohara-muted">
          <tr className="border-b border-ohara-line">
            <th className="py-2 pr-3">Game · ability</th>
            <th className="py-2 pr-3">Right first try</th>
            <th className="py-2 pr-3">Per answer</th>
            <th className="py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {a.games.map((g) => (
            <tr key={g.gameId} className="border-b border-ohara-line">
              <td className="py-2 pr-3">
                <span className="font-semibold">{g.title}</span> <span className="text-ohara-muted">· {g.abilityLabel}</span>
              </td>
              <td className="py-2 pr-3">
                {g.accuracy === null ? '—' : `${Math.round(g.accuracy * 100)}%`}
                {g.usualAccuracy !== null && <span className="text-ohara-muted"> (usual {Math.round(g.usualAccuracy * 100)}%)</span>}
              </td>
              <td className="py-2 pr-3">
                {g.secPerAnswer === null ? '—' : `${g.secPerAnswer}s`}
                {g.usualSecPerAnswer !== null && <span className="text-ohara-muted"> (usual {g.usualSecPerAnswer}s)</span>}
              </td>
              <td className="py-2">{GAME_STATUS_LABEL[g.status] ?? g.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm print:hidden">
        <Link to="/caregiver/insights">See the full care insights</Link> for day-by-day detail and a plan for tomorrow.
      </p>
    </section>
  );
};

/* ------------------------------------------------------------------ */
/* Settings: the elder's phone, my account, notifications, privacy      */
/* ------------------------------------------------------------------ */

const Row = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => (
  <div className="flex flex-col gap-3 border-t border-ohara-line py-5 first:border-t-0 first:pt-0 last:pb-0">
    <div>
      <h3 className="text-base font-bold">{title}</h3>
      {hint && <p className="text-sm text-ohara-muted">{hint}</p>}
    </div>
    {children}
  </div>
);

const MyAccount = () => {
  const { data: me } = useMe(false);
  const features = useFeatures();
  const team = useTeam();
  const mine = team.find((m) => m.userId === me?.id);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [push, setPush] = useState(pushPermission());

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setError(null);
    try {
      await fn();
      setMsg(ok);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Section title="My account">
      <Row title="Name" hint="Shown to the rest of the care team.">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void run(() => updateMyName(name.trim()), 'Name saved');
          }}
        >
          <input className={`${field} max-w-xs`} placeholder={me?.displayName ?? 'Your name'} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <button type="submit" className="btn-secondary" disabled={!name.trim()}>
            Save
          </button>
        </form>
      </Row>

      <Row title="Mobile number" hint={features?.sms ? 'For SMS sign-in and SMS alerts. We text you a code to confirm it.' : 'SMS is not set up on the server yet; you can still save a number for later.'}>
        {me?.phone && !codeSent ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold">{me.phone}</span>
            {me.email && (
              <button type="button" className="btn-ghost !px-2 text-sm" onClick={() => void run(removeMyPhone, 'Number removed')}>
                Remove
              </button>
            )}
          </div>
        ) : !codeSent ? (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await requestPhoneCode(phone.trim());
                setCodeSent(true);
              }, `Code sent to ${phone.trim()}`);
            }}
          >
            <input className={`${field} max-w-xs`} type="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            <button type="submit" className="btn-secondary">
              Send code
            </button>
          </form>
        ) : (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await confirmPhone(phone.trim(), code);
                setCodeSent(false);
                setCode('');
              }, 'Number confirmed');
            }}
          >
            <input className={`${field} max-w-[10rem] text-center tracking-[0.3em]`} inputMode="numeric" maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
            <button type="submit" className="btn-primary" disabled={code.length < 6}>
              Confirm
            </button>
            <button type="button" className="btn-ghost" onClick={() => setCodeSent(false)}>
              Cancel
            </button>
          </form>
        )}
      </Row>

      <Row title="How I get alerts">
        <div className="flex flex-wrap gap-4 text-sm">
          {mine && (
            <>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={mine.notifyEmail} onChange={(e) => void run(() => updateMember(mine.id, { notifyEmail: e.target.checked }), 'Saved')} /> Email
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={mine.notifySms} onChange={(e) => void run(() => updateMember(mine.id, { notifySms: e.target.checked }), 'Saved')} /> SMS
              </label>
            </>
          )}
          <button
            type="button"
            className="btn-secondary !min-h-[34px] !text-sm"
            disabled={push === 'granted' || push === 'unsupported'}
            onClick={() =>
              void run(async () => {
                const r = await enablePush();
                setPush(pushPermission());
                if (r === 'not-configured') throw new Error('Push notifications are not set up on the server (VAPID keys).');
                if (r === 'denied') throw new Error('Notifications are blocked in this browser.');
              }, 'Notifications are on for this browser')
            }
          >
            <Icon.Bell className="h-4 w-4" /> {push === 'granted' ? 'Browser notifications on' : push === 'unsupported' ? 'Browser cannot notify' : 'Turn on browser notifications'}
          </button>
        </div>
      </Row>
      {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
      <Notice text={msg} onDone={() => setMsg(null)} />
    </Section>
  );
};

const Privacy = () => {
  const who = usePatientName();
  const navigate = useNavigate();
  const perms = useAuthStore((s) => s.permissions);
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!perms.includes('export') && !perms.includes('delete')) return null;
  return (
    <Section title="Privacy and data">
      {perms.includes('export') && (
        <Row title="Download all data" hint={`Everything OHARA stores about ${who}, as required by the DPDP Act.`}>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => downloadFile(`${base()}/export`, 'ohara-export.json').catch((e) => setError(errorMessage(e)))}>
              <Icon.Download className="h-5 w-5" /> Data (JSON)
            </button>
            <button type="button" className="btn-secondary" onClick={() => downloadFile(`${base()}/export.pdf`, 'ohara-export.pdf').catch((e) => setError(errorMessage(e)))}>
              <Icon.Download className="h-5 w-5" /> Summary (PDF)
            </button>
          </div>
        </Row>
      )}
      {perms.includes('delete') && (
        <Row title={`Delete ${who}'s data`} hint="Everything is deleted after a 30-day grace period. Until then you can restore it.">
          <div className="flex flex-wrap gap-2">
            <input className={`${field} max-w-xs`} placeholder={`Type ${who} to confirm`} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            <button
              type="button"
              className="btn bg-ohara-cri-soft text-ohara-cri-ink"
              disabled={confirm.trim().toLowerCase() !== who.toLowerCase()}
              onClick={async () => {
                try {
                  await deletePatient();
                  navigate('/login', { replace: true });
                } catch (e) {
                  setError(errorMessage(e));
                }
              }}
            >
              <Icon.Trash className="h-5 w-5" /> Delete
            </button>
          </div>
        </Row>
      )}
      {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
    </Section>
  );
};

export const CaregiverSettings = () => {
  const who = usePatientName();
  const canEdit = useAuthStore((s) => s.permissions.includes('schedule'));
  return (
    <Page>
      <PageHeader eyebrow="Settings" title={`${who}'s phone`} lead={`Change these for ${who} — they are saved on the server and reach ${who}'s phone within a minute.`} />
      {canEdit ? <SettingsPanel forName={who} /> : <Section><p className="text-ohara-muted">You need schedule access to change {who}'s settings.</p></Section>}
      <MyAccount />
      <Privacy />
    </Page>
  );
};

export { AlertList, KIND };
