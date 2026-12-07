import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { homeFor } from '../../app/AppGate';
import { Avatar, Icon, Page, PageHeader, Section } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { startOpenAs } from '../../store/authStore';
import type { MeResponse } from '../../types';
import { Notice } from '../caregiver/caregiver-ui';

type Overview = { patients: number; caregivers: number; healthWorkers: number; admins: number; openAlerts: number; criticalAlerts: number; devices: number };
type Person = { id: string; name: string | null; email: string | null; phone: string | null };
type AdminPatient = {
  id: string;
  displayName: string;
  fullName: string | null;
  age: number | null;
  place: string | null;
  language: string;
  caregivers: (Person & { relation: string | null; isOwner: boolean })[];
  healthWorkers: (Person & { relation: string | null })[];
  phones: number;
  phoneOnline: boolean;
  openAlerts: number;
  criticalAlerts: number;
};
type AccountRole = 'CAREGIVER' | 'HEALTH_WORKER' | 'ADMIN';
type AdminUser = Person & {
  role: AccountRole;
  createdAt: string;
  lastLoginAt: string | null;
  patients: { id: string; displayName: string; relation: string | null; isOwner: boolean }[];
};
type OpenResult = { token: string; me: MeResponse };

const ROLE_LABEL: Record<AccountRole | 'PATIENT', string> = { CAREGIVER: 'Caregiver', HEALTH_WORKER: 'Health worker', ADMIN: 'Admin', PATIENT: 'Patient' };
const who = (p: Person) => p.name ?? p.email ?? p.phone ?? 'Unnamed';
const contact = (p: Person) => [p.email, p.phone].filter(Boolean).join(' · ');
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never');

const useOverview = () => useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api.get<Overview>('/admin/overview'), refetchInterval: 30_000 });
const usePatients = () => useQuery({ queryKey: ['admin', 'patients'], queryFn: () => api.get<AdminPatient[]>('/admin/patients'), refetchInterval: 60_000 });
const useUsers = (role: AccountRole) =>
  useQuery({ queryKey: ['admin', 'users', role], queryFn: () => api.get<AdminUser[]>(`/admin/users?role=${role}`) });

/** Ask the API for a session as this account, then reload into their home screen with the "Back to admin" bar. */
const openAsUser = async (u: AdminUser) => {
  const r = await api.post<OpenResult>(`/admin/users/${encodeURIComponent(u.id)}/open`);
  startOpenAs({ token: r.token, name: who(u), role: ROLE_LABEL[u.role], kind: 'user' }, homeFor(r.me.role));
};
const openAsPatient = async (p: AdminPatient) => {
  const r = await api.post<OpenResult>(`/admin/patients/${encodeURIComponent(p.id)}/open`);
  startOpenAs({ token: r.token, name: p.displayName, role: 'Patient', kind: 'patient' }, '/patient');
};

const Stat = ({ label, value, to, tone }: { label: string; value: number | undefined; to?: string; tone?: 'warn' | 'crit' }) => {
  const body = (
    <>
      <span className="text-sm font-semibold text-ohara-muted">{label}</span>
      <span className={`text-3xl font-extrabold tracking-tight ${tone === 'crit' && value ? 'text-ohara-cri-ink' : tone === 'warn' && value ? 'text-ohara-amb-ink' : ''}`}>
        {value ?? '…'}
      </span>
    </>
  );
  const cls = 'card flex flex-col gap-1 p-5 no-underline text-ohara-ink';
  return to ? (
    <Link to={to} className={`${cls} transition-shadow hover:shadow-lg`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
};

const Search = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) => (
  <label className="relative block w-full sm:w-72">
    <Icon.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ohara-muted" />
    <input className="input !min-h-[40px] !rounded-lg !pl-9 text-sm" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
  </label>
);

const OpenButton = ({ onOpen, label = 'Open as' }: { onOpen: () => Promise<void>; label?: string }) => {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={busy}
        className="btn-primary !min-h-[36px] whitespace-nowrap !px-3 !text-sm"
        onClick={() => {
          setBusy(true);
          setErr(null);
          onOpen().catch((e) => {
            setErr(errorMessage(e));
            setBusy(false);
          });
        }}
      >
        <Icon.Arrow className="h-4 w-4" /> {busy ? 'Opening…' : label}
      </button>
      {err && <span className="text-xs text-ohara-cri-ink">{err}</span>}
    </span>
  );
};

const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-sm text-ohara-muted">{children}</p>;

/** Admin home: counts, plus where to go next. */
export const AdminOverview = () => {
  const { data } = useOverview();
  return (
    <Page>
      <PageHeader eyebrow="Admin" title="Overview" lead="Every account and patient in OHARA. Open any of them to see and do exactly what they can." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Patients" value={data?.patients} to="/admin/patients" />
        <Stat label="Caregivers" value={data?.caregivers} to="/admin/caregivers" />
        <Stat label="Health workers" value={data?.healthWorkers} to="/admin/health-workers" />
        <Stat label="Admins" value={data?.admins} to="/admin/admins" />
        <Stat label="Open alerts" value={data?.openAlerts} tone="warn" />
        <Stat label="Critical alerts" value={data?.criticalAlerts} tone="crit" />
        <Stat label="Paired phones" value={data?.devices} />
      </div>
      <Section title="How “Open as” works">
        <ul className="flex flex-col gap-2 text-sm text-ohara-muted">
          <li>• “Open as” signs you in as that person (or as the patient's phone) for up to 2 hours, in this tab only.</li>
          <li>• You see their screens and can do everything they can. Every “Open as” is written to the audit log.</li>
          <li>• The bar at the bottom shows who you are viewing as. “Back to admin” (or Sign out) returns you here.</li>
        </ul>
      </Section>
    </Page>
  );
};

/** Every patient, with their care team, phone and alerts. */
export const AdminPatients = () => {
  const { data = [], isPending, error } = usePatients();
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return data;
    return data.filter((p) => [p.displayName, p.fullName, p.place, ...p.caregivers.map(who)].some((v) => v?.toLowerCase().includes(t)));
  }, [data, q]);
  return (
    <Page wide>
      <PageHeader eyebrow="Admin" title="Patients" lead="Open the elder's screen, or their detailed analysis." actions={<Search value={q} onChange={setQ} placeholder="Search patients or caregivers" />} />
      {error && <p className="text-sm text-ohara-cri-ink">{errorMessage(error)}</p>}
      <ul className="flex flex-col gap-3">
        {rows.map((p) => (
          <li key={p.id} className="card flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <Avatar name={p.displayName} hue="teal" />
              <div className="min-w-0">
                <p className="truncate text-lg font-bold">
                  {p.displayName}
                  {p.fullName && p.fullName !== p.displayName ? <span className="font-normal text-ohara-muted"> · {p.fullName}</span> : null}
                </p>
                <p className="truncate text-sm text-ohara-muted">{[p.age ? `${p.age} years` : null, p.place, p.language].filter(Boolean).join(' · ')}</p>
                <p className="mt-1 truncate text-sm">
                  <span className="text-ohara-muted">Caregivers: </span>
                  {p.caregivers.length ? p.caregivers.map((c) => `${who(c)}${c.isOwner ? ' (owner)' : ''}`).join(', ') : 'none'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`chip ${p.phoneOnline ? 'bg-ohara-tea-soft text-ohara-tea-ink' : 'bg-ohara-sunken text-ohara-muted'}`}>
                {p.phones ? (p.phoneOnline ? 'Phone online' : 'Phone offline') : 'No phone'}
              </span>
              {p.openAlerts > 0 && (
                <span className={`chip ${p.criticalAlerts ? 'bg-ohara-cri-soft text-ohara-cri-ink' : 'bg-ohara-amb-soft text-ohara-amb-ink'}`}>
                  {p.openAlerts} alert{p.openAlerts === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-start gap-2 lg:justify-end">
              <Link to={`/admin/analysis/${p.id}`} className="btn-secondary !min-h-[36px] whitespace-nowrap !px-3 !text-sm no-underline">
                <Icon.Chart className="h-4 w-4" /> Detailed analysis
              </Link>
              <OpenButton onOpen={() => openAsPatient(p)} label="Open elder screen" />
            </div>
          </li>
        ))}
        {!isPending && !rows.length && <Empty>No patients found.</Empty>}
        {isPending && <Empty>Loading…</Empty>}
      </ul>
    </Page>
  );
};

/** Accounts of one role: open as them, or change their role. */
export const AdminUsers = ({ role }: { role: AccountRole }) => {
  const { data = [], isPending, error } = useUsers(role);
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return data;
    return data.filter((u) => [u.name, u.email, u.phone, ...u.patients.map((p) => p.displayName)].some((v) => v?.toLowerCase().includes(t)));
  }, [data, q]);

  const changeRole = async (u: AdminUser, next: AccountRole) => {
    if (next === u.role) return;
    if (!window.confirm(`Change ${who(u)} from ${ROLE_LABEL[u.role]} to ${ROLE_LABEL[next]}? They will need to sign in again.`)) return;
    setErr(null);
    try {
      await api.patch(`/admin/users/${encodeURIComponent(u.id)}/role`, { role: next });
      await qc.invalidateQueries({ queryKey: ['admin'] });
      setMsg(`${who(u)} is now ${ROLE_LABEL[next]}`);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };

  const title = { CAREGIVER: 'Caregivers', HEALTH_WORKER: 'Health workers', ADMIN: 'Admins' }[role];
  const lead = {
    CAREGIVER: 'Family members. Open as one to see their dashboard and manage their patient.',
    HEALTH_WORKER: 'Doctors and ASHA workers. Open as one to see their patient list.',
    ADMIN: 'Accounts with full access to OHARA.',
  }[role];

  return (
    <Page wide>
      <PageHeader eyebrow="Admin" title={title} lead={lead} actions={<Search value={q} onChange={setQ} placeholder="Search name, email or patient" />} />
      {(error || err) && <p className="text-sm text-ohara-cri-ink">{errorMessage(error ?? err)}</p>}
      <ul className="flex flex-col gap-3">
        {rows.map((u) => (
          <li key={u.id} className="card flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <Avatar name={who(u)} hue={role === 'HEALTH_WORKER' ? 'sky' : role === 'ADMIN' ? 'amber' : 'violet'} />
              <div className="min-w-0">
                <p className="truncate text-lg font-bold">{who(u)}</p>
                <p className="truncate text-sm text-ohara-muted">{contact(u) || 'No contact'}</p>
                <p className="mt-1 text-sm">
                  <span className="text-ohara-muted">{u.patients.length ? 'Patients: ' : 'No patients yet'}</span>
                  {u.patients.map((p) => `${p.displayName}${p.relation ? ` (${p.relation})` : ''}`).join(', ')}
                </p>
                <p className="mt-1 text-xs text-ohara-muted">Joined {when(u.createdAt)} · Last sign-in {when(u.lastLoginAt)}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-start gap-2 lg:justify-end">
              <label className="flex items-center gap-2 text-sm">
                <span className="text-ohara-muted">Role</span>
                <select className="input !min-h-[36px] !w-auto !rounded-lg !py-1 text-sm" value={u.role} onChange={(e) => void changeRole(u, e.target.value as AccountRole)}>
                  {(['CAREGIVER', 'HEALTH_WORKER', 'ADMIN'] as const).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
              {role !== 'ADMIN' && <OpenButton onOpen={() => openAsUser(u)} />}
            </div>
          </li>
        ))}
        {!isPending && !rows.length && <Empty>No accounts found.</Empty>}
        {isPending && <Empty>Loading…</Empty>}
      </ul>
      <Notice text={msg} onDone={() => setMsg(null)} />
    </Page>
  );
};
