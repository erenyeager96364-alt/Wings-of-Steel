import { useEffect, useState } from 'react';

const TACTICAL_TIPS = [
  'Whip past hooked buildings to slingshot forward without losing momentum.',
  'Thunder Spears shatter Armored Titan plates — follow up with a nape slash.',
  'Low HP scouts face up to a 97% Titan grab chance. Stay airborne!',
  'When a Titan grabs a teammate, rush its nape to rescue them before the bite.',
  'Dual-hook a Titan’s shoulders for a blazing high-speed corkscrew strike.',
  'Use Spectator Mode to free-fly across the map or follow bots up close.',
];

interface LoadingScreenProps {
  visible: boolean;
  progress: number;
  label: string;
}

export function LoadingScreen({ visible, progress, label }: LoadingScreenProps) {
  const [rendered, setRendered] = useState(visible);
  const [fading, setFading] = useState(false);
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * TACTICAL_TIPS.length));

  useEffect(() => {
    if (visible) {
      setRendered(true);
      setFading(false);
      return;
    }
    setFading(true);
    const t = window.setTimeout(() => {
      setRendered(false);
      setFading(false);
    }, 460);
    return () => window.clearTimeout(t);
  }, [visible]);

  useEffect(() => {
    if (!rendered) return;
    const interval = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % TACTICAL_TIPS.length);
    }, 3200);
    return () => window.clearInterval(interval);
  }, [rendered]);

  if (!rendered) return null;

  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-5 sm:p-8 transition-opacity duration-450 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #202832 0%, #14181d 58%, #0c0f13 100%)',
      }}
      role="status"
      aria-live="polite"
      aria-label="Loading Wings of Steel"
    >
      {/* Subtle diagonal steel-sheen accent lines */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(-35deg, #f3efe6 0px, #f3efe6 1px, transparent 1px, transparent 36px)',
        }}
      />

      <div className="relative z-10 w-full max-w-[420px] flex flex-col items-center gap-4 sm:gap-5">
        {/* Centered crest + title lockup */}
        <div className="flex flex-col items-center gap-2 text-center select-none">
          <svg
            width="64"
            height="58"
            viewBox="0 0 64 58"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-12 h-11 sm:w-16 sm:h-14 drop-shadow-[0_6px_20px_rgba(217,155,38,0.28)]"
            aria-hidden="true"
          >
            <path
              d="M32 4L56 12V28C56 41.5 45.2 50.8 32 55C18.8 50.8 8 41.5 8 28V12L32 4Z"
              fill="#1b2228"
              stroke="#d99b26"
              strokeWidth="2.5"
            />
            <path d="M31 15L14 19L19 25L15 31L27 29L31 35" fill="#f3efe6" />
            <path d="M33 15L50 19L45 25L49 31L37 29L33 35" fill="#2f5d4a" />
            <path d="M22 44L41 18" stroke="#e4ecf2" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M42 44L23 18" stroke="#b91c1c" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="32" cy="31" r="3" fill="#d99b26" />
          </svg>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight leading-none text-[#f3efe6]">
            WINGS OF <span className="text-[#d99b26]">STEEL</span>
          </h1>
        </div>

        <div className="w-full flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs px-0.5">
            <span className="font-medium tracking-wider text-[#f3efe6]/85 uppercase text-[10px] sm:text-[11px]">
              {label}
            </span>
            <span className="font-mono-num font-bold text-[#d99b26]">{clamped}%</span>
          </div>

          <div className="relative w-full h-2.5 bg-[#0c0f13] border border-white/15 rounded-sm overflow-hidden shadow-inner">
            <div
              className="h-full transition-[width] duration-200 ease-out rounded-sm"
              style={{
                width: `${clamped}%`,
                background: 'linear-gradient(90deg, #2f5d4a 0%, #4ade80 38%, #d99b26 100%)',
              }}
            />
            <div className="absolute inset-y-0 left-0 animate-loading-sheen pointer-events-none" />
          </div>
        </div>

        <p className="text-[11px] sm:text-xs text-[#f3efe6]/62 text-center leading-relaxed max-w-[38ch] min-h-[2.4rem]">
          {TACTICAL_TIPS[tipIndex]}
        </p>
      </div>
    </div>
  );
}
