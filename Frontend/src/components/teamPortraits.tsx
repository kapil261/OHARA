/**
 * Illustrated portraits of Team Last of Us, drawn as SVG from each member's reference photo
 * (hair, glasses, beard, outfit, background). Flat, friendly style; no photos are stored in the app.
 */

type Hair = 'wavy-volume' | 'short-side' | 'long-straight' | 'long-wavy';
type Outfit = 'jacket-tee' | 'suit-tie' | 'blazer-tie' | 'floral-dress';
type Scene = 'studio' | 'leaves' | 'plain' | 'river';

export type PortraitSpec = {
  skin: string;
  hair: Hair;
  hairColor: string;
  glasses?: boolean;
  beard?: 'full-short' | 'moustache-goatee';
  smile: 'big' | 'soft' | 'calm';
  outfit: Outfit;
  scene: Scene;
};

const SCENE_BG: Record<Scene, [string, string]> = {
  studio: ['#2a1a14', '#0f0c0b'],
  leaves: ['#7fb36a', '#3f7a45'],
  plain: ['#f6f4ef', '#e6e1d6'],
  river: ['#9fd3ea', '#5fa9b8'],
};

const Scenery = ({ scene, id }: { scene: Scene; id: string }) => {
  return (
    <>
      <rect width="200" height="200" fill={`url(#${id}-bg)`} />
      {scene === 'studio' && <circle cx="18" cy="120" r="60" fill="#c2662d" opacity="0.25" />}
      {scene === 'leaves' && (
        <g opacity="0.9">
          {[
            [20, 30, -30], [55, 18, 20], [150, 25, -10], [180, 60, 35], [15, 90, 40], [170, 110, -25], [35, 150, 15], [165, 160, 30], [95, 12, 5],
          ].map(([x, y, r], i) => (
            <ellipse key={i} cx={x} cy={y} rx="16" ry="7" fill={i % 2 ? '#2f6a38' : '#9ccc7e'} transform={`rotate(${r} ${x} ${y})`} />
          ))}
          {[[40, 60], [160, 85], [130, 30], [25, 125]].map(([x, y], i) => (
            <circle key={`f${i}`} cx={x} cy={y} r="4" fill="#e889a8" />
          ))}
        </g>
      )}
      {scene === 'river' && (
        <g>
          <rect y="0" width="200" height="70" fill="#bfe3f2" />
          <path d="M0 70 L30 52 L55 60 L80 45 L110 58 L140 40 L170 55 L200 48 L200 95 L0 95 Z" fill="#d9b98c" />
          <g fill="#e9d7b5">
            <rect x="20" y="52" width="16" height="22" />
            <rect x="120" y="44" width="20" height="30" />
            <rect x="160" y="50" width="14" height="24" />
          </g>
          <rect y="92" width="200" height="108" fill="#4f9fae" />
          <path d="M0 120 Q 50 112 100 120 T 200 120" stroke="#8fd0da" strokeWidth="3" fill="none" opacity="0.6" />
        </g>
      )}
    </>
  );
};

/** Hair drawn behind the head and shoulders (long hair). */
const HairBack = ({ hair, color }: { hair: Hair; color: string }) => {
  if (hair === 'long-straight') return <path d="M58 70 Q 60 30 100 28 Q 140 30 142 70 L 150 175 L 50 175 Z" fill={color} />;
  if (hair === 'long-wavy')
    return <path d="M60 70 Q 62 28 100 27 Q 140 28 142 72 Q 150 100 142 125 Q 152 150 140 175 L 60 175 Q 48 150 58 125 Q 50 100 60 70 Z" fill={color} />;
  return null;
};

/** Hair drawn over the top of the head. */
const HairFront = ({ hair, color }: { hair: Hair; color: string }) => {
  switch (hair) {
    case 'wavy-volume':
      return (
        <path
          d="M66 72 Q 60 44 78 34 Q 84 20 100 24 Q 112 14 124 24 Q 142 26 140 46 Q 146 58 134 70 Q 128 52 112 50 Q 104 58 90 52 Q 78 58 72 74 Z"
          fill={color}
        />
      );
    case 'short-side':
      return <path d="M68 70 Q 64 40 92 34 Q 120 28 132 46 Q 136 56 132 68 Q 126 50 108 48 Q 90 46 80 54 Q 72 60 68 70 Z" fill={color} />;
    case 'long-straight':
      return (
        <g fill={color}>
          <path d="M70 80 Q 66 40 100 34 L 100 46 Q 84 50 78 80 L 76 120 L 68 120 Z" />
          <path d="M130 80 Q 134 40 100 34 L 100 46 Q 116 50 122 80 L 124 120 L 132 120 Z" />
        </g>
      );
    case 'long-wavy':
      return (
        <g fill={color}>
          <path d="M70 82 Q 64 38 104 33 Q 90 44 84 58 Q 78 70 78 90 L 72 118 L 66 114 Q 72 98 70 82 Z" />
          <path d="M104 33 Q 138 36 132 84 Q 134 100 128 116 L 122 116 Q 124 92 120 74 Q 116 52 104 33 Z" />
        </g>
      );
  }
};

const Outfit = ({ outfit }: { outfit: Outfit }) => {
  const shoulders = 'M30 200 Q 34 150 70 138 L 130 138 Q 166 150 170 200 Z';
  switch (outfit) {
    case 'jacket-tee':
      return (
        <g>
          <path d={shoulders} fill="#e3cdb4" />
          <path d="M80 138 L 100 175 L 120 138 Z" fill="#141414" />
          <path d="M84 140 L 100 200 L 116 140 L 120 138 L 80 138 Z" fill="#141414" />
          <path d="M70 138 L 84 140 L 96 176 L 78 160 Z" fill="#d4bb9f" />
          <path d="M130 138 L 116 140 L 104 176 L 122 160 Z" fill="#d4bb9f" />
          <path d="M90 140 Q 100 168 110 140" stroke="#cfd3d6" strokeWidth="1.4" fill="none" />
          <rect x="98.5" y="160" width="3" height="9" rx="1" fill="#cfd3d6" />
          <circle cx="78" cy="185" r="2.2" fill="#3a2a20" />
          <circle cx="122" cy="185" r="2.2" fill="#3a2a20" />
        </g>
      );
    case 'suit-tie':
    case 'blazer-tie':
      return (
        <g>
          <path d={shoulders} fill={outfit === 'suit-tie' ? '#2b2f36' : '#1f2a44'} />
          <path d="M82 138 L 100 178 L 118 138 Z" fill="#cfe2f3" />
          <path d="M96 144 L 104 144 L 107 190 L 100 200 L 93 190 Z" fill="#253a6b" />
          <g stroke="#c0392b" strokeWidth="2">
            <line x1="94" y1="160" x2="106" y2="152" />
            <line x1="94" y1="174" x2="107" y2="166" />
            <line x1="94" y1="188" x2="107" y2="180" />
          </g>
          <path d="M96 140 L 104 140 L 105 146 L 95 146 Z" fill="#1d2f57" />
          <path d="M70 138 L 82 138 L 98 182 L 84 168 Z" fill={outfit === 'suit-tie' ? '#3a3f48' : '#2a3758'} />
          <path d="M130 138 L 118 138 L 102 182 L 116 168 Z" fill={outfit === 'suit-tie' ? '#3a3f48' : '#2a3758'} />
        </g>
      );
    case 'floral-dress':
      return (
        <g>
          <path d={shoulders} fill="#e8952f" />
          <path d="M84 138 Q 100 160 116 138 Z" fill="#f2c79a" />
          {[[60, 170], [80, 188], [120, 185], [140, 168], [100, 196], [50, 192], [150, 192]].map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r="6" fill="#f7dfa8" />
              <circle cx={x} cy={y} r="2.4" fill="#b85a1d" />
            </g>
          ))}
        </g>
      );
  }
};

const Face = ({ spec }: { spec: PortraitSpec }) => {
  const { skin, smile } = spec;
  return (
    <g>
      {/* neck */}
      <path d="M88 112 L 112 112 L 114 142 Q 100 150 86 142 Z" fill={skin} />
      <path d="M88 126 Q 100 134 112 126 L 112 132 Q 100 138 88 132 Z" fill="#000" opacity="0.08" />
      {/* ears */}
      <ellipse cx="69" cy="84" rx="6" ry="9" fill={skin} />
      <ellipse cx="131" cy="84" rx="6" ry="9" fill={skin} />
      {/* face */}
      <path d="M70 70 Q 70 40 100 40 Q 130 40 130 70 L 130 88 Q 128 116 100 122 Q 72 116 70 88 Z" fill={skin} />
      {/* brows */}
      <path d="M80 70 Q 87 66 94 69" stroke="#2a1a12" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d="M106 69 Q 113 66 120 70" stroke="#2a1a12" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      {/* eyes */}
      {smile === 'big' ? (
        <>
          <path d="M81 80 Q 87 75 93 80" stroke="#2a1a12" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M107 80 Q 113 75 119 80" stroke="#2a1a12" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        </>
      ) : (
        <>
          <ellipse cx="87" cy="79" rx="3.2" ry="3.6" fill="#2a1a12" />
          <ellipse cx="113" cy="79" rx="3.2" ry="3.6" fill="#2a1a12" />
          <circle cx="88.2" cy="77.8" r="1" fill="#fff" />
          <circle cx="114.2" cy="77.8" r="1" fill="#fff" />
        </>
      )}
      {/* nose */}
      <path d="M100 82 Q 97 94 100 97 Q 103 98 105 96" stroke="#000" strokeOpacity="0.25" strokeWidth="2" strokeLinecap="round" fill="none" />
      {/* cheeks */}
      {smile !== 'calm' && (
        <>
          <ellipse cx="80" cy="96" rx="6" ry="3.5" fill="#e07a6a" opacity="0.22" />
          <ellipse cx="120" cy="96" rx="6" ry="3.5" fill="#e07a6a" opacity="0.22" />
        </>
      )}
      {/* mouth */}
      {smile === 'big' && <path d="M88 104 Q 100 116 112 104 Q 100 108 88 104 Z" fill="#7a2e22" stroke="#7a2e22" strokeWidth="1.5" strokeLinejoin="round" />}
      {smile === 'big' && <path d="M91 105 Q 100 108 109 105 L 108 107 Q 100 110 92 107 Z" fill="#fff" />}
      {smile === 'soft' && <path d="M89 104 Q 100 113 111 104" stroke="#8a3a2c" strokeWidth="2.6" strokeLinecap="round" fill="none" />}
      {smile === 'calm' && <path d="M92 106 Q 100 108 108 106" stroke="#8a3a2c" strokeWidth="2.4" strokeLinecap="round" fill="none" />}
    </g>
  );
};

const Beard = ({ kind, color }: { kind: PortraitSpec['beard']; color: string }) => {
  if (kind === 'full-short')
    return (
      <g fill={color}>
        <path d="M70 88 Q 72 116 100 123 Q 128 116 130 88 Q 126 104 116 108 Q 100 102 84 108 Q 74 104 70 88 Z" opacity="0.9" />
        <path d="M88 101 Q 100 96 112 101 Q 106 99 100 100 Q 94 99 88 101 Z" />
      </g>
    );
  if (kind === 'moustache-goatee')
    return (
      <g fill={color} opacity="0.85">
        <path d="M89 101 Q 100 97 111 101 Q 105 100 100 101 Q 95 100 89 101 Z" />
        <path d="M95 112 Q 100 110 105 112 Q 104 120 100 121 Q 96 120 95 112 Z" />
      </g>
    );
  return null;
};

const Glasses = () => (
  <g fill="none" stroke="#9aa3a8" strokeWidth="2.4">
    <rect x="76" y="70" width="22" height="17" rx="7" fill="#ffffff" fillOpacity="0.18" />
    <rect x="102" y="70" width="22" height="17" rx="7" fill="#ffffff" fillOpacity="0.18" />
    <path d="M98 76 Q 100 74 102 76" />
    <path d="M76 75 L 69 73 M124 75 L 131 73" />
  </g>
);

/** One team member's illustrated portrait. */
export const TeamPortrait = ({ spec, id, className = '' }: { spec: PortraitSpec; id: string; className?: string }) => (
  <svg viewBox="0 0 200 200" className={className} role="img" aria-hidden="true">
    <defs>
      <radialGradient id={`${id}-bg`} cx="35%" cy="30%" r="90%">
        <stop offset="0" stopColor={SCENE_BG[spec.scene][0]} />
        <stop offset="1" stopColor={SCENE_BG[spec.scene][1]} />
      </radialGradient>
      <clipPath id={`${id}-clip`}>
        <circle cx="100" cy="100" r="100" />
      </clipPath>
    </defs>
    <g clipPath={`url(#${id}-clip)`}>
      <Scenery scene={spec.scene} id={id} />
      <HairBack hair={spec.hair} color={spec.hairColor} />
      <Outfit outfit={spec.outfit} />
      <Face spec={spec} />
      <Beard kind={spec.beard} color={spec.hairColor} />
      <HairFront hair={spec.hair} color={spec.hairColor} />
      {spec.glasses && <Glasses />}
    </g>
  </svg>
);

/** Drawn from each member's reference photo. */
export const TEAM_PORTRAITS: Record<string, PortraitSpec> = {
  'Kapil Goyal': { skin: '#d9a47e', hair: 'wavy-volume', hairColor: '#3b2317', glasses: true, beard: 'full-short', smile: 'big', outfit: 'jacket-tee', scene: 'studio' },
  'Anya Jain': { skin: '#e2b08a', hair: 'long-straight', hairColor: '#24160f', smile: 'soft', outfit: 'blazer-tie', scene: 'leaves' },
  'Abhishek Verma': { skin: '#c98f68', hair: 'short-side', hairColor: '#1c120c', beard: 'moustache-goatee', smile: 'calm', outfit: 'suit-tie', scene: 'plain' },
  'Aditi Vishwakarma': { skin: '#c98a62', hair: 'long-wavy', hairColor: '#1f140e', smile: 'soft', outfit: 'floral-dress', scene: 'river' },
};
