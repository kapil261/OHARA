import { create } from 'zustand';
import type { MeResponse, Permission, Role } from '../types';

/**
 * Who is signed in. Caregivers keep their short-lived JWT in memory only (the refresh token is an httpOnly cookie).
 * A paired elder's phone has no login, so its long-lived device token is kept in localStorage.
 */
const DEVICE_KEY = 'ohara.deviceToken';
/** An admin's "Open as" session (another user or a patient). Kept per tab, so the admin's own session is untouched. */
const OPEN_AS_KEY = 'ohara.openAs';

export type OpenAs = { token: string; name: string; role: string; kind: 'user' | 'patient' };

export const readOpenAs = (): OpenAs | null => {
  try {
    const raw = sessionStorage.getItem(OPEN_AS_KEY);
    return raw ? (JSON.parse(raw) as OpenAs) : null;
  } catch {
    return null;
  }
};

/** Start viewing as someone else; the page reloads into their home screen. */
export const startOpenAs = (o: OpenAs, home: string) => {
  try {
    sessionStorage.setItem(OPEN_AS_KEY, JSON.stringify(o));
  } catch {
    /* storage blocked: nothing to do */
  }
  window.location.assign(home);
};

/** Back to the admin's own session (the refresh cookie still belongs to the admin). */
export const endOpenAs = () => {
  try {
    sessionStorage.removeItem(OPEN_AS_KEY);
  } catch {
    /* ignore */
  }
  window.location.assign('/admin');
};

const storedDeviceToken = (): string | null => {
  try {
    return localStorage.getItem(DEVICE_KEY);
  } catch {
    return null;
  }
};

interface AuthState {
  token: string | null;
  /** Set while an admin is viewing as another account. */
  openAs: OpenAs | null;
  /** True when the token is a paired-device token (the elder's phone). */
  isDevice: boolean;
  role: Role | null;
  patientId: string | null;
  actingPatientId: string | null;
  permissions: Permission[];
  onboardingCompleted: boolean;

  setAuth: (me: MeResponse, token: string) => void;
  /** Store a device token after pairing; it survives reloads. */
  setDeviceAuth: (me: MeResponse, token: string) => void;
  setPatientContext: (patientId: string) => void;
  hasPermission: (p: Permission) => boolean;
  clearAuth: () => void;
}

const initialOpenAs = readOpenAs();
const initialDevice = initialOpenAs ? null : storedDeviceToken();

export const useAuthStore = create<AuthState>((set, get) => ({
  token: initialOpenAs?.token ?? initialDevice,
  openAs: initialOpenAs,
  // An "Open as patient" session behaves like the elder's phone (no refresh cookie).
  isDevice: initialOpenAs ? initialOpenAs.kind === 'patient' : Boolean(initialDevice),
  role: null,
  patientId: null,
  actingPatientId: null,
  permissions: [],
  onboardingCompleted: false,

  setAuth: (me, token) =>
    set({
      token: token || get().token,
      role: me.role,
      patientId: me.patientId,
      actingPatientId: me.actingPatientId ?? null,
      permissions: me.permissions,
      onboardingCompleted: me.onboardingCompleted,
    }),
  setDeviceAuth: (me, token) => {
    try {
      localStorage.setItem(DEVICE_KEY, token);
    } catch {
      /* private mode: the pairing lasts until the tab closes */
    }
    set({ isDevice: true });
    get().setAuth(me, token);
  },
  setPatientContext: (patientId) => set({ patientId, actingPatientId: patientId }),
  hasPermission: (p) => get().permissions.includes(p),
  clearAuth: () => {
    try {
      localStorage.removeItem(DEVICE_KEY);
    } catch {
      /* ignore */
    }
    set({ token: null, isDevice: false, role: null, patientId: null, actingPatientId: null, permissions: [], onboardingCompleted: false });
  },
}));
