// The chullo giraffe, inline and animated by mood. Same drawing as public/mascot/giraffe.svg (favicon/manifest use that file).
// Moods follow the app's real state (moodOf): never decoration that contradicts the verdict. All motion stops with
// prefers-reduced-motion. Loops are CSS (styles.css, ".gf"), so they cost nothing when the page is hidden.
import { useId } from 'react';
import type { App } from '../features/app';

export type Mood = 'idle' | 'happy' | 'worried' | 'alarm' | 'cold' | 'sleepy' | 'thinking' | 'listening';
export const MOODS: Mood[] = ['idle', 'happy', 'worried', 'alarm', 'cold', 'sleepy', 'thinking', 'listening'];

const BG: Record<Mood, string> = { idle: '#a7c5d8', happy: '#b5dfc4', worried: '#f4d79e', alarm: '#f1b3a8', cold: '#7fa9cf', sleepy: '#34466e', thinking: '#a7c5d8', listening: '#a7c5d8' };
const INK = '#8a5426';

/** The mood the app's state calls for: going down / a red check > amber > a freezing night ahead > night > fine. */
export function moodOf(app: App): Mood {
  const s = app.get();
  const v = s.people.map(p => app.latest(p.id)?.verdict);
  if (s.descent || v.includes('go_down')) return 'alarm';
  if (v.includes('no_higher')) return 'worried';
  const t = app.tempNow();
  if (t != null && t <= app.rules.cold.tipBelowC) return 'cold';
  const h = new Date(app.now()).getHours();
  if (h >= 22 || h < 5) return 'sleepy';
  return 'idle';
}

function Face({ mood }: { mood: Mood }) {
  const eye = (cx: number, rx = 16, ry = 21) => <ellipse className="gf-blink" cx={cx} cy={264} rx={rx} ry={ry} fill={INK} />;
  const line = { fill: 'none', stroke: INK, strokeWidth: 10, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (mood) {
    case 'happy': return <>
      <circle cx={176} cy={306} r={20} fill="#ef8a7a" opacity={0.6} /><circle cx={348} cy={306} r={20} fill="#ef8a7a" opacity={0.6} />
      <path d="M194,272 Q212,246 230,272" {...line} /><path d="M294,272 Q312,246 330,272" {...line} />
      <path d="M234,330 Q262,376 290,330 Z" fill={INK} />
    </>;
    case 'worried': return <>
      <path d="M190,246 L228,234" {...line} strokeWidth={8} /><path d="M334,246 L296,234" {...line} strokeWidth={8} />
      {eye(212, 14, 18)}{eye(312, 14, 18)}
      <path d="M240,346 Q251,336 262,346 Q273,356 284,346" {...line} />
    </>;
    case 'alarm': return <>
      <path d="M192,240 Q212,230 232,238" {...line} strokeWidth={8} /><path d="M332,240 Q312,230 292,238" {...line} strokeWidth={8} />
      <circle cx={212} cy={266} r={21} fill={INK} /><circle cx={312} cy={266} r={21} fill={INK} />
      <circle cx={219} cy={258} r={6} fill="#fff" /><circle cx={319} cy={258} r={6} fill="#fff" />
      <ellipse className="gf-gasp" cx={262} cy={346} rx={15} ry={19} fill={INK} />
    </>;
    case 'cold': return <>
      <circle cx={178} cy={308} r={19} fill="#5d9fd6" opacity={0.8} /><circle cx={346} cy={308} r={19} fill="#5d9fd6" opacity={0.8} />
      <path d="M198,252 L224,264 L198,276" {...line} /><path d="M326,252 L300,264 L326,276" {...line} />
      <path className="gf-chatter" d="M236,342 L245,334 L254,344 L262,334 L270,344 L279,334 L288,342" {...line} strokeWidth={8} />
    </>;
    case 'sleepy': return <>
      <path d="M196,262 Q212,278 228,262" {...line} /><path d="M296,262 Q312,278 328,262" {...line} />
      <ellipse className="gf-snore" cx={262} cy={344} rx={8} ry={10} fill={INK} />
    </>;
    case 'thinking': return <>
      <path d="M298,240 Q318,228 336,238" {...line} strokeWidth={8} />
      <g className="gf-look"><ellipse cx={218} cy={258} rx={14} ry={19} fill={INK} /><ellipse cx={318} cy={258} rx={14} ry={19} fill={INK} /></g>
      <path d="M246,344 Q264,338 282,342" {...line} />
    </>;
    case 'listening': return <>
      {eye(212, 17, 22)}{eye(312, 17, 22)}
      <circle cx={218} cy={256} r={5} fill="#fff" /><circle cx={318} cy={256} r={5} fill="#fff" />
      <path d="M248,340 Q262,352 276,340" {...line} />
    </>;
    default: return <>{eye(212)}{eye(312)}<path d="M242,338 Q262,356 282,338" {...line} /></>;
  }
}

/** Things around the giraffe that carry the mood (snow, Zs, sweat, thought dots, sound waves, sparkles). */
function Around({ mood }: { mood: Mood }) {
  switch (mood) {
    case 'cold': return <>{[[70, 0, 9], [150, 1.6, 7], [420, 0.7, 10], [470, 2.4, 7], [330, 3.3, 8], [230, 4.1, 6]].map(([x, d, r], i) =>
      <circle key={i} className="gf-snow" cx={x} cy={-20} r={r} fill="#fff" style={{ animationDelay: `${d}s`, animationDuration: `${5 + (i % 3)}s` }} />)}
      <ellipse className="gf-puff" cx={262} cy={372} rx={30} ry={18} fill="#fff" /></>;
    case 'sleepy': return <>{[[60, 70], [120, 40], [440, 60], [470, 150], [90, 170]].map(([x, y], i) =>
      <circle key={i} className="gf-star" cx={x} cy={y} r={5} fill="#ffe9a8" style={{ animationDelay: `${i * 0.6}s` }} />)}
      {[0, 1.2, 2.4].map((d, i) => <text key={i} className="gf-z" x={392} y={190} fontSize={40 + i * 8} fontWeight={900} fill="#fff" style={{ animationDelay: `${d}s` }}>z</text>)}</>;
    case 'worried': return <path className="gf-sweat" d="M168,236 Q182,262 168,274 Q154,262 168,236 Z" fill="#5fb3ea" stroke="#fff" strokeWidth={3} />;
    case 'thinking': return <>{[[404, 150, 10], [436, 116, 14], [470, 74, 19]].map(([x, y, r], i) =>
      <circle key={i} className="gf-dot" cx={x} cy={y} r={r} fill="#fff" style={{ animationDelay: `${i * 0.25}s` }} />)}</>;
    case 'listening': return <>{[0, 0.3, 0.6].map((d, i) => <path key={i} className="gf-wave" d={`M${92 - i * 26},${96 - i * 18} Q${128 - i * 22},${150} ${92 - i * 26},${204 + i * 18}`}
      fill="none" stroke="#fff" strokeWidth={11} strokeLinecap="round" style={{ animationDelay: `${d}s` }} />)}</>;
    case 'happy': return <>{[[80, 110, 1], [440, 96, 1.3], [462, 250, 0.8]].map(([x, y, k], i) =>
      <path key={i} className="gf-spark" transform={`translate(${x} ${y}) scale(${k})`} d="M0,-22 Q4,-4 22,0 Q4,4 0,22 Q-4,4 -22,0 Q-4,-4 0,-22 Z" fill="#fff" style={{ animationDelay: `${i * 0.4}s` }} />)}</>;
    case 'alarm': return <>{[72, 440].map((x, i) => <g key={i} className="gf-bang" style={{ animationDelay: `${i * 0.2}s` }}>
      <rect x={x - 7} y={110} width={14} height={46} rx={7} fill="#d23c2f" /><circle cx={x} cy={172} r={8} fill="#d23c2f" /></g>)}</>;
    default: return null;
  }
}

export function Mascot({ mood = 'idle', size = 40, radius, className = '', title }: { mood?: Mood; size?: number; radius?: number; className?: string; title?: string }) {
  const id = useId().replace(/:/g, '');
  return <svg className={`gf m-${mood} ${className}`} viewBox="0 0 512 512" width={size} height={size} role="img" aria-label={title ?? `Thin Air Buddy (${mood})`}
    style={{ borderRadius: radius ?? size * 0.27 }}>
    <defs>
      <radialGradient id={`hd${id}`} cx="42%" cy="35%" r="75%"><stop offset="0" stopColor="#f7cc5d" /><stop offset="1" stopColor="#f6c445" /></radialGradient>
      <linearGradient id={`nk${id}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#f6c445" /><stop offset="1" stopColor="#f5be32" /></linearGradient>
      <radialGradient id={`ht${id}`} cx="40%" cy="25%" r="80%"><stop offset="0" stopColor="#d75448" /><stop offset="1" stopColor="#d23c2f" /></radialGradient>
      <clipPath id={`dm${id}`}><path d="M132,218 C134,66 390,66 392,218 Q262,248 132,218 Z" /></clipPath>
    </defs>
    <rect width="512" height="512" fill={BG[mood]} />
    <g transform="translate(-14,-6)">
      <ellipse cx="80" cy="600" rx="250" ry="170" fill={`url(#nk${id})`} />
      <path d="M150,620 C150,480 185,410 240,330" fill="none" stroke={`url(#nk${id})`} strokeWidth="150" strokeLinecap="round" />
      <ellipse cx="170" cy="470" rx="34" ry="28" fill={INK} /><ellipse cx="208" cy="400" rx="22" ry="19" fill={INK} />
      <ellipse cx="70" cy="500" rx="34" ry="24" fill={INK} /><ellipse cx="200" cy="530" rx="24" ry="20" fill={INK} />
      <g className="gf-head">
        {[144, 380].map((x, i) => <g key={x} className={i ? 'gf-braidR' : 'gf-braidL'}>
          <path d={`M${x},310 L${x},420`} stroke="#a92a22" strokeWidth="16" strokeLinecap="round" />
          <path d={`M${x},316 L${x},416`} stroke="#d23c2f" strokeWidth="16" strokeDasharray="12 10" strokeLinecap="round" />
          <path d={`M${x - 15},424 Q${x},408 ${x + 15},424 L${x + 11},462 Q${x},470 ${x - 11},462 Z`} fill="#d23c2f" />
          <rect x={x - 13} y="418" width="26" height="10" rx="5" fill="#ffcf4a" /></g>)}
        <g className="gf-earL"><ellipse cx="114" cy="232" rx="56" ry="26" fill="#f6c445" transform="rotate(-18 114 232)" /></g>
        <g className="gf-earR"><ellipse cx="410" cy="232" rx="56" ry="26" fill="#f6c445" transform="rotate(18 410 232)" /></g>
        <ellipse cx="262" cy="262" rx="128" ry="120" fill={`url(#hd${id})`} />
        <ellipse cx="262" cy="330" rx="98" ry="64" fill="#f9d884" />
        <path d="M130,212 C124,272 134,308 144,310 C158,302 162,276 162,232 Z" fill="#d23c2f" stroke="#d23c2f" strokeWidth="10" strokeLinejoin="round" />
        <path d="M128,250 C130,272 138,292 138,292" fill="none" stroke="#ffcf4a" strokeWidth="9" strokeLinecap="round" />
        <path d="M394,212 C400,272 390,308 380,310 C366,302 362,276 362,232 Z" fill="#d23c2f" stroke="#d23c2f" strokeWidth="10" strokeLinejoin="round" />
        <path d="M396,250 C394,272 386,292 386,292" fill="none" stroke="#ffcf4a" strokeWidth="9" strokeLinecap="round" />
        <path d="M132,218 C134,66 390,66 392,218 Q262,248 132,218 Z" fill={`url(#ht${id})`} />
        <g clipPath={`url(#dm${id})`}>
          <rect x="122" y="138" width="280" height="9" fill="#ffcf4a" /><rect x="122" y="148" width="280" height="38" fill="#27375a" />
          <polyline points="122,156 142,176 162,156 182,176 202,156 222,176 242,156 262,176 282,156 302,176 322,156 342,176 362,156 382,176 402,156" fill="none" stroke="#ffcf4a" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" />
          <rect x="122" y="187" width="280" height="9" fill="#ffcf4a" />
          {[142, 172, 202, 232, 262, 292, 322, 352, 382].map(x => <circle key={x} cx={x} cy="112" r="5" fill="#ffcf4a" />)}
        </g>
        <path d="M130,214 Q262,248 394,214" fill="none" stroke="#a92a22" strokeWidth="22" strokeLinecap="round" />
        <g className="gf-horn"><rect x="170" y="66" width="30" height="60" rx="15" fill="#f6c445" /><circle cx="185" cy="66" r="26" fill={INK} /></g>
        <g className="gf-horn" style={{ animationDelay: '.15s' }}><rect x="324" y="66" width="30" height="60" rx="15" fill="#f6c445" /><circle cx="339" cy="66" r="26" fill={INK} /></g>
        <g className="gf-pom"><circle cx="262" cy="86" r="30" fill="#d23c2f" /><circle cx="253" cy="77" r="11" fill="#d95b51" /></g>
        <Face mood={mood} />
      </g>
    </g>
    <Around mood={mood} />
  </svg>;
}
