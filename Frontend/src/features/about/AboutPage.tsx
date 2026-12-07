import { Link } from 'react-router-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BrandMark, Icon, TreeLines, TreeMark } from '../../components/ui';
import { Portrait, TeaHills } from '../../components/illustrations';
import { TEAM_PORTRAITS, TeamPortrait } from '../../components/teamPortraits';
import { ArcTimeline, type ArcItem } from '../../components/ArcTimeline';
import type { Hue } from '../../lib/models';

/** The team behind OHARA. */
export const TEAM: { name: string; role: string; work: string[]; strengths: string[]; tech: string[]; linkedin: string }[] = [
  {
    name: 'Kapil Goyal',
    role: 'Frontend',
    work: ['Patient, caregiver, health-worker and admin apps', 'Design system and voice-first elder screens', 'Analysis dashboard and admin console'],
    strengths: ['Elder-friendly UX', 'Design systems', 'Accessibility', 'Data visualisation'],
    tech: ['React', 'TypeScript', 'Tailwind CSS', 'TanStack Query', 'Zustand', 'Vite'],
    linkedin: 'https://www.linkedin.com/in/kapil-goyal-796a96343/',
  },
  {
    name: 'Abhishek Verma',
    role: 'Backend',
    work: ['Node.js + Express API and PostgreSQL schema', 'Sign-in, device pairing, privacy and consent', 'Reminders, alerts and background jobs'],
    strengths: ['API design', 'Security & privacy', 'Reliable background jobs', 'Data modelling'],
    tech: ['Node.js', 'Express', 'Prisma', 'PostgreSQL', 'Zod', 'JWT', 'Web Push'],
    linkedin: 'https://www.linkedin.com/in/abhishekverma1809/',
  },
  {
    name: 'Anya Jain',
    role: 'AI / ML',
    work: ['Adaptive difficulty (Elo) and personal baselines', 'Decline detection and the care analysis engine', 'Reminder alarms and native-language elder UI'],
    strengths: ['Machine learning', 'Statistical analysis', 'Explainable insights', 'Multilingual UX'],
    tech: ['Python', 'FastAPI', 'NumPy', 'Pydantic', 'pytest', 'Elo & EWMA'],
    linkedin: 'https://www.linkedin.com/in/anyajain-ai/',
  },
  {
    name: 'Aditi Vishwakarma',
    role: 'UI/UX, Bhashini & DevOps',
    work: ['User experience and regional-language voice', 'Docker, CI pipeline and cloud deployment', 'Testing across the whole platform'],
    strengths: ['User research & UX', 'Regional-language voice', 'Deployment & CI', 'Quality & testing'],
    tech: ['Docker', 'GitHub Actions', 'Render', 'Bhashini', 'nginx', 'Vitest'],
    linkedin: 'https://www.linkedin.com/in/aditi-vishwakarma14/',
  },
];

const FEATURES: { icon: ReactNode; title: string; text: string }[] = [
  { icon: <Icon.Speaker className="h-6 w-6" />, title: 'Speaks their language', text: 'Assamese, Hindi and English screens, read aloud by open-source voices that run offline.' },
  { icon: <Icon.Brain className="h-6 w-6" />, title: 'Adaptive brain games', text: 'Four gentle games that adjust to about 78% success. No scores, no red crosses, every session ends on a win.' },
  { icon: <Icon.Bell className="h-6 w-6" />, title: 'Reminders that ring', text: "Medicines, water and meals in a family member's own voice, ringing until done; the family is told if missed." },
  { icon: <Icon.Chart className="h-6 w-6" />, title: 'AI care analysis', text: 'Each elder is compared only with themselves: strengths, weak points, a risk level and a plan for tomorrow.' },
  { icon: <Icon.Wifi className="h-6 w-6" />, title: 'Sensors & safety', text: 'A not-responding alert after 40 quiet minutes, one-touch SOS and emergency numbers; home sensors next.' },
  { icon: <Icon.WifiOff className="h-6 w-6" />, title: 'Works offline', text: 'Games, reminders and voice keep working without internet and sync when the network returns.' },
];

const APPS: { title: string; who: string; seed: string; hue: Hue; text: string }[] = [
  { title: 'Patient app', who: 'The elder', seed: 'Bina Kalita', hue: 'amber', text: 'Big buttons, no reading needed, voice-first, in their own language.' },
  { title: 'Caregiver dashboard', who: 'The family', seed: 'Rina Kalita', hue: 'violet', text: 'Schedules, photos and voices, alerts, sensors and AI insights, even from far away.' },
  { title: 'Health worker view', who: 'ASHA workers & doctors', seed: 'Mousumi Das', hue: 'sky', text: 'Every patient sorted by who needs help first, with visit notes and trends.' },
];

const STACK = ['React + TypeScript', 'Tailwind CSS', 'Node.js + Express', 'PostgreSQL + Prisma', 'Python FastAPI', 'Meta MMS-TTS voices', 'Bhashini', 'Docker', 'PWA + Web Push', 'Elo adaptive difficulty', 'Personal baselines'];

/** A phone-shaped frame for the walkthrough scenes. */
const PhoneFrame = ({ children }: { children: ReactNode }) => (
  <div className="relative h-[26rem] w-60 rounded-[2.5rem] border-[10px] border-[#0b1611] bg-ohara-bg shadow-lift">
    <div className="absolute left-1/2 top-2 h-1.5 w-16 -translate-x-1/2 rounded-pill bg-[#0b1611]" />
    <div className="flex h-full flex-col overflow-hidden rounded-[1.8rem] text-ohara-ink">{children}</div>
  </div>
);

const WALKTHROUGH: ArcItem[] = [
  {
    tick: 'Setup',
    kicker: 'Pair the phone',
    title: 'The family pairs the elder’s phone with a 6-digit code',
    body: 'No email, no password for the elder. The caregiver makes a code, the elder types it once, and the phone stays signed in.',
    visual: (
      <PhoneFrame>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4 text-center">
          <p className="text-sm font-bold text-ohara-muted">Set up this phone</p>
          <div className="flex gap-1">
            {'482913'.split('').map((d, i) => (
              <span key={i} className="grid h-10 w-7 animate-pop place-items-center rounded-lg border-2 border-ohara-line-strong bg-white text-xl font-extrabold" style={{ animationDelay: `${i * 120}ms` }}>
                {d}
              </span>
            ))}
          </div>
          <span className="rounded-pill bg-ohara-tea px-4 py-2 text-sm font-bold text-white">Connected ✓</span>
        </div>
      </PhoneFrame>
    ),
  },
  {
    tick: '8:00',
    kicker: 'Reminders',
    title: 'The medicine reminder rings in her daughter’s voice',
    body: 'It rings like an alarm until she taps Done. If it is still not done after 30 minutes, the family is told.',
    visual: (
      <PhoneFrame>
        <div className="relative flex flex-1 flex-col items-center justify-center gap-3 bg-ohara-tea p-4 text-center text-white">
          <span className="relative">
            <span className="absolute inset-0 animate-pulse-ring rounded-pill bg-white/40" />
            <Portrait seed="Rina Kalita" hue="violet" className="relative h-24 w-24 rounded-pill border-4 border-white" />
          </span>
          <p className="text-sm text-white/80">Rina is reminding you · 8:00 AM</p>
          <p className="text-3xl font-extrabold">Morning medicine</p>
          <span className="rounded-pill bg-white px-6 py-2 font-bold text-ohara-tea-ink">✓ Done</span>
        </div>
      </PhoneFrame>
    ),
  },
  {
    tick: '10:30',
    kicker: 'Brain games',
    title: 'A short, gentle game with familiar faces and sounds',
    body: 'The game adapts to about 78% success. A wrong tap only earns a kind hint; every session ends on a win.',
    visual: (
      <PhoneFrame>
        <div className="relative h-24 overflow-hidden">
          <TeaHills className="absolute inset-0 h-full w-full" />
        </div>
        <div className="flex flex-1 flex-col gap-3 p-4">
          <p className="text-center text-sm font-bold">Who is in this picture?</p>
          <Portrait seed="Arup Kalita" hue="teal" className="mx-auto h-24 w-24 rounded-2xl" />
          {['Arup', 'Moni'].map((n, i) => (
            <span key={n} className={`rounded-xl border-2 py-2 text-center font-bold ${i === 0 ? 'border-ohara-tea bg-ohara-tea-soft text-ohara-tea-ink' : 'border-ohara-line'}`}>
              {n} {i === 0 && '✨'}
            </span>
          ))}
        </div>
      </PhoneFrame>
    ),
  },
  {
    tick: 'Learn',
    kicker: 'AI',
    title: 'The AI learns her own usual, game by game',
    body: 'A personal baseline from her own play. Accuracy, speed and hints are compared only with herself, never with others.',
    visual: (
      <div className="w-80 rounded-3xl bg-white/10 p-5 backdrop-blur">
        <p className="mb-3 text-sm font-bold text-ohara-lime">Who is this? · first-try accuracy</p>
        <svg viewBox="0 0 300 140" className="w-full">
          <line x1="0" y1="50" x2="300" y2="50" stroke="#f2b84b" strokeDasharray="6 6" />
          <text x="4" y="44" fill="#f2b84b" fontSize="12">her usual</text>
          <polyline points="0,60 50,52 100,48 150,58 200,80 250,92 300,96" fill="none" stroke="#c5e26a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
          {[[0, 60], [50, 52], [100, 48], [150, 58], [200, 80], [250, 92], [300, 96]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="5" fill="#c5e26a" />
          ))}
        </svg>
        <p className="mt-2 text-sm text-white/70">Below her usual for 3 days → needs focus</p>
      </div>
    ),
  },
  {
    tick: 'Evening',
    kicker: 'Family insights',
    title: 'The family sees how the day went, from anywhere',
    body: 'Strengths, weak points, a risk level and a gentle plan for tomorrow, in plain language. Support, not diagnosis.',
    visual: (
      <div className="flex w-80 flex-col gap-3">
        <div className="rounded-2xl border border-ohara-amb/40 bg-ohara-amb-soft p-4 text-ohara-ink">
          <p className="font-extrabold text-ohara-amb-ink">● Keep an eye on</p>
          <p className="text-sm">Recognition is slower than her usual this week.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[
            ['5 of 6', 'reminders done'],
            ['24 min', 'brain games'],
          ].map(([v, l]) => (
            <div key={l} className="rounded-2xl bg-white p-4 text-ohara-ink">
              <p className="text-2xl font-extrabold">{v}</p>
              <p className="text-xs text-ohara-muted">{l}</p>
            </div>
          ))}
        </div>
        <div className="rounded-2xl bg-white/10 p-4 text-sm text-white/80">Plan for tomorrow: Memory Match (warm-up) → Who is this? (easier level)</div>
      </div>
    ),
  },
  {
    tick: 'Safety',
    kicker: 'Sensors & SOS',
    title: 'If she goes quiet for 40 minutes, the family is alerted',
    body: 'The phone is the first sensor. One-touch SOS, emergency numbers, and home sensors coming next.',
    visual: (
      <div className="relative grid h-64 w-64 place-items-center">
        <span className="absolute inset-6 animate-pulse-ring rounded-pill bg-ohara-cri/30" />
        <svg viewBox="0 0 160 160" className="absolute inset-0 h-full w-full -rotate-90">
          <circle cx="80" cy="80" r="70" fill="none" stroke="rgb(255 255 255 / 0.15)" strokeWidth="12" />
          <circle cx="80" cy="80" r="70" fill="none" stroke="#e0644f" strokeWidth="12" strokeLinecap="round" strokeDasharray="440" strokeDashoffset="330" />
        </svg>
        <div className="relative text-center">
          <p className="text-5xl font-extrabold tabular-nums">9:41</p>
          <p className="text-xs font-bold uppercase tracking-wide text-white/60">until alert</p>
        </div>
      </div>
    ),
  },
];

/** Fades and lifts its children into view the first time they scroll on screen. */
const Reveal = ({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) return setShown(true);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={`transition-all duration-700 ease-out motion-reduce:transition-none ${shown ? 'translate-y-0 opacity-100' : 'translate-y-8 opacity-0'} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
};

/** Counts up to `to` (e.g. 0 → 8.8). */
const CountUp = ({ to, decimals = 0, suffix = '' }: { to: number; decimals?: number; suffix?: string }) => {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return setV(to);
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 1400);
      setV(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return (
    <>
      {v.toFixed(decimals)}
      {suffix}
    </>
  );
};

/** Floating leaves for dark backgrounds. */
const Leaves = ({ count = 8 }: { count?: number }) => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
    {Array.from({ length: count }).map((_, i) => (
      <span
        key={i}
        className="absolute animate-float text-ohara-lime/25"
        style={{ left: `${(i * 37) % 95}%`, top: `${(i * 53) % 90}%`, animationDelay: `${(i * 0.7) % 4}s`, animationDuration: `${5 + (i % 4)}s` }}
      >
        <Icon.Leaf className={['h-5 w-5', 'h-8 w-8', 'h-6 w-6', 'h-10 w-10'][i % 4]} />
      </span>
    ))}
  </div>
);

const SectionTitle = ({ eyebrow, title }: { eyebrow: string; title: string }) => (
  <Reveal>
    <p className="text-sm font-bold uppercase tracking-[0.2em] text-ohara-ind-ink">{eyebrow}</p>
    <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h2>
  </Reveal>
);

/** Public "About OHARA" page: the project, the team, how it works (no sign-in needed). */
export const AboutPage = () => {
  return (
  <div className="min-h-screen overflow-x-clip bg-ohara-bg text-ohara-ink">
    {/* Hero */}
    <header className="relative flex min-h-screen flex-col overflow-hidden bg-ohara-night text-white">
      <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 animate-float rounded-pill bg-ohara-ind/50 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-40 right-0 h-96 w-96 animate-float rounded-pill bg-ohara-lime/20 blur-3xl" style={{ animationDelay: '2s' }} aria-hidden="true" />
      <TreeLines className="absolute bottom-0 right-0 h-full w-2/3 text-ohara-lime/15" />
      <Leaves />
      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between gap-10 px-4 py-8 sm:px-8 lg:py-12">
        <nav className="flex flex-wrap items-center justify-between gap-4">
          <BrandMark onDark />
          <div className="flex items-center gap-2 sm:gap-4">
            {[
              ['#team', 'Team'],
              ['#apps', 'Apps'],
              ['#features', 'Features'],
            ].map(([href, label]) => (
              <a key={href} href={href} className="hidden rounded-pill px-3 py-2 text-sm font-semibold text-white/80 no-underline hover:bg-white/10 hover:text-white sm:inline-block">
                {label}
              </a>
            ))}
            <Link to="/login" className="btn bg-white text-ohara-night no-underline hover:bg-ohara-lime">
              Open the app <Icon.Arrow className="h-5 w-5" />
            </Link>
          </div>
        </nav>
        <div className="grid items-center gap-10 lg:grid-cols-[1.2fr_1fr]">
          <div className="flex animate-rise flex-col gap-5">
            <span className="chip w-fit bg-white/10 text-ohara-lime">B.Tech CSIT Major Project · SIH26003</span>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
              Every <span className="text-ohara-lime">memory</span> is a leaf on your tree.
            </h1>
            <p className="max-w-xl text-lg text-white/75">
              OHARA is an AI-powered, voice-first and offline-capable care companion for elders with memory decline in North East India, and for the families and
              health workers who look after them.
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="#team" className="btn bg-ohara-lime text-ohara-night no-underline">
                Meet the team
              </a>
              <a href="#features" className="btn border border-white/30 text-white no-underline hover:bg-white/10">
                See what it does
              </a>
            </div>
          </div>
          <div className="relative mx-auto grid h-72 w-72 place-items-center sm:h-80 sm:w-80">
            <div className="absolute inset-0 animate-spin-slow rounded-pill border-2 border-dashed border-ohara-lime/30" />
            <div className="absolute inset-8 animate-pulse-ring rounded-pill bg-ohara-lime/10" style={{ animationDuration: '3.5s' }} />
            <div className="absolute inset-8 rounded-pill bg-white/5" />
            <TreeMark className="relative h-40 w-40 animate-float text-ohara-lime" />
            {APPS.map((a, i) => (
              <span
                key={a.title}
                className="absolute animate-float"
                style={{ animationDelay: `${i * 0.8}s`, ...[{ top: '0%', left: '10%' }, { top: '20%', right: '-4%' }, { bottom: '2%', left: '30%' }][i] }}
              >
                <Portrait seed={a.seed} hue={a.hue} className="h-16 w-16 rounded-pill border-4 border-ohara-night shadow-lift" />
              </span>
            ))}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {(
            [
              ['dementia', <CountUp key="a" to={8.8} decimals={1} suffix=" M" />, 'Indians over 60 live with dementia'],
              ['diagnosed', <span key="b">1 in <CountUp to={10} /></span>, 'is ever diagnosed'],
              ['languages', <CountUp key="c" to={3} />, 'languages on the elder’s screen'],
              ['silence', <CountUp key="d" to={40} suffix=" min" />, 'of silence before the family is alerted'],
            ] as const
          ).map(([k, n, t], i) => (
            <div key={k} className="animate-rise rounded-xl bg-white/5 p-4 backdrop-blur transition-colors hover:bg-white/10" style={{ animationDelay: `${200 + i * 80}ms` }}>
              <dt className="text-3xl font-extrabold tabular-nums text-ohara-lime">{n}</dt>
              <dd className="mt-1 text-sm text-white/70">{t}</dd>
            </div>
          ))}
        </dl>
      </div>
    </header>

    {/* Team: right under the introduction, on a scroll-driven arc */}
    <section id="team-intro" className="relative overflow-hidden bg-ohara-night pb-4 pt-16 text-center text-white">
      <Leaves count={10} />
      <Reveal className="relative px-4">
        <p className="text-base font-bold uppercase tracking-[0.3em] text-ohara-lime">Created by</p>
        <h2 className="mt-3 animate-shimmer bg-gradient-to-r from-ohara-lime via-white to-ohara-lime bg-[length:200%_100%] bg-clip-text text-5xl font-extrabold tracking-tight text-transparent sm:text-7xl">
          Team Last of Us
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-xl text-white/80">Four students, one promise: no elder should be forgotten. Scroll to meet us.</p>
      </Reveal>
    </section>
    <ArcTimeline
      id="team"
      items={TEAM.map((m, i) => ({
        tick: m.name.split(' ')[0]!,
        kicker: m.role,
        title: m.name,
        body: (
          <div className="flex flex-col gap-5">
            <ul className="flex flex-col gap-2">
              {m.work.map((w) => (
                <li key={w} className="flex items-start gap-2">
                  <span className="mt-1.5 shrink-0 text-ohara-lime">
                    <Icon.Leaf className="h-4 w-4" />
                  </span>
                  {w}
                </li>
              ))}
            </ul>
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-ohara-amb">Strengths</p>
              <div className="flex flex-wrap gap-2">
                {m.strengths.map((q, k) => (
                  <span key={q} className="animate-pop rounded-pill bg-ohara-lime/15 px-3 py-1 text-sm font-semibold text-ohara-lime" style={{ animationDelay: `${k * 70}ms` }}>
                    {q}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-ohara-amb">Tech</p>
              <div className="flex flex-wrap gap-2">
                {m.tech.map((t, k) => (
                  <span key={t} className="animate-pop rounded-lg border border-white/20 bg-white/5 px-2.5 py-1 font-mono text-xs text-white/85" style={{ animationDelay: `${200 + k * 60}ms` }}>
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <a
              href={m.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex w-fit items-center gap-2 rounded-pill bg-white px-4 py-2 text-sm font-bold text-ohara-night no-underline transition-transform hover:-translate-y-0.5 hover:bg-ohara-lime"
            >
              <span className="grid h-5 w-5 place-items-center rounded bg-[#0a66c2] text-[11px] font-extrabold text-white">in</span>
              Connect on LinkedIn
              <Icon.Arrow className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </a>
          </div>
        ),
        visual: (
          <span className="relative inline-block">
            <span className="absolute -inset-4 animate-spin-slow rounded-pill border-2 border-dashed border-ohara-lime/40" aria-hidden="true" />
            <span className="absolute inset-0 animate-pulse-ring rounded-pill bg-ohara-lime/20" style={{ animationDuration: '3s' }} aria-hidden="true" />
            <TeamPortrait spec={TEAM_PORTRAITS[m.name]!} id={`arc-tp-${i}`} className="relative h-48 w-48 rounded-pill shadow-lift sm:h-72 sm:w-72" />
          </span>
        ),
      }))}
    />

    {/* Walkthrough: a day with OHARA, on the same arc */}
    <section className="relative overflow-hidden bg-ohara-night pb-4 pt-20 text-center text-white">
      <Reveal className="relative px-4">
        <p className="text-base font-bold uppercase tracking-[0.3em] text-ohara-lime">Walkthrough</p>
        <h2 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-6xl">A day with OHARA</h2>
        <p className="mx-auto mt-4 max-w-2xl text-xl text-white/80">From pairing the phone to the family seeing how the day went.</p>
      </Reveal>
    </section>
    <ArcTimeline id="walkthrough" items={WALKTHROUGH} />

    <main className="mx-auto flex max-w-6xl flex-col gap-20 px-4 py-16 sm:px-8">
      {/* Three apps */}
      <section id="apps" className="flex scroll-mt-8 flex-col gap-6">
        <SectionTitle eyebrow="One platform, three apps" title="Built for the elder, the family and the health worker" />
        <div className="grid gap-5 md:grid-cols-3">
          {APPS.map((a, i) => (
            <Reveal key={a.title} delay={i * 120}>
              <article className="card group flex h-full flex-col gap-4 overflow-hidden p-0 transition-all duration-300 hover:-translate-y-2 hover:shadow-lift">
                <div className="relative h-40 overflow-hidden">
                  <TeaHills className="absolute inset-0 h-full w-full transition-transform duration-700 group-hover:scale-110" />
                  <Portrait seed={a.seed} hue={a.hue} className="absolute bottom-3 left-5 h-20 w-20 rounded-pill border-4 border-white shadow-lift transition-transform group-hover:-translate-y-1" />
                </div>
                <div className="flex flex-col gap-1 px-5 pb-6">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ohara-muted">{a.who}</p>
                  <h3 className="text-xl font-bold">{a.title}</h3>
                  <p className="text-ohara-muted">{a.text}</p>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="flex scroll-mt-8 flex-col gap-6">
        <SectionTitle eyebrow="What it does" title="Care that understands the North East" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 80}>
              <div className="card group flex h-full flex-col gap-3 p-6 transition-all duration-300 hover:-translate-y-1.5 hover:shadow-lift">
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-ohara-ind-soft text-ohara-ind-ink transition-all duration-300 group-hover:rotate-6 group-hover:scale-110 group-hover:bg-ohara-ind group-hover:text-white">
                  {f.icon}
                </span>
                <h3 className="text-lg font-bold">{f.title}</h3>
                <p className="text-sm text-ohara-muted">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Tech: a slowly moving ribbon */}
      <section className="flex flex-col gap-4">
        <SectionTitle eyebrow="Built with" title="Open, modern and offline-first" />
        <div className="relative overflow-hidden py-2 [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
          <div className="flex w-max animate-marquee gap-3">
            {[...STACK, ...STACK].map((t, i) => (
              <span key={i} className="chip whitespace-nowrap bg-ohara-surface px-4 py-2 text-sm text-ohara-ink shadow-card">
                {t}
              </span>
            ))}
          </div>
        </div>
      </section>
    </main>

    <footer className="relative overflow-hidden bg-ohara-night py-10 text-center text-white">
      <Leaves count={6} />
      <p className="relative text-lg">
        OHARA · Where every memory matters · Created by <b className="text-ohara-lime">Team Last of Us</b>
      </p>
      <p className="relative mt-1 text-sm text-white/60">Supports care and early detection. It does not diagnose or replace a doctor.</p>
    </footer>
  </div>
);
};
