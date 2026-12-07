import { createAvatar } from '@dicebear/core';
import { notionists } from '@dicebear/collection';
import type { ReactNode } from 'react';
import type { Hue } from '../lib/models';

/**
 * Illustrations generated on the device (no network, no API key):
 *  - portraits: DiceBear "Notionists" (CC0), the same face every time for the same name;
 *  - scenery: hand-drawn SVG of Assam's tea hills, used on game and home screens.
 */

/** Soft background per colour family, so a portrait sits on the same tint as the rest of the card. */
const HUE_BG: Record<Hue, string> = {
  violet: 'e9e4ff',
  lime: 'eef6d8',
  sky: 'ddeffa',
  amber: 'fcefd3',
  rose: 'fde3ea',
  teal: 'd9f1ec',
};

const cache = new Map<string, string>();

/** A data: URI for an illustrated portrait of `seed` (usually the person's name). */
export function portraitUri(seed: string, hue: Hue = 'violet'): string {
  const key = `${seed}|${hue}`;
  let uri = cache.get(key);
  if (!uri) {
    uri = createAvatar(notionists, { seed, backgroundColor: [HUE_BG[hue]], radius: 0 }).toDataUri();
    cache.set(key, uri);
  }
  return uri;
}

/** An illustrated portrait image. */
export const Portrait = ({ seed, hue = 'violet', className = '', alt = '' }: { seed: string; hue?: Hue; className?: string; alt?: string }) => (
  <img src={portraitUri(seed, hue)} alt={alt} className={`object-cover ${className}`} draggable={false} />
);

/** Assam tea hills at sunrise: rolling hills, tea rows, a sun and drifting clouds. Decorative only. */
export const TeaHills = ({ className = '', animated = true }: { className?: string; animated?: boolean }) => (
  <svg viewBox="0 0 800 260" className={className} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="oh-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fdf3da" />
        <stop offset="1" stopColor="#eaf5e4" />
      </linearGradient>
      <linearGradient id="oh-hill1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#9cc98a" />
        <stop offset="1" stopColor="#6fa66a" />
      </linearGradient>
      <linearGradient id="oh-hill2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#5f9b63" />
        <stop offset="1" stopColor="#3f7a4f" />
      </linearGradient>
    </defs>
    <rect width="800" height="260" fill="url(#oh-sky)" />
    <circle cx="640" cy="70" r="34" fill="#f6c453" opacity="0.9" />
    <circle cx="640" cy="70" r="50" fill="#f6c453" opacity="0.18" />
    <g className={animated ? 'animate-float' : ''} fill="#ffffff" opacity="0.85">
      <ellipse cx="160" cy="60" rx="46" ry="14" />
      <ellipse cx="190" cy="52" rx="30" ry="14" />
      <ellipse cx="470" cy="42" rx="38" ry="11" />
      <ellipse cx="495" cy="36" rx="22" ry="10" />
    </g>
    <path d="M0 170 C 120 120, 220 120, 330 160 S 560 110, 800 150 L 800 260 L 0 260 Z" fill="url(#oh-hill1)" />
    <path d="M0 205 C 150 165, 260 175, 400 200 S 650 170, 800 195 L 800 260 L 0 260 Z" fill="url(#oh-hill2)" />
    {/* tea rows */}
    <g stroke="#2f6440" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.45">
      <path d="M30 222 Q 200 196 390 220" />
      <path d="M20 238 Q 220 212 420 236" />
      <path d="M430 222 Q 600 196 790 214" />
      <path d="M440 240 Q 620 214 800 232" />
    </g>
    {/* a small tea-garden hut and two trees */}
    <g transform="translate(560 150)">
      <rect x="0" y="12" width="34" height="22" fill="#e9d8b8" />
      <path d="M-4 14 L17 0 L38 14 Z" fill="#b5653c" />
      <rect x="13" y="22" width="8" height="12" fill="#7a4a2c" />
    </g>
    <g fill="#2f6440">
      <circle cx="96" cy="150" r="16" />
      <rect x="93" y="160" width="5" height="18" fill="#6b4a2f" />
      <circle cx="720" cy="140" r="14" />
      <rect x="717" y="148" width="5" height="16" fill="#6b4a2f" />
    </g>
  </svg>
);

/** The friendly game guide: an illustrated face with a speech bubble. `mood` brightens when an answer is right. */
export const Guide = ({ children, mood = 'calm' }: { children: ReactNode; mood?: 'calm' | 'happy' }) => (
  <div className="flex items-end gap-3">
    <span className={`relative shrink-0 ${mood === 'happy' ? 'animate-pop' : 'animate-float'}`}>
      <img src={portraitUri('OHARA guide Mira', 'amber')} alt="" className="h-20 w-20 rounded-pill border-4 border-white shadow-lift" draggable={false} />
      {mood === 'happy' && <span className="absolute -right-1 -top-1 text-2xl" aria-hidden="true">✨</span>}
    </span>
    <div className="relative mb-2 max-w-xl rounded-2xl rounded-bl-sm bg-white px-4 py-3 text-lg font-semibold text-ohara-ink shadow-card">{children}</div>
  </div>
);
