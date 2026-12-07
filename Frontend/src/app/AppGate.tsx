import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { isApiError } from '../lib/api';
import { useMe } from '../lib/queries';
import { FullPageLoader, Door } from '../components/ui';
import { endOpenAs, useAuthStore } from '../store/authStore';
import { settingsFromPatient, useUiStore } from '../store/uiStore';

export const ONBOARDING_PATH = '/onboarding';
const LOGIN_PATH = '/login';
const PATIENT_PATH = '/patient';
const CAREGIVER_PATH = '/caregiver';
const HEALTH_WORKER_PATH = '/healthworker';
const ADMIN_PATH = '/admin';

const isUnder = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

const HOME_PATH = (role: string) => {
  switch (role) {
    case 'PATIENT':
      return PATIENT_PATH;
    case 'CAREGIVER':
      return CAREGIVER_PATH;
    case 'HEALTH_WORKER':
      return HEALTH_WORKER_PATH;
    case 'ADMIN':
      return ADMIN_PATH;
    default:
      return LOGIN_PATH;
  }
};

/**
 * Loads /api/me and routes on what the server says — the Hawkr pattern, adapted for OHARA's three roles.
 *  - Signed out → /login.
 *  - Signed in, onboarding incomplete → /onboarding.
 *  - PATIENT → /patient/* (full-screen, voice-first).
 *  - CAREGIVER → /caregiver/* (dashboard shell).
 *  - HEALTH_WORKER → /healthworker/* (dashboard shell).
 */
export const homeFor = HOME_PATH;

export const AppGate = () => {
  const location = useLocation();
  const me = useMe(true);
  const setAuth = useAuthStore((s) => s.setAuth);

  useEffect(() => {
    if (!me.data) return;
    setAuth(me.data, useAuthStore.getState().token ?? '');
    // Display settings are owned by the server; mirror them for the voice and text size.
    useUiStore.getState().setSettings(settingsFromPatient(me.data.patient));
  }, [me.data, setAuth]);

  if (me.isPending) return <FullPageLoader />;

  if (me.isError) {
    const err = me.error;
    if (isApiError(err) && (err.code === 'UNAUTHENTICATED' || err.status === 401)) {
      // An admin's "Open as" session ran out: go back to the admin's own session.
      if (useAuthStore.getState().openAs) {
        endOpenAs();
        return <FullPageLoader />;
      }
      // A phone that was unpaired by the family: forget its token so it can be paired again.
      if (useAuthStore.getState().isDevice) useAuthStore.getState().clearAuth();
      const next = location.pathname + location.search;
      const query = next === '/' ? '' : `?next=${encodeURIComponent(next)}`;
      return <Navigate to={`${LOGIN_PATH}${query}`} replace />;
    }
    return (
      <Door>
        <h1>We couldn't load your account</h1>
        <p className="text-ohara-muted">{err?.message}</p>
        <a href="/login" className="btn-primary no-underline">Back to sign in</a>
      </Door>
    );
  }

  const { pathname } = location;
  const onPatient = isUnder(pathname, PATIENT_PATH);
  const onCaregiver = isUnder(pathname, CAREGIVER_PATH);
  const onHealthWorker = isUnder(pathname, HEALTH_WORKER_PATH);
  const onAdmin = isUnder(pathname, ADMIN_PATH);
  const onOnboarding = pathname === ONBOARDING_PATH;

  if (!me.data.onboardingCompleted && !onOnboarding) {
    return <Navigate to={ONBOARDING_PATH} replace />;
  }
  if (me.data.onboardingCompleted && onOnboarding && !location.search.includes('pair')) {
    return <Navigate to={HOME_PATH(me.data.role)} replace />;
  }
  if (onOnboarding) return <Outlet context={me.data} />;

  switch (me.data.role) {
    case 'PATIENT':
      if (!onPatient) return <Navigate to={PATIENT_PATH} replace />;
      return <Outlet context={me.data} />;
    case 'CAREGIVER':
      if (!onCaregiver) return <Navigate to={CAREGIVER_PATH} replace />;
      return <Outlet context={me.data} />;
    case 'HEALTH_WORKER':
      if (!onHealthWorker) return <Navigate to={HEALTH_WORKER_PATH} replace />;
      return <Outlet context={me.data} />;
    case 'ADMIN':
      if (!onAdmin) return <Navigate to={ADMIN_PATH} replace />;
      return <Outlet context={me.data} />;
    default:
      return <Navigate to={LOGIN_PATH} replace />;
  }
};

/** "/" and unknown addresses: signed-in users go to their own home screen (AppGate sends everyone else to /login). */
export const HomeRedirect = () => {
  const me = useOutletContext<import('../types').MeResponse | undefined>();
  return <Navigate to={me ? HOME_PATH(me.role) : LOGIN_PATH} replace />;
};

/** The /api/me payload for pages rendered inside AppGate. */
export const useGateMe = () => useOutletContext<import('../types').MeResponse>();