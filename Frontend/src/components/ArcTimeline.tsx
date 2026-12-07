import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Scroll-driven arc timeline: a large curved dial with ticks, a glowing knob that travels along it as you scroll,
 * and content that changes with a blur cross-fade. Also works by clicking a tick, dragging the knob or the arrow keys.
 * OHARA colours: deep green night, lime knob and glow, amber labels. Respects "reduce motion".
 */
export type ArcItem = {
  /** Short label next to the tick (e.g. "Morning", "Frontend"). */
  tick: string;
  kicker?: string;
  title: ReactNode;
  body?: ReactNode;
  /** Picture shown with the text (portrait, illustration). */
  visual?: ReactNode;
};

// Arc geometry in SVG units: part of a big circle whose centre is far to the left.
const W = 420;
const H = 900;
const R = 1100;
const CX = W - 70 - R; // the arc's right-most point sits 70 units from the right edge
const CY = H / 2;
const SPAN = 0.34; // radians above and below the middle (keeps the knob inside the screen at both ends)
const pointAt = (t: number) => {
  const a = -SPAN + t * SPAN * 2;
  return { x: CX + R * Math.cos(a), y: CY + R * Math.sin(a), a };
};
const arcPath = (from: number, to: number) => {
  const p0 = pointAt(from);
  const p1 = pointAt(to);
  const large = (to - from) * SPAN * 2 > Math.PI ? 1 : 0;
  return `M ${p0.x} ${p0.y} A ${R} ${R} 0 ${large} 1 ${p1.x} ${p1.y}`;
};

const reduceMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const ArcTimeline = ({ items, id, heading }: { items: ArcItem[]; id: string; heading?: ReactNode }) => {
  const section = useRef<HTMLElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [progress, setProgress] = useState(0); // 0..1 along the arc
  const n = items.length;
  const active = Math.min(n - 1, Math.max(0, Math.round(progress * (n - 1))));

  // Scroll position inside the tall section -> progress.
  useEffect(() => {
    // Updated straight from the scroll event (React batches the re-render), so the knob never lags behind.
    const update = () => {
      const el = section.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const scrollable = r.height - window.innerHeight;
      const p = scrollable > 0 ? Math.min(1, Math.max(0, -r.top / scrollable)) : 0;
      setProgress((old) => (Math.abs(old - p) < 0.0005 ? old : p));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  /** Scroll the page so the knob lands on item i. */
  const goTo = useCallback(
    (i: number) => {
      const el = section.current;
      if (!el) return;
      const scrollable = el.offsetHeight - window.innerHeight;
      const top = el.getBoundingClientRect().top + window.scrollY + scrollable * (n > 1 ? i / (n - 1) : 0);
      window.scrollTo({ top, behavior: reduceMotion() ? 'auto' : 'smooth' });
    },
    [n],
  );

  // Drag the knob: map the pointer's height on the arc to progress.
  const dragging = useRef(false);
  const onPointer = (e: React.PointerEvent) => {
    if (!dragging.current || !svg.current) return;
    const box = svg.current.getBoundingClientRect();
    const y = ((e.clientY - box.top) / box.height) * H;
    const a = Math.asin(Math.max(-1, Math.min(1, (y - CY) / R)));
    const t = Math.max(0, Math.min(1, (a + SPAN) / (SPAN * 2)));
    goTo(Math.round(t * (n - 1)));
  };

  const knob = pointAt(progress);
  const minor = Array.from({ length: (n - 1) * 6 + 1 }, (_, i) => i / ((n - 1) * 6));

  return (
    <section ref={section} id={id} className="relative scroll-mt-0 bg-ohara-night text-white" style={{ height: `${Math.max(2, n) * 85}vh` }}>
      <div className="sticky top-0 flex h-screen items-center overflow-hidden">
        {/* dotted grid + glow that follows the knob */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{ backgroundImage: 'radial-gradient(rgb(255 255 255 / 0.12) 1px, transparent 1px)', backgroundSize: '26px 26px' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-[38rem] w-[38rem] -translate-x-1/2 -translate-y-1/2 rounded-pill bg-ohara-lime/15 blur-3xl transition-[top] duration-300"
          style={{ left: '38%', top: `${(knob.y / H) * 100}%` }}
        />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-20 h-96 w-96 rounded-pill bg-ohara-amb/10 blur-3xl" />

        <div className="relative mx-auto grid h-full w-full max-w-7xl grid-cols-1 items-center gap-4 px-4 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)_minmax(0,1fr)]">
          {/* Content: every item stacked, only the active one sharp (blur cross-fade) */}
          <div className="relative min-h-[60vh] lg:col-start-1">
            {heading && <div className="absolute -top-2 left-0 right-0 sm:top-0">{heading}</div>}
            {items.map((it, i) => {
              const d = i - active;
              return (
                <div
                  key={i}
                  aria-hidden={d !== 0}
                  className="absolute inset-x-0 top-1/2 flex flex-col gap-4 transition-all duration-700 ease-out motion-reduce:transition-none"
                  style={{
                    transform: `translateY(calc(-50% + ${d * 40}px))`,
                    opacity: d === 0 ? 1 : 0,
                    filter: d === 0 ? 'blur(0px)' : 'blur(14px)',
                    pointerEvents: d === 0 ? 'auto' : 'none',
                  }}
                >
                  {it.visual && <div className="lg:hidden">{it.visual}</div>}
                  {it.kicker && (
                    <p className="text-sm font-bold uppercase tracking-[0.25em] text-ohara-lime">
                      <span className="text-ohara-amb">{String(i + 1).padStart(2, '0')}</span> · {it.kicker}
                    </p>
                  )}
                  <h3 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">{it.title}</h3>
                  {it.body && <div className="max-w-xl text-lg text-white/75">{it.body}</div>}
                </div>
              );
            })}
          </div>

          {/* The arc */}
          <div className="relative hidden h-full lg:col-start-2 lg:block" onPointerMove={onPointer} onPointerUp={() => (dragging.current = false)} onPointerLeave={() => (dragging.current = false)}>
            <svg ref={svg} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMid meet" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#f2b84b" stopOpacity="0.25" />
                  <stop offset="1" stopColor="#c5e26a" />
                </linearGradient>
                <radialGradient id={`${id}-knob`}>
                  <stop offset="0" stopColor="#ffffff" />
                  <stop offset="1" stopColor="#e9f3d6" />
                </radialGradient>
              </defs>
              {/* track + progress */}
              <path d={arcPath(0, 1)} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="2" />
              {progress > 0.001 && <path d={arcPath(0, progress)} fill="none" stroke={`url(#${id}-fill)`} strokeWidth="4" strokeLinecap="round" />}
              {/* minor ticks */}
              {minor.map((t, i) => {
                const p = pointAt(t);
                const ux = Math.cos(p.a);
                const uy = Math.sin(p.a);
                return <line key={i} x1={p.x - ux * 6} y1={p.y - uy * 6} x2={p.x + ux * 6} y2={p.y + uy * 6} stroke="rgb(255 255 255 / 0.25)" strokeWidth="1.2" />;
              })}
              {/* major ticks + labels */}
              {items.map((it, i) => {
                const p = pointAt(n > 1 ? i / (n - 1) : 0);
                const ux = Math.cos(p.a);
                const uy = Math.sin(p.a);
                const on = i === active;
                return (
                  <g key={i} className="cursor-pointer" onClick={() => goTo(i)} style={{ pointerEvents: 'all' }}>
                    <line x1={p.x} y1={p.y} x2={p.x + ux * 22} y2={p.y + uy * 22} stroke={on ? '#c5e26a' : 'rgb(255 255 255 / 0.5)'} strokeWidth={on ? 3 : 2} />
                    <text
                      x={p.x + ux * 34}
                      y={p.y + uy * 34 + 7}
                      fill={on ? '#ffffff' : 'rgb(255 255 255 / 0.5)'}
                      fontSize={on ? 26 : 20}
                      fontWeight={on ? 800 : 600}
                      className="transition-all duration-300"
                    >
                      {it.tick}
                    </text>
                  </g>
                );
              })}
              {/* glowing knob */}
              <g
                transform={`translate(${knob.x} ${knob.y})`}
                className="cursor-grab active:cursor-grabbing"
                style={{ pointerEvents: 'all' }}
                onPointerDown={(e) => {
                  dragging.current = true;
                  (e.target as Element).setPointerCapture?.(e.pointerId);
                }}
              >
                <circle r="58" fill="#c5e26a" opacity="0.14" />
                <circle r="40" fill="#c5e26a" opacity="0.2" />
                <circle r="28" fill={`url(#${id}-knob)`} />
                <path d="M -6 -4 L 0 -11 L 6 -4 Z M -6 4 L 0 11 L 6 4 Z" fill="#13241c" />
              </g>
            </svg>
          </div>

          {/* The active item's picture, on wide screens */}
          <div className="relative hidden h-[60vh] lg:col-start-3 lg:block">
            {items.map((it, i) => {
              const d = i - active;
              return (
                <div
                  key={i}
                  aria-hidden="true"
                  className="absolute inset-0 grid place-items-center transition-all duration-700 ease-out motion-reduce:transition-none"
                  style={{ opacity: d === 0 ? 1 : 0, transform: `translateY(${d * 60}px) scale(${d === 0 ? 1 : 0.9})`, filter: d === 0 ? 'blur(0px)' : 'blur(10px)' }}
                >
                  {it.visual}
                </div>
              );
            })}
          </div>
        </div>

        {/* keyboard + progress dots */}
        <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2">
          {items.map((it, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Go to ${it.tick}`}
              aria-current={i === active}
              onClick={() => goTo(i)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowRight') goTo(Math.min(n - 1, active + 1));
                if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') goTo(Math.max(0, active - 1));
              }}
              className={`h-2 rounded-pill transition-all duration-300 ${i === active ? 'w-8 bg-ohara-lime' : 'w-2 bg-white/30 hover:bg-white/60'}`}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
