import { endOpenAs, useAuthStore } from '../store/authStore';

/** Shown on every screen while an admin is viewing as someone else, with the way back. */
export const OpenAsBanner = () => {
  const openAs = useAuthStore((s) => s.openAs);
  if (!openAs) return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-[100] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-pill bg-ohara-night py-2 pl-4 pr-2 text-sm text-white shadow-lg"
    >
      <span className="h-2 w-2 shrink-0 rounded-pill bg-ohara-lime" aria-hidden="true" />
      <span className="min-w-0 truncate">
        Viewing as <b>{openAs.name}</b> <span className="text-white/60">· {openAs.role}</span>
      </span>
      <button type="button" onClick={endOpenAs} className="shrink-0 rounded-pill bg-white px-3 py-1.5 font-semibold text-ohara-night hover:bg-ohara-lime">
        Back to admin
      </button>
    </div>
  );
};
