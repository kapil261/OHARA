import { useQuery } from '@tanstack/react-query';
import { api, isApiError, queries, refreshSession } from './api';
import { useAuthStore } from '../store/authStore';
import type { MeResponse } from '../types';

/** The single source of truth for who the user is. Drives all routing in AppGate. */
export function useMe(enabled = true) {
  return useQuery({
    enabled,
    queryKey: queries.me,
    queryFn: async () => {
      // After a reload the access token (kept in memory only) is gone: swap the refresh cookie first
      // instead of sending a request that is sure to fail with 401.
      if (!useAuthStore.getState().token) await refreshSession();
      return api.get<MeResponse>('/me');
    },
    // Re-read regularly so changes made by the care team (settings, patient details) reach every screen.
    refetchInterval: 60_000,
    retry: (count, error) => count < 2 && !(isApiError(error) && error.status >= 400 && error.status < 500),
  });
}