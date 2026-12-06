/** Shared types and the fixed games catalogue. All user data comes from the API (see lib/data.ts). */

export type ScheduleKind = 'medicine' | 'water' | 'meal' | 'walk';
export type ScheduleStatus = 'done' | 'next' | 'later' | 'snoozed' | 'missed';

export interface ScheduleItem {
  id: string;
  /** 24-hour "HH:MM" so reminders sort and ring on the real clock. */
  time: string;
  title: string;
  detail: string;
  kind: ScheduleKind;
  status: ScheduleStatus;
  voice: string; // whose recorded voice plays it
}

/** "18:00" → "6:00 PM" */
export const fmtTime = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(2000, 0, 1, h, m);
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
};

export type Hue = 'violet' | 'lime' | 'sky' | 'amber' | 'rose' | 'teal';

export interface FamilyMember {
  id: string;
  name: string;
  relation: string;
  place: string;
  hue: Hue;
  memory: string;
  /** Signed photo URL from the API (Cloudinary). */
  photo?: string;
  /** Signed URL of a recorded voice greeting, if the family uploaded one. */
  voice?: string;
}

/** A game as the API describes it for this patient: copy, colour, current level and that level's settings. */
export interface Game {
  id: string;
  title: string;
  trains: string;
  blurb: string;
  minutes: number;
  hue: Hue;
  level: number;
  settings: Record<string, number>;
  playedToday: boolean;
  suggested: boolean;
}

export type AlertLevel = 'urgent' | 'warn' | 'info';
export interface CareAlert {
  id: string;
  level: AlertLevel;
  title: string;
  detail: string;
  time: string;
}

export interface CareTeamMember {
  id: string;
  name: string;
  role: string;
  access: string;
  hue: Hue;
}

export type HwStatus = 'attention' | 'watch' | 'stable';
export interface HwPatient {
  id: string;
  name: string;
  age: number;
  village: string;
  status: HwStatus;
  reason: string;
  lastSeen: string;
  adherence: number; // 0..1 medicine reminders done this week
  trend: number[]; // daily reminder adherence (0..1), last 7 days
  activity: number[]; // minutes of brain games per day, last 7 days
  caregiver: string;
}

