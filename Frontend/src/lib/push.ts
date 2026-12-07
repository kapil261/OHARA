import { api } from './api';

/**
 * Web Push: the backend sends reminders, alerts and "ring now" to this browser.
 * The service worker (public/sw.js) shows them; the server's VAPID public key comes from GET /push/public-key.
 */

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const pushPermission = (): NotificationPermission | 'unsupported' => (pushSupported() ? Notification.permission : 'unsupported');

const toKey = (base64: string) => {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Register the service worker. Never throws: without it the in-app alarm still works, only closed-app pushes do not. */
export const registerServiceWorker = (): Promise<ServiceWorkerRegistration | undefined> =>
  pushSupported()
    ? navigator.serviceWorker.register('/sw.js').catch((e: unknown) => {
        console.warn('[ohara] service worker not registered', e);
        return undefined;
      })
    : Promise.resolve(undefined);

/**
 * Ask for permission (only when the user taps a button) and register this browser with the backend.
 * Resolves to a short status the screen can show.
 */
export async function enablePush(): Promise<'on' | 'denied' | 'unsupported' | 'not-configured'> {
  if (!pushSupported()) return 'unsupported';
  const { enabled, publicKey } = await api.get<{ enabled: boolean; publicKey: string | null }>('/push/public-key');
  if (!enabled || !publicKey) return 'not-configured';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';
  const reg = (await registerServiceWorker())!;
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) }));
  await api.post('/push/subscribe', sub.toJSON());
  return 'on';
}

/** Re-register silently when permission was already granted (e.g. after signing in on this browser again). */
export async function resumePush(): Promise<void> {
  if (pushPermission() !== 'granted') return;
  try {
    await enablePush();
  } catch {
    /* offline or push not configured: try again next time */
  }
}

export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

/** Messages the service worker forwards from a push while a page is open (used to ring a reminder full-screen). */
export function onPushMessage(fn: (msg: { title: string; body: string; data: Record<string, unknown> }) => void): () => void {
  if (!pushSupported()) return () => {};
  const handler = (e: MessageEvent) => {
    if (e.data?.type === 'ohara-push') fn(e.data);
  };
  navigator.serviceWorker.addEventListener('message', handler);
  return () => navigator.serviceWorker.removeEventListener('message', handler);
}
