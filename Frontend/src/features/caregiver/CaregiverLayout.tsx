import { useEffect } from 'react';
import { Link, Outlet, useNavigate, useOutletContext } from 'react-router-dom';
import { AppShell } from '../../components/AppShell';
import { Avatar, Icon } from '../../components/ui';
import { deviceOnline, switchPatient, useDevices, usePatientInfo } from '../../lib/live';
import { useAlerts } from '../../lib/data';
import { resumePush } from '../../lib/push';
import type { MeResponse } from '../../types';

/** Caregiver: the Hawkr frame at normal size, with the patient being cared for pinned in the sidebar. */
export const CaregiverLayout = () => {
  const info = usePatientInfo();
  const me = useOutletContext<MeResponse>();
  const navigate = useNavigate();
  const open = useAlerts('open').alerts.length;
  const { devices } = useDevices();
  const online = devices.some(deviceOnline);
  const who = info.displayName || 'Patient';
  const mine = me.patients?.find((p) => p.id === me.patientId);
  const others = (me.patients ?? []).filter((p) => p.id !== me.patientId);

  // Keep this browser registered for alert notifications if the caregiver turned them on before.
  useEffect(() => {
    void resumePush();
  }, []);

  return (
    <AppShell
      user={{ name: me.displayName ?? 'Caregiver', role: `Caregiver · ${mine?.isOwner ? 'Owner' : 'Team member'}`, hue: 'violet' }}
      nav={[
        { to: '/caregiver', label: 'Overview', icon: <Icon.Grid />, end: true },
        { to: '/caregiver/schedule', label: 'Schedule', icon: <Icon.Clock /> },
        { to: '/caregiver/family', label: 'Family album', icon: <Icon.Family /> },
        { to: '/caregiver/alerts', label: 'Alerts', icon: <Icon.Bell />, badge: open },
        { to: '/caregiver/sensors', label: 'Sensors', icon: <Icon.Wifi /> },
        { to: '/caregiver/insights', label: 'Care insights', icon: <Icon.Chart /> },
        { to: '/caregiver/analysis', label: 'Detailed analysis', icon: <Icon.Brain /> },
        { to: '/caregiver/report', label: 'Weekly report', icon: <Icon.Printer /> },
        { to: '/caregiver/team', label: 'Care team', icon: <Icon.Users /> },
        { to: '/caregiver/settings', label: `${who}'s settings`, icon: <Icon.Gear /> },
      ]}
      sidebarFoot={
        <div className="flex flex-col gap-2">
          <Link to="/caregiver" className="flex items-center gap-3 rounded-xl border border-white/10 p-3 text-white no-underline hover:bg-ohara-night-2">
            <Avatar name={info.fullName || who} hue="amber" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-white/60">Caring for</p>
              <p className="truncate text-sm font-semibold">{info.fullName || who}</p>
            </div>
            <span className={`h-2.5 w-2.5 rounded-pill ${online ? 'bg-ohara-lime' : 'bg-white/30'}`} title={online ? 'Phone online' : devices.length ? 'Phone offline' : 'No phone paired'} />
          </Link>
          {others.length > 0 && (
            <label className="flex flex-col gap-1 px-1 text-xs text-white/60">
              Switch to
              <select
                className="rounded-lg border border-white/10 bg-ohara-night-2 px-2 py-1.5 text-sm text-white"
                value=""
                onChange={async (e) => {
                  if (!e.target.value) return;
                  await switchPatient(e.target.value);
                  navigate('/caregiver');
                }}
              >
                <option value="">Choose…</option>
                {others.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      }
    >
      <Outlet context={me} />
    </AppShell>
  );
};
