import { Link } from 'react-router-dom';
import { HUE, Icon, Page, PageHeader } from '../../components/ui';
import { usePt } from '../../i18n/patient';
import { useT } from '../../i18n/strings';
import { useGames } from '../../lib/data';

const GAME_ICON: Record<string, (p: { className?: string }) => JSX.Element> = {
  'memory-match': Icon.Grid,
  'who-is-this': Icon.Family,
  'my-day': Icon.Sun,
  'sounds-of-home': Icon.Speaker,
};

/** Play: the games from the API as big cards. "Played today" shows as a leaf — never a score; the backend picks "suggested". */
export const PlayPage = () => {
  const { games, loading } = useGames();
  const p = usePt();
  const t = useT();
  // The server sends English names; the patient sees and hears them in their own language.
  const words = (id: string, g: { title: string; blurb: string; trains: string }) => p.game[id as keyof typeof p.game] ?? g;

  return (
    <Page>
      <PageHeader eyebrow={t.play} title={p.pickGame} lead={p.playLead} />

      {loading && <p className="text-lg text-ohara-muted">{p.loadingGames}</p>}
      <ul className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {games.map((g, i) => {
          const GI = GAME_ICON[g.id] ?? Icon.Brain;
          const w = words(g.id, g);
          return (
            <li key={g.id} className="card group flex animate-rise flex-col overflow-hidden" style={{ animationDelay: `${40 + i * 40}ms` }}>
              <div className={`relative flex h-40 items-end justify-between bg-gradient-to-br p-6 text-white ${HUE[g.hue].ring}`}>
                <GI className="absolute right-6 top-6 h-20 w-20 opacity-25 transition-transform duration-300 group-hover:scale-110" />
                <span className="chip bg-white/20 text-white">
                  <Icon.Brain className="h-4 w-4" /> {w.trains}
                </span>
                {g.playedToday ? (
                  <span className="chip bg-ohara-lime text-ohara-night">
                    <Icon.Leaf className="h-4 w-4" /> {p.playedToday}
                  </span>
                ) : g.suggested ? (
                  <span className="chip bg-white text-ohara-night">
                    <Icon.Sun className="h-4 w-4" /> {p.suggestedToday}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-1 flex-col gap-4 p-6">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">{w.title}</h2>
                  <p className="mt-1 text-lg text-ohara-muted">{w.blurb}</p>
                </div>
                <div className="mt-auto flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-base text-ohara-muted">
                    <Icon.Clock className="h-6 w-6" /> {p.aboutMin(g.minutes)}
                  </span>
                  <Link to={`/patient/play/${g.id}`} className="btn-primary no-underline">
                    <Icon.PlayCircle className="h-7 w-7" /> {p.start}
                  </Link>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Page>
  );
};
