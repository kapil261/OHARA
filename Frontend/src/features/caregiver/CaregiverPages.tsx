import { useEffect, useState, type FormEvent } from 'react';
import { DetailedAnalysisButton } from '../analysis/AnalysisDashboard';
import { Link, useNavigate } from 'react-router-dom';
import { Avatar, Icon, Page, PageHeader, Section } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { useGames, useSchedule } from '../../lib/data';
import {
  createPairingCode,
  deviceOnline,
  inviteMember,
  patientLine,
  removeMember,
  unpairDevice,
  updateMember,
  useDevices,
  usePatientInfo,
  useProgress,
  useTeam,
  type Invite,
  type TeamMember,
} from '../../lib/live';
import { useMe } from '../../lib/queries';
import { fmtTime } from '../../lib/models';
import { useAuthStore } from '../../store/authStore';
import type { Permission } from '../../types';
import { KindBadge, StatusChip } from '../patient/schedule-ui';
import { ActivityChart, AlertList, Notice, StatTile, TeamList } from './caregiver-ui';
import { GameHistory, usePatientName } from './CaregiverTools';

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }).toUpperCase();
const relative = (iso: string | null) => {
  if (!iso) return 'Never';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 2) return 'Just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
};

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

export const CaregiverOverview = () => {
  const { schedule } = useSchedule();
  const navigate = useNavigate();
  const info = usePatientInfo();
  const who = usePatientName();
  const progress = useProgress();
  const { games } = useGames();
  const canSchedule = useAuthStore((s) => s.permissions.includes('schedule'));
  const canExport = useAuthStore((s) => s.permissions.includes('export'));

  const meds = schedule.filter((s) => s.kind === 'medicine');
  const medsDone = meds.filter((s) => s.status === 'done').length;
  const medsMissed = meds.filter((s) => s.status === 'missed').length;
  const nextMed = meds.find((s) => s.status === 'next' || s.status === 'later' || s.status === 'snoozed');
  const done = schedule.filter((s) => s.status === 'done').length;
  const today = progress.weekActivity[progress.weekActivity.length - 1]?.minutes ?? 0;
  const last = progress.recentSessions[0];
  const lastGame = last ? games.find((g) => g.id === last.gameId)?.title ?? last.gameId : null;

  return (
    <Page wide>
      <PageHeader
        eyebrow="Caring for"
        title={info.fullName || '…'}
        lead={patientLine(info)}
        actions={
          <>
            {canExport && (
              <button type="button" className="btn-secondary" onClick={() => navigate('/caregiver/report')}>
                <Icon.Download className="h-5 w-5" /> Weekly report
              </button>
            )}
            {canSchedule && (
              <button type="button" className="btn-primary" onClick={() => navigate('/caregiver/schedule?new=1')}>
                <Icon.Plus className="h-5 w-5" /> Add reminder
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatTile
          delay={40}
          icon={<Icon.Pill />}
          tint="bg-ohara-ind-soft text-ohara-ind-ink"
          label="Medicines today"
          value={meds.length ? `${medsDone} of ${meds.length}` : '—'}
          note={!meds.length ? 'No medicine reminders' : medsMissed ? `${medsMissed} missed` : nextMed ? `${nextMed.title} at ${fmtTime(nextMed.time)}` : 'All taken today'}
        />
        <StatTile delay={80} icon={<Icon.Chart />} tint="bg-ohara-lime-soft text-ohara-lime-ink" label="Active today" value={`${today} min`} note={`Usual is ${progress.activityBaseline} min`} />
        <StatTile
          delay={120}
          icon={<Icon.Clock />}
          tint="bg-ohara-sky text-ohara-sky-ink"
          label="Last game"
          value={last ? timeOf(last.completedAt) : '—'}
          note={last ? `${lastGame} · ${relative(last.completedAt)}` : 'No games yet'}
        />
        <StatTile
          delay={160}
          icon={<Icon.Leaf />}
          tint="bg-ohara-rose-soft text-ohara-rose-ink"
          label="This week"
          value={progress.adherence === null ? '—' : `${Math.round(progress.adherence * 100)}%`}
          note={`Reminders done · ${done}/${schedule.length} today`}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Section className="xl:col-span-2" delay={200} title="This week" action={<DetailedAnalysisButton to="/caregiver/analysis" />}>
          <p className="-mt-2 mb-3 text-sm text-ohara-muted">Compared with {who}'s own usual.</p>
          <ActivityChart />
        </Section>
        <Section
          delay={240}
          title="Open alerts"
          action={
            <Link to="/caregiver/alerts" className="inline-flex items-center gap-1 text-sm font-semibold text-ohara-ind-ink no-underline hover:underline">
              All <Icon.Chevron className="h-4 w-4" />
            </Link>
          }
        >
          <AlertList limit={3} filter="open" />
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Section
          className="xl:col-span-2"
          delay={280}
          title="Today's schedule"
          action={
            <Link to="/caregiver/schedule" className="inline-flex items-center gap-1 text-sm font-semibold text-ohara-ind-ink no-underline hover:underline">
              {canSchedule ? 'Edit' : 'Open'} <Icon.Chevron className="h-4 w-4" />
            </Link>
          }
        >
          {!schedule.length ? (
            <p className="py-4 text-sm text-ohara-muted">No reminders today.</p>
          ) : (
            <ol className="flex flex-col">
              {schedule.map((s) => (
                <li key={s.id} className="flex items-center gap-4 border-t border-ohara-line py-3 first:border-t-0">
                  <span className="w-20 shrink-0 text-sm font-semibold text-ohara-muted">{fmtTime(s.time)}</span>
                  <KindBadge kind={s.kind} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{s.title}</p>
                    <p className="truncate text-sm text-ohara-muted">
                      {s.detail}
                      {s.voice ? ` · voice of ${s.voice}` : ''}
                    </p>
                  </div>
                  <StatusChip status={s.status} />
                </li>
              ))}
            </ol>
          )}
        </Section>
        <Section
          delay={320}
          title="Care team"
          action={
            <Link to="/caregiver/team" className="inline-flex items-center gap-1 text-sm font-semibold text-ohara-ind-ink no-underline hover:underline">
              Manage <Icon.Chevron className="h-4 w-4" />
            </Link>
          }
        >
          <TeamList compact />
        </Section>
      </div>

      <Section delay={360} title="Games played" action={<span className="chip bg-ohara-sunken text-ohara-muted">Only compared with {who}'s own usual</span>}>
        <GameHistory limit={5} />
      </Section>
    </Page>
  );
};

/* ------------------------------------------------------------------ */
/* Alerts                                                              */
/* ------------------------------------------------------------------ */

export const CaregiverAlerts = () => {
  const [filter, setFilter] = useState<'open' | 'acknowledged' | 'resolved' | 'all'>('open');
  const who = usePatientName();
  const tabs = [
    ['open', 'Open'],
    ['acknowledged', 'Seen'],
    ['resolved', 'Resolved'],
    ['all', 'All'],
  ] as const;
  return (
    <Page>
      <PageHeader eyebrow="Alerts" title="What needs you" lead={`Missed reminders, SOS and changes from ${who}'s own usual. Acknowledge to let the team know you've seen it; resolve it with a note when it's handled.`} />
      <div className="flex flex-wrap gap-2" role="tablist">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={filter === k}
            onClick={() => setFilter(k)}
            className={`rounded-pill px-4 py-2 text-sm font-semibold transition-colors ${filter === k ? 'bg-ohara-night text-white' : 'bg-ohara-surface text-ohara-muted hover:text-ohara-ink'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <Section>
        <AlertList filter={filter} />
      </Section>
    </Page>
  );
};

/* ------------------------------------------------------------------ */
/* Care team: invite, permissions, remove; pair / unpair the elder's phone */
/* ------------------------------------------------------------------ */

const PERMS: [Permission, string][] = [
  ['view', 'See everything'],
  ['schedule', 'Change reminders & settings'],
  ['upload', 'Add photos & family'],
  ['export', 'Download reports'],
  ['delete', 'Delete data'],
  ['manage_team', 'Manage the team'],
];

const PermPicker = ({ value, onChange }: { value: Permission[]; onChange: (p: Permission[]) => void }) => (
  <div className="flex flex-wrap gap-2">
    {PERMS.map(([p, label]) => {
      const on = value.includes(p);
      return (
        <button
          key={p}
          type="button"
          aria-pressed={on}
          disabled={p === 'view'}
          onClick={() => onChange(on ? value.filter((x) => x !== p) : [...value, p])}
          className={`chip !py-1.5 ${on ? 'bg-ohara-ind text-white' : 'bg-ohara-sunken text-ohara-muted hover:text-ohara-ink'}`}
        >
          {on && <Icon.Check className="h-3.5 w-3.5" />} {label}
        </button>
      );
    })}
  </div>
);

const InviteForm = ({ onClose }: { onClose: (msg?: string) => void }) => {
  const [by, setBy] = useState<'email' | 'phone'>('email');
  const [form, setForm] = useState({ contact: '', name: '', relation: '' });
  const [role, setRole] = useState<Invite['role']>('CAREGIVER');
  const [perms, setPerms] = useState<Permission[]>(['view']);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await inviteMember({
        ...(by === 'email' ? { email: form.contact.trim() } : { phone: form.contact.trim() }),
        name: form.name.trim() || undefined,
        relation: form.relation.trim() || undefined,
        role,
        permissions: perms,
      });
      onClose(by === 'email' ? `Invite emailed to ${form.contact.trim()}` : `Invite texted to ${form.contact.trim()}`);
    } catch (err) {
      setError(errorMessage(err, 'Could not send the invite'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="card flex animate-rise flex-col gap-4 p-5 sm:p-6">
      <h2 className="text-lg font-bold">Invite someone</h2>
      <div className="flex gap-2">
        {(['email', 'phone'] as const).map((b) => (
          <button key={b} type="button" onClick={() => setBy(b)} className={`chip !py-1.5 ${by === b ? 'bg-ohara-night text-white' : 'bg-ohara-sunken text-ohara-muted'}`}>
            {b === 'email' ? 'By email' : 'By mobile number'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {by === 'email' ? 'Email' : 'Mobile number'}
          <input
            className="input !rounded-lg"
            type={by === 'email' ? 'email' : 'tel'}
            value={form.contact}
            onChange={(e) => setForm({ ...form, contact: e.target.value })}
            placeholder={by === 'email' ? 'name@example.com' : '98765 43210'}
            required
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Name
          <input className="input !rounded-lg" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Optional" maxLength={80} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Relation
          <input className="input !rounded-lg" value={form.relation} onChange={(e) => setForm({ ...form, relation: e.target.value })} placeholder="e.g. Son, Doctor" maxLength={80} />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-semibold sm:max-w-xs">
        Role
        <select className="input !rounded-lg" value={role} onChange={(e) => setRole(e.target.value as Invite['role'])}>
          <option value="CAREGIVER">Family / caregiver</option>
          <option value="HEALTH_WORKER">Health worker (doctor, ASHA)</option>
        </select>
      </label>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">What they can do</span>
        <PermPicker value={perms} onChange={setPerms} />
      </div>
      {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
      <div className="flex gap-3">
        <button type="submit" className="btn-primary" disabled={saving}>
          <Icon.Check className="h-5 w-5" /> {saving ? 'Sending…' : 'Send invite'}
        </button>
        <button type="button" className="btn-ghost" onClick={() => onClose()}>
          Cancel
        </button>
      </div>
    </form>
  );
};

const MemberCard = ({ m, canManage, isMe, onMsg }: { m: TeamMember; canManage: boolean; isMe: boolean; onMsg: (s: string) => void }) => {
  const [editing, setEditing] = useState(false);
  const [perms, setPerms] = useState<Permission[]>(m.permissions);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const save = async () => {
    setError(null);
    try {
      await updateMember(m.id, { permissions: perms });
      setEditing(false);
      onMsg(`Updated ${m.name}`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const remove = async () => {
    setError(null);
    try {
      await removeMember(m.id);
      if (isMe) navigate('/login', { replace: true });
      else onMsg(`${m.name} was removed`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <li className="card flex flex-col gap-3 p-5">
      <div className="flex items-center gap-3">
        <Avatar name={m.name} hue={m.hue} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {m.name} {isMe && <span className="text-xs font-normal text-ohara-muted">(you)</span>}
          </p>
          <p className="truncate text-sm text-ohara-muted">{m.role}</p>
          <p className="truncate text-xs text-ohara-muted">{[m.email, m.phone].filter(Boolean).join(' · ')}</p>
        </div>
        <span className={`chip shrink-0 ${m.isOwner ? 'bg-ohara-night text-white' : 'bg-ohara-sunken text-ohara-muted'}`}>{m.isOwner ? 'Owner' : m.memberRole === 'HEALTH_WORKER' ? 'Health worker' : 'Family'}</span>
      </div>
      {!m.isOwner && (editing ? <PermPicker value={perms} onChange={setPerms} /> : <p className="text-sm text-ohara-muted">{m.access}</p>)}
      {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
      {!m.isOwner && (canManage || isMe) && (
        <div className="flex flex-wrap gap-2">
          {canManage &&
            (editing ? (
              <>
                <button type="button" className="btn-primary !min-h-[34px] !px-3 !text-sm" onClick={save}>
                  Save
                </button>
                <button type="button" className="btn-ghost !min-h-[34px] !px-3 !text-sm" onClick={() => setEditing(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" className="btn-secondary !min-h-[34px] !px-3 !text-sm" onClick={() => setEditing(true)}>
                <Icon.Edit className="h-4 w-4" /> Access
              </button>
            ))}
          {confirm ? (
            <button type="button" className="btn !min-h-[34px] bg-ohara-cri-soft !px-3 !text-sm text-ohara-cri-ink" onClick={remove}>
              {isMe ? 'Leave this team?' : 'Remove?'}
            </button>
          ) : (
            <button type="button" className="btn-ghost !min-h-[34px] !px-3 !text-sm" onClick={() => setConfirm(true)}>
              <Icon.Trash className="h-4 w-4" /> {isMe ? 'Leave' : 'Remove'}
            </button>
          )}
        </div>
      )}
    </li>
  );
};

const PairPhone = ({ canManage, onMsg }: { canManage: boolean; onMsg: (s: string) => void }) => {
  const who = usePatientName();
  const { devices } = useDevices();
  const [code, setCode] = useState<{ code: string; expiresAt: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [code]);
  const left = code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0;

  const newCode = async () => {
    setError(null);
    try {
      const r = await createPairingCode();
      setCode({ code: r.code, expiresAt: new Date(r.expiresAt).getTime() });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Section title={`${who}'s phone`}>
      {devices.length > 0 && (
        <ul className="mb-4 flex flex-col">
          {devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 border-t border-ohara-line py-3 first:border-t-0">
              <span className={`h-2.5 w-2.5 rounded-pill ${deviceOnline(d) ? 'bg-ohara-lime' : 'bg-ohara-line-strong'}`} title={deviceOnline(d) ? 'Online' : 'Offline'} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{d.label ?? 'Phone'}</p>
                <p className="truncate text-xs text-ohara-muted">
                  {[d.model, d.appVersion && `app ${d.appVersion}`].filter(Boolean).join(' · ')} · last seen {relative(d.lastSeenAt)}
                </p>
              </div>
              {canManage &&
                (confirm === d.id ? (
                  <button
                    type="button"
                    className="btn !min-h-[34px] bg-ohara-cri-soft !px-3 !text-sm text-ohara-cri-ink"
                    onClick={async () => {
                      try {
                        await unpairDevice(d.id);
                        onMsg('Phone unpaired');
                      } catch (e) {
                        setError(errorMessage(e));
                      }
                      setConfirm(null);
                    }}
                  >
                    Unpair?
                  </button>
                ) : (
                  <button type="button" className="btn-ghost !min-h-[34px] !px-3 !text-sm" onClick={() => setConfirm(d.id)}>
                    Unpair
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          {code && left > 0 ? (
            <span className="rounded-lg border-2 border-dashed border-ohara-line-strong px-6 py-3 font-mono text-2xl font-bold tracking-[0.3em] text-ohara-ind-ink">{code.code}</span>
          ) : (
            <button type="button" className="btn-secondary" onClick={newCode}>
              <Icon.Phone className="h-5 w-5" /> {devices.length ? 'Pair another phone' : 'Get a pairing code'}
            </button>
          )}
          <p className="text-sm text-ohara-muted">
            {code && left > 0
              ? `On ${who}'s phone, open OHARA, tap “Elder's phone” and type this code. It works once and expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}.`
              : `${who} doesn't need an account: their phone is paired with a one-time code.`}
          </p>
        </div>
      ) : (
        !devices.length && <p className="text-sm text-ohara-muted">No phone paired yet.</p>
      )}
      {error && <p className="mt-2 text-sm text-ohara-cri-ink">{error}</p>}
    </Section>
  );
};

export const CaregiverTeam = () => {
  const team = useTeam();
  const who = usePatientName();
  const { data: me } = useMe(false);
  const canManage = useAuthStore((s) => s.permissions.includes('manage_team'));
  const [inviting, setInviting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Page>
      <PageHeader
        eyebrow="Care team"
        title={`The roots that hold ${who} up`}
        lead="Everyone here gets alerts. Choose what each person can see and change."
        actions={
          canManage &&
          !inviting && (
            <button type="button" className="btn-primary" onClick={() => setInviting(true)}>
              <Icon.Plus className="h-5 w-5" /> Invite someone
            </button>
          )
        }
      />
      {inviting && (
        <InviteForm
          onClose={(m) => {
            setInviting(false);
            if (m) setMsg(m);
          }}
        />
      )}
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {team.map((m) => (
          <MemberCard key={m.id} m={m} canManage={canManage} isMe={m.userId === me?.id} onMsg={setMsg} />
        ))}
      </ul>
      <PairPhone canManage={canManage} onMsg={setMsg} />
      <Notice text={msg} onDone={() => setMsg(null)} />
    </Page>
  );
};
