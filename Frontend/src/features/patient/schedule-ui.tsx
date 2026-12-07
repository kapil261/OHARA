import { Icon } from '../../components/ui';
import { PATIENT, usePt } from '../../i18n/patient';
import { useAuthStore } from '../../store/authStore';
import type { ScheduleItem, ScheduleKind, ScheduleStatus } from '../../lib/models';

export const KIND: Record<ScheduleKind, { icon: (p: { className?: string }) => JSX.Element; tint: string }> = {
  medicine: { icon: Icon.Pill, tint: 'bg-ohara-ind-soft text-ohara-ind-ink' },
  water: { icon: Icon.Water, tint: 'bg-ohara-sky text-ohara-sky-ink' },
  meal: { icon: Icon.Meal, tint: 'bg-ohara-amb-soft text-ohara-amb-ink' },
  walk: { icon: Icon.Walk, tint: 'bg-ohara-tea-soft text-ohara-tea-ink' },
};

export const KindBadge = ({ kind, size = 'md' }: { kind: ScheduleKind; size?: 'md' | 'lg' }) => {
  const K = KIND[kind];
  return (
    <span className={`grid shrink-0 place-items-center rounded-pill ${K.tint} ${size === 'lg' ? 'h-16 w-16' : 'h-12 w-12'}`}>
      <K.icon className={size === 'lg' ? 'h-8 w-8' : 'h-6 w-6'} />
    </span>
  );
};

// A late reminder is "still to do" in warm amber for the elder, never a red "missed".
const STATUS_CLS: Record<ScheduleStatus, string> = {
  done: 'bg-ohara-tea-soft text-ohara-tea-ink',
  next: 'bg-ohara-lime text-ohara-night',
  later: 'bg-ohara-sunken text-ohara-muted',
  snoozed: 'bg-ohara-amb-soft text-ohara-amb-ink',
  missed: 'bg-ohara-amb-soft text-ohara-amb-ink',
};

/** On the elder's screen: their language and gentle words. For the care team: plain English, "Missed" in red. */
export const StatusChip = ({ status }: { status: ScheduleStatus }) => {
  const elder = useAuthStore((s) => s.isDevice);
  const p = usePt();
  const label = elder ? p.status[status] : status === 'missed' ? 'Missed' : PATIENT.en.status[status];
  const cls = !elder && status === 'missed' ? 'bg-ohara-cri-soft text-ohara-cri-ink' : STATUS_CLS[status];
  return (
    <span className={`chip shrink-0 ${cls}`}>
      {status === 'done' && <Icon.Leaf className="h-4 w-4" />}
      {label}
    </span>
  );
};

/** The reminder to show as "now": the earliest one that is late or snoozed and not done, else the next one. */
export const nextItem = (items: ScheduleItem[]) =>
  items.find((s) => s.status === 'missed' || s.status === 'snoozed') ?? items.find((s) => s.status === 'next') ?? null;
