import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Outlet, useOutletContext } from 'react-router-dom';
import { AppShell } from '../../components/AppShell';
import { Icon, Page, PageHeader, Section } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { mutate } from '../../lib/data';
import { useFeatures } from '../../lib/live';
import type { MeResponse } from '../../types';
import { Notice } from '../caregiver/caregiver-ui';

/** Admin: overview, every patient and account (with "Open as"), culture packs and server status. */
export const AdminLayout = () => {
  const me = useOutletContext<MeResponse>();
  return (
    <AppShell
      user={{ name: me.displayName ?? 'Admin', role: 'Admin', hue: 'teal' }}
      nav={[
        { to: '/admin', label: 'Overview', icon: <Icon.Grid />, end: true },
        { to: '/admin/patients', label: 'Patients', icon: <Icon.Heart /> },
        { to: '/admin/caregivers', label: 'Caregivers', icon: <Icon.Users /> },
        { to: '/admin/health-workers', label: 'Health workers', icon: <Icon.Shield /> },
        { to: '/admin/admins', label: 'Admins', icon: <Icon.Gear /> },
        { to: '/admin/content', label: 'Culture packs', icon: <Icon.Leaf /> },
        { to: '/admin/system', label: 'System', icon: <Icon.Wifi /> },
      ]}
    >
      <Outlet context={me} />
    </AppShell>
  );
};

type AudioCheck = { items: number; complete: number; missingByLanguage: Record<string, number> };
type Pack = { id: string; region: string; name: string; languages: string[]; status: string; version: number; publishedAt: string | null; audioCheck?: AudioCheck };
type Item = { id: string; category: string; label: string; imageUrl?: string; missingAudio: string[] };

const usePacks = () =>
  useQuery({ queryKey: ['packs'], queryFn: () => api.get<Pack[]>('/content/packs') });

const PackItems = ({ pack }: { pack: Pack }) => {
  const q = useQuery({ queryKey: ['packs', pack.id, 'items'], queryFn: () => api.get<{ items: Item[] }>(`/content/packs/${pack.id}/items`) });
  const [form, setForm] = useState({ category: 'object', label: '' });
  const [error, setError] = useState<string | null>(null);
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await mutate(() => api.post(`/content/packs/${pack.id}/items`, { category: form.category, label: form.label.trim() }), 'packs');
      setForm({ ...form, label: '' });
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const remove = (id: string) => mutate(() => api.delete(`/content/items/${id}`), 'packs').catch((e) => setError(errorMessage(e)));
  const items = q.data?.items ?? [];
  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-ohara-line pt-4">
      {q.isPending ? (
        <p className="text-sm text-ohara-muted">Loading items…</p>
      ) : !items.length ? (
        <p className="text-sm text-ohara-muted">No items yet.</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 border-t border-ohara-line py-2 text-sm first:border-t-0">
              <span className="chip bg-ohara-sunken text-ohara-muted">{i.category}</span>
              <span className="flex-1 font-semibold">{i.label}</span>
              {i.missingAudio.length ? <span className="text-xs text-ohara-amb-ink">needs audio: {i.missingAudio.join(', ')}</span> : <span className="text-xs text-ohara-tea-ink">audio ready</span>}
              <button type="button" className="btn-ghost !min-h-[30px] !px-2" aria-label={`Delete ${i.label}`} onClick={() => void remove(i.id)}>
                <Icon.Trash className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <select className="input !min-h-[38px] !w-auto !rounded-lg text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          {['object', 'sound', 'food', 'festival', 'routine'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input className="input !min-h-[38px] !rounded-lg flex-1 text-sm" placeholder="Label, e.g. Gamosa" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} required maxLength={80} />
        <button type="submit" className="btn-secondary !min-h-[38px] !text-sm">
          <Icon.Plus className="h-4 w-4" /> Add item
        </button>
      </form>
      {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
    </div>
  );
};

export const AdminContent = () => {
  const { data: packs = [], isPending } = usePacks();
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ region: '', name: '', languages: 'as,en' });
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await mutate(
        () =>
          api.post('/content/packs', {
            region: form.region.trim().toLowerCase(),
            name: form.name.trim(),
            languages: form.languages.split(',').map((l) => l.trim().toLowerCase()).filter(Boolean),
          }),
        'packs',
      );
      setCreating(false);
      setForm({ region: '', name: '', languages: 'as,en' });
      setMsg('Pack created');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const publish = async (p: Pack, force = false) => {
    setError(null);
    try {
      await mutate(() => api.post(`/content/packs/${p.id}/publish${force ? '?force=true' : ''}`), 'packs');
      setMsg(`${p.name} published`);
    } catch (err) {
      const m = errorMessage(err);
      if (!force && m.includes('missing audio') && window.confirm(`${m}\n\nPublish anyway?`)) return publish(p, true);
      setError(m);
    }
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Content"
        title="Culture packs"
        lead="Regional objects, sounds, foods and festivals used in the games. Phones download the latest published version."
        actions={
          !creating && (
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              <Icon.Plus className="h-5 w-5" /> New pack
            </button>
          )
        }
      />
      {creating && (
        <form onSubmit={create} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1.5 text-sm font-semibold">
            Region slug
            <input className="input !rounded-lg" placeholder="assam" value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} required />
          </label>
          <label className="flex flex-1 flex-col gap-1.5 text-sm font-semibold">
            Name
            <input className="input !rounded-lg" placeholder="Assam" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </label>
          <label className="flex flex-1 flex-col gap-1.5 text-sm font-semibold">
            Languages
            <input className="input !rounded-lg" placeholder="as,en" value={form.languages} onChange={(e) => setForm({ ...form, languages: e.target.value })} required />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary">Create</button>
            <button type="button" className="btn-ghost" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <p className="text-sm text-ohara-cri-ink">{error}</p>}
      {isPending ? (
        <p className="text-ohara-muted">Loading…</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {packs.map((p) => (
            <li key={p.id} className="card p-5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold">{p.name}</p>
                  <p className="text-sm text-ohara-muted">
                    {p.region} · {p.languages.join(', ')} · {p.status} · v{p.version}
                    {p.audioCheck ? ` · ${p.audioCheck.complete}/${p.audioCheck.items} items with all audio` : ''}
                  </p>
                </div>
                <button type="button" className="btn-secondary !min-h-[36px] !text-sm" onClick={() => setOpen(open === p.id ? null : p.id)}>
                  {open === p.id ? 'Hide items' : 'Items'}
                </button>
                <button type="button" className="btn-primary !min-h-[36px] !text-sm" onClick={() => void publish(p)}>
                  Publish v{p.version + 1}
                </button>
              </div>
              {open === p.id && <PackItems pack={p} />}
            </li>
          ))}
          {!packs.length && <p className="text-ohara-muted">No packs yet.</p>}
        </ul>
      )}
      <Notice text={msg} onDone={() => setMsg(null)} />
    </Page>
  );
};

/** Which integrations the backend has; the switches live in the backend .env, not here. */
export const AdminSystem = () => {
  const features = useFeatures();
  const health = useQuery({ queryKey: ['health'], queryFn: () => api.get<{ status: string; checks: Record<string, { status: string; ms?: number }> }>('/health'), refetchInterval: 15_000 });
  const rows: [keyof NonNullable<typeof features>, string, string][] = [
    ['smtp', 'Email (SMTP)', 'SMTP_HOST, SMTP_USER, SMTP_PASS'],
    ['sms', 'SMS', 'SMSGATE_USERNAME / SMSGATE_PASSWORD (your Android phone) or MSG91_*'],
    ['push', 'Push notifications', 'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (npm run vapid:keys)'],
    ['cloudinary', 'Photo & voice uploads', 'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET'],
    ['tts', 'Indian-language speech', 'Open-source voices in the AI service (ML_URL), or Bhashini keys'],
    ['bhashini', 'Bhashini (optional)', 'BHASHINI_USER_ID, BHASHINI_API_KEY'],
    ['ml', 'AI service', 'ML_URL, ML_API_KEY'],
  ];
  return (
    <Page>
      <PageHeader eyebrow="System" title="Server status" lead="What the backend is connected to. Set the missing ones in the backend .env and restart it." />
      <Section title={`Health: ${health.data?.status ?? '…'}`}>
        <ul className="flex flex-col">
          {Object.entries(health.data?.checks ?? {}).map(([k, v]) => (
            <li key={k} className="flex justify-between border-t border-ohara-line py-2 text-sm first:border-t-0">
              <span className="font-semibold capitalize">{k}</span>
              <span className={v.status === 'ok' ? 'text-ohara-tea-ink' : 'text-ohara-amb-ink'}>
                {v.status}
                {v.ms !== undefined ? ` · ${v.ms} ms` : ''}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Integrations">
        <ul className="flex flex-col">
          {rows.map(([key, label, env]) => (
            <li key={key} className="flex flex-wrap items-center gap-3 border-t border-ohara-line py-3 first:border-t-0">
              <span className={`h-2.5 w-2.5 rounded-pill ${features?.[key] ? 'bg-ohara-tea' : 'bg-ohara-line-strong'}`} />
              <span className="w-48 font-semibold">{label}</span>
              <span className="flex-1 text-sm text-ohara-muted">{features?.[key] ? 'Connected' : `Not set: ${env}`}</span>
            </li>
          ))}
        </ul>
      </Section>
    </Page>
  );
};
