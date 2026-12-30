import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CloudFog,
  CloudRain,
  Compass,
  Eye,
  Pause,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TouchInputState } from '../game/engine';
import type { GameMode, HudPreferences, HudSnapshot } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  mode: GameMode;
  muted: boolean;
  showTouch: boolean;
  prefs: HudPreferences;
  onPause: () => void;
  onToggleMute: () => void;
  onTouchChange: (partial: Partial<TouchInputState>) => void;
  onHookDown: (down: boolean) => void;
  onSlash: () => void;
  onSpear: () => void;
  onCycleSpectate: (dir: 1 | -1 | 0) => void;
  onExitSpectate: () => void;
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function WeatherGlyph({ weather }: { weather: HudSnapshot['currentWeather'] }) {
  if (weather === 'rain') return <CloudRain className="w-4 h-4 text-[#a9c8e2]" />;
  if (weather === 'fog') return <CloudFog className="w-4 h-4 text-[#c8cfd1]" />;
  if (weather === 'sunset') return <Sunset className="w-4 h-4 text-[#f0a862]" />;
  return <Sun className="w-4 h-4 text-[#f5d27b]" />;
}

export function HudOverlay({
  hud,
  mode,
  muted,
  showTouch,
  prefs,
  onPause,
  onToggleMute,
  onTouchChange,
  onHookDown,
  onSlash,
  onSpear,
  onCycleSpectate,
  onExitSpectate,
}: HudOverlayProps) {
  const [hitActive, setHitActive] = useState(false);
  const [dmgActive, setDmgActive] = useState(false);
  const prevHitRef = useRef(0);
  const prevDmgRef = useRef(0);

  // Virtual joystick state
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyIdRef = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (hud.hitMarkerSeq > prevHitRef.current) {
      prevHitRef.current = hud.hitMarkerSeq;
      setHitActive(true);
      const t = window.setTimeout(() => setHitActive(false), 240);
      return () => window.clearTimeout(t);
    }
  }, [hud.hitMarkerSeq]);

  useEffect(() => {
    if (hud.damageSeq > prevDmgRef.current) {
      prevDmgRef.current = hud.damageSeq;
      setDmgActive(true);
      const t = window.setTimeout(() => setDmgActive(false), 430);
      return () => window.clearTimeout(t);
    }
  }, [hud.damageSeq]);

  const handleJoyStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyIdRef.current = e.pointerId;
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    joyIdRef.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onTouchChange({ moveX: 0, moveY: 0 });
  };

  const updateJoy = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    onTouchChange({ moveX: dx / maxR, moveY: -dy / maxR });
  };

  const gasPct = Math.max(0, Math.min(100, (hud.gas / Math.max(1, hud.maxGas)) * 100));
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const bladePct = Math.max(0, Math.min(100, (hud.blade / Math.max(1, hud.maxBlade)) * 100));
  const bossHpPct = Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100));
  const bossArmorPct = hud.bossMaxArmor > 0 ? Math.max(0, Math.min(100, (hud.bossArmor / hud.bossMaxArmor) * 100)) : 0;
  const hqPct =
    hud.hqMaxHp && hud.hqMaxHp > 0
      ? Math.max(0, Math.min(100, ((hud.hqHp ?? 0) / hud.hqMaxHp) * 100))
      : 0;

  const joySizeClass =
    prefs.joystickSize === 'sm'
      ? 'w-24 h-24 sm:w-28 sm:h-28'
      : prefs.joystickSize === 'lg'
        ? 'w-32 h-32 sm:w-36 sm:h-36'
        : 'w-28 h-28 sm:w-32 sm:h-32';
  const knobSizeClass =
    prefs.joystickSize === 'sm'
      ? 'w-9 h-9 sm:w-10 sm:h-10'
      : prefs.joystickSize === 'lg'
        ? 'w-12 h-12 sm:w-14 sm:h-14'
        : 'w-11 h-11 sm:w-12 sm:h-12';
  const btnGapClass =
    prefs.buttonLayout === 'compact'
      ? 'gap-1.5'
      : prefs.buttonLayout === 'spread'
        ? 'gap-3.5'
        : 'gap-2';
  const btnSmallClass =
    prefs.buttonLayout === 'compact'
      ? 'w-12 h-12 sm:w-14 sm:h-14 text-[11px] sm:text-xs'
      : prefs.buttonLayout === 'spread'
        ? 'w-16 h-16 sm:w-[70px] sm:h-[70px] text-xs sm:text-sm'
        : 'w-14 h-14 sm:w-16 sm:h-16 text-xs sm:text-sm';
  const btnLargeClass =
    prefs.buttonLayout === 'compact'
      ? 'w-14 h-14 sm:w-16 sm:h-16 text-xs sm:text-sm'
      : prefs.buttonLayout === 'spread'
        ? 'w-[74px] h-[74px] sm:w-20 sm:h-20 text-sm sm:text-base'
        : 'w-16 h-16 sm:w-[70px] sm:h-[70px] text-sm sm:text-base';
  const isSpectating = Boolean(hud.spectating);
  const modeLabel = hud.isEndless
    ? `Endless W${hud.wave}`
    : mode === 'pvp'
      ? 'Deathmatch'
      : mode === 'boss'
        ? 'Boss Raid'
        : mode === 'survival'
          ? `Survival W${hud.wave}`
          : mode === 'defense'
            ? `Defense ${hud.wave}/${hud.maxWaves}`
            : mode === 'custom'
              ? 'Custom Match'
              : `Wave ${hud.wave}/${hud.maxWaves}`;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* Damage edge flash */}
      {dmgActive && (
        <div
          className="fixed inset-0 pointer-events-none animate-damage-vignette"
          style={{
            boxShadow: 'inset 0 0 90px 28px rgba(185, 28, 28, 0.72)',
          }}
        />
      )}

      {/* Titan Grab Cinematic Red Vignette & Alert */}
      {hud.grabbedByTitan && (
        <div
          className="fixed inset-0 pointer-events-none flex items-start justify-center pt-16 sm:pt-20 animate-pulse"
          style={{
            boxShadow: 'inset 0 0 130px 42px rgba(153, 27, 27, 0.85)',
          }}
        >
          <div className="bg-[#1b0b0b]/88 border border-[#ef4444]/80 rounded-md px-5 py-2 shadow-xl">
            <div className="font-display text-lg sm:text-2xl font-extrabold tracking-wider text-[#fecaca] text-center uppercase">
              Grabbed by Titan!
            </div>
            <div className="text-[11px] text-[#fca5a5] text-center font-medium">
              Allies can slay it to free you before the bite
            </div>
          </div>
        </div>
      )}

      {/* Eaten Spectator Notice */}
      {hud.eatenWaitingRound && !hud.grabbedByTitan && (
        <div className="fixed inset-x-0 top-16 sm:top-20 pointer-events-none flex justify-center">
          <div className="bg-[#14181d]/88 border border-[#d99b26]/70 rounded-md px-4 py-2 text-center shadow-lg">
            <div className="font-display text-base sm:text-lg font-bold tracking-wide text-[#fbbf24]">
              Devoured · Respawning Next Round
            </div>
            <div className="text-[11px] text-[#f3efe6]/75">
              Watching surviving squadmates hold the line
            </div>
          </div>
        </div>
      )}

      {/* World-projected ODM Anchor markers & Nape Weak-Spot Lock (hidden while spectating) */}
      {!isSpectating && hud.reticle.hasLeftAnchor && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 w-5 h-5 border-2 rounded-sm transition-opacity duration-75"
          style={{
            left: `${hud.reticle.leftScreenX}%`,
            top: `${hud.reticle.leftScreenY}%`,
            borderColor: hud.reticle.leftHooked ? '#d99b26' : 'rgba(243,239,230,0.68)',
          }}
        />
      )}
      {!isSpectating && hud.reticle.hasRightAnchor && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 w-5 h-5 border-2 rounded-sm transition-opacity duration-75"
          style={{
            left: `${hud.reticle.rightScreenX}%`,
            top: `${hud.reticle.rightScreenY}%`,
            borderColor: hud.reticle.rightHooked ? '#d99b26' : 'rgba(243,239,230,0.68)',
          }}
        />
      )}
      {!isSpectating && hud.reticle.napeDistance < 46 && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
          style={{
            left: `${hud.reticle.napeScreenX}%`,
            top: `${hud.reticle.napeScreenY}%`,
          }}
        >
          <div
            className="w-10 h-10 rounded-full border-2 flex items-center justify-center"
            style={{
              borderColor: hud.reticle.napeLocked ? '#ef4444' : 'rgba(217,155,38,0.85)',
              background: hud.reticle.napeLocked ? 'rgba(185,28,28,0.18)' : 'transparent',
            }}
          >
            <div className="w-1.5 h-1.5 rounded-full bg-[#ef4444]" />
          </div>
          <span className="font-mono-num text-[10px] font-bold tracking-wide text-[#f3efe6] bg-[#14181d]/80 px-1.5 mt-0.5 rounded-sm">
            {hud.reticle.targetLabel} · {hud.reticle.napeDistance}m
          </span>
        </div>
      )}

      {/* Overhead Bot / Scout Health Bars (always shown in Spectator mode) */}
      {(prefs.showScoutMarkers || isSpectating) &&
        hud.scoutMarkers.map((m) => {
          const barColor = m.grabbed
            ? 'bg-[#ef4444] animate-pulse'
            : m.isEnemy
              ? 'bg-[#ef4444]'
              : m.hpPct > 60
                ? 'bg-[#4ade80]'
                : m.hpPct > 25
                  ? 'bg-[#fbbf24]'
                  : 'bg-[#ef4444]';
          const borderColor = m.grabbed
            ? 'border-[#ef4444]/85 text-[#fecaca]'
            : m.isEnemy
              ? 'border-[#ef4444]/60 text-[#fecaca]'
              : m.hpPct <= 25
                ? 'border-[#ef4444]/65 text-[#fee2e2]'
                : 'border-[#4ade80]/50 text-[#dcfce7]';
          return (
            <div
              key={m.id}
              className="fixed -translate-x-1/2 -translate-y-full flex flex-col items-center"
              style={{
                left: `${m.screenX}%`,
                top: `${m.screenY}%`,
                opacity: isSpectating ? 1 : prefs.opacity,
              }}
            >
              <div
                className={`flex items-center gap-1.5 text-[10px] font-semibold tracking-wide px-1.5 py-0.5 rounded-sm bg-[#14181d]/86 border ${borderColor} whitespace-nowrap shadow-sm`}
              >
                <span>{m.name}</span>
                {m.grabbed ? (
                  <span className="text-[9px] font-extrabold text-[#fca5a5] uppercase animate-pulse">
                    GRABBED
                  </span>
                ) : (
                  <span className="font-mono-num text-[9px] text-[#f3efe6]/80">
                    {m.hp}/{m.maxHp}
                  </span>
                )}
                <span className="font-mono-num text-[9px] text-[#f3efe6]/55">{m.distance}m</span>
              </div>
              <div className="w-16 sm:w-20 h-2 bg-[#0d1115]/90 border border-white/25 rounded-sm overflow-hidden mt-0.5 shadow">
                <div
                  className={`h-full transition-[width] duration-150 ${barColor}`}
                  style={{ width: `${m.hpPct}%` }}
                />
              </div>
            </div>
          );
        })}

      {/* Off-screen Threat Directional Indicator (hidden while spectating) */}
      {!isSpectating && prefs.showThreatIndicator && hud.threatDir !== 'none' && (
        <div
          className={`fixed flex items-center gap-1 px-2 py-1 rounded bg-[#7f1d1d]/86 border border-[#f87171]/60 text-[10px] font-mono-num font-bold text-[#fef2f2] whitespace-nowrap ${
            hud.threatDir === 'left'
              ? 'left-2 top-1/2 -translate-y-1/2 ml-safe'
              : hud.threatDir === 'right'
                ? 'right-2 top-1/2 -translate-y-1/2 mr-safe'
                : 'top-[36%] left-1/2 -translate-x-1/2'
          }`}
          style={{ opacity: prefs.opacity }}
        >
          {hud.threatDir === 'left' && <span>◀</span>}
          <span>
            {hud.threatLabel} {hud.threatDistance}m
          </span>
          {hud.threatDir === 'right' && <span>▶</span>}
          {hud.threatDir === 'behind' && <span>▼</span>}
        </div>
      )}

      {/* Center Reticle & Hit Flash (hidden while spectating) */}
      {!isSpectating && (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="relative flex items-center justify-center w-10 h-10">
          {prefs.reticleStyle === 'ring' && (
            <div
              className="w-3.5 h-3.5 rounded-full border-2 ring-1 ring-[#14181d]/85 shadow-sm"
              style={{ borderColor: prefs.reticleColor }}
            />
          )}
          {prefs.reticleStyle === 'dot' && (
            <div
              className="w-2.5 h-2.5 rounded-full ring-2 ring-[#14181d]/90 shadow-sm"
              style={{ backgroundColor: prefs.reticleColor }}
            />
          )}
          {prefs.reticleStyle === 'cross' && (
            <svg width="24" height="24" viewBox="0 0 24 24" className="drop-shadow-[0_0_2px_rgba(20,24,29,0.95)]">
              <path
                d="M12 2V8M12 16V22M2 12H8M16 12H22"
                stroke="#14181d"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <path
                d="M12 2V8M12 16V22M2 12H8M16 12H22"
                stroke={prefs.reticleColor}
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          )}
          {hitActive && (
            <svg
              width="38"
              height="38"
              viewBox="0 0 38 38"
              className="absolute inset-0 m-auto animate-hit-flash"
            >
              <path
                d="M7 7L14 14M31 7L24 14M7 31L14 24M31 31L24 24"
                stroke={hud.hitMarkerCrit ? '#ef4444' : prefs.reticleColor}
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>
      </div>
      )}

      {/* Top Row Perimeter Clusters */}
      <div className="flex items-start justify-between gap-2 pt-safe pl-safe pr-safe">
        {/* Top-left: Squad roster & Wave */}
        <div
          className="flex flex-col gap-1.5 max-w-[38vw] sm:max-w-[44vw] origin-top-left"
          style={{ opacity: prefs.opacity, transform: `scale(${prefs.scale})` }}
        >
          <div className="bg-[#14181d]/78 border border-white/10 rounded-md px-2.5 py-1.5 flex items-center gap-2.5">
            <span className="font-display text-sm font-bold tracking-wide text-[#d99b26] whitespace-nowrap">
              {modeLabel}
            </span>
            <span className="text-white/30" aria-hidden="true">|</span>
            <span className="font-mono-num text-xs text-[#f3efe6] whitespace-nowrap">
              {mode === 'pvp' ? `${hud.kills} K` : `${hud.titansRemaining} Left`}
            </span>
          </div>

          {(prefs.showSquad || isSpectating) && (
            <div className="hidden [@media(min-height:460px)]:flex flex-col gap-1">
              {hud.squad
                .filter((m) => !(isSpectating && m.isLocal))
                .map((m) => {
                  const pct = Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100));
                  const barCls = !m.alive
                    ? 'bg-[#b91c1c]'
                    : pct > 60
                      ? 'bg-[#4ade80]'
                      : pct > 25
                        ? 'bg-[#fbbf24]'
                        : 'bg-[#ef4444]';
                  return (
                    <div
                      key={m.id}
                      className="bg-[#14181d]/76 border border-white/10 rounded px-2 py-1 flex items-center gap-2 min-w-[162px]"
                    >
                      <span className={`text-[11px] font-medium truncate max-w-[78px] ${m.isLocal ? 'text-[#d99b26]' : 'text-[#f3efe6]/90'}`}>
                        {m.name}
                      </span>
                      {m.grabbed ? (
                        <span className="flex-1 text-[9px] font-bold uppercase tracking-wider text-[#fca5a5] animate-pulse text-center">
                          GRABBED
                        </span>
                      ) : m.eaten ? (
                        <span className="flex-1 text-[9px] font-bold uppercase tracking-wider text-[#ef4444]/90 text-center">
                          EATEN
                        </span>
                      ) : (
                        <div className="flex-1 h-1.5 bg-white/15 rounded-sm overflow-hidden">
                          <div
                            className={`h-full transition-[width] duration-150 ${barCls}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                      <span className="font-mono-num text-[10px] text-[#f3efe6]/80">{m.kills}K</span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* Top-center: Boss Health & Armor Bar OR Defense HQ Integrity */}
        {hud.bossActive ? (
          <div
            className="flex-1 max-w-[220px] sm:max-w-[320px] mx-1 sm:mx-2 bg-[#14181d]/82 border border-[#b91c1c]/50 rounded-md px-2.5 sm:px-3 py-1.5"
            style={{ opacity: prefs.opacity }}
          >
            <div className="flex items-center justify-between text-[11px] mb-1 gap-2">
              <span className="font-display font-bold tracking-wide text-[#f3efe6] text-xs sm:text-sm truncate">
                {hud.bossName}
              </span>
              <span className="font-mono-num text-[#f3efe6]/80 whitespace-nowrap">
                {hud.bossHp}/{hud.bossMaxHp}
              </span>
            </div>
            <div className="h-2 bg-white/15 rounded-sm overflow-hidden">
              <div
                className="h-full bg-[#b91c1c] transition-[width] duration-100"
                style={{ width: `${bossHpPct}%` }}
              />
            </div>
            {hud.bossMaxArmor > 0 && (
              <div className="h-1.5 bg-white/10 rounded-sm overflow-hidden mt-1">
                <div
                  className="h-full bg-[#d99b26] transition-[width] duration-100"
                  style={{ width: `${bossArmorPct}%` }}
                />
              </div>
            )}
            {hud.bossTelegraph && (
              <div className="text-[10px] sm:text-[11px] font-semibold text-[#fbbf24] mt-1 text-center leading-tight">
                {hud.bossTelegraph}
              </div>
            )}
          </div>
        ) : (
          mode === 'defense' &&
          hud.hqMaxHp !== undefined && (
            <div
              className="flex-1 max-w-[210px] sm:max-w-[290px] mx-1 sm:mx-2 bg-[#14181d]/82 border border-[#4ade80]/45 rounded-md px-2.5 py-1.5"
              style={{ opacity: prefs.opacity }}
            >
              <div className="flex items-center justify-between text-[11px] mb-1 gap-2">
                <span className="font-display font-bold tracking-wide text-[#dcfce7] text-xs sm:text-sm truncate">
                  Supply HQ
                </span>
                <span className="font-mono-num text-[#4ade80] whitespace-nowrap">
                  {Math.round(hqPct)}%
                </span>
              </div>
              <div className="h-2 bg-white/15 rounded-sm overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-150 ${hqPct > 35 ? 'bg-[#4ade80]' : 'bg-[#ef4444]'}`}
                  style={{ width: `${hqPct}%` }}
                />
              </div>
            </div>
          )
        )}

        {/* Top-right: Timer, Score, Weather, Mute, Pause */}
        <div
          className="flex items-center gap-1.5 origin-top-right"
          style={{ opacity: prefs.opacity, transform: `scale(${prefs.scale})` }}
        >
          <div className="bg-[#14181d]/78 border border-white/10 rounded-md px-2.5 py-1.5 flex items-center gap-2">
            <WeatherGlyph weather={hud.currentWeather} />
            <span className="font-mono-num text-xs text-[#f3efe6] whitespace-nowrap">
              {formatClock(hud.timeRemaining)}
            </span>
            <span className="text-white/25 hidden sm:inline" aria-hidden="true">|</span>
            <span className="font-mono-num text-xs text-[#d99b26] hidden sm:inline whitespace-nowrap">
              {hud.score}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="pointer-events-auto min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md bg-[#14181d]/80 border border-white/12 text-[#f3efe6] active:scale-95"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onPause}
            aria-label="Pause game"
            className="pointer-events-auto min-w-[44px] min-h-[44px] flex items-center justify-center rounded-md bg-[#14181d]/80 border border-white/12 text-[#f3efe6] active:scale-95"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Transient Event Banner (placed cleanly below Boss bar) */}
      {hud.eventBanner && (
        <div className="fixed top-[28%] left-1/2 -translate-x-1/2 bg-[#14181d]/86 border border-[#d99b26]/55 px-4 py-1.5 rounded-md">
          <span className="font-display text-base sm:text-lg font-bold tracking-wide text-[#f3efe6] whitespace-nowrap">
            {hud.eventBanner}
          </span>
        </div>
      )}

      {/* Top-center Spectator Banner */}
      {isSpectating && (
        <div className="fixed top-2 sm:top-3 left-1/2 -translate-x-1/2 pointer-events-none">
          <div className="bg-[#14181d]/86 border border-[#38bdf8]/60 rounded-md px-3.5 py-1 flex items-center gap-2 shadow-lg">
            <Eye className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span className="font-display text-xs sm:text-sm font-bold tracking-wider text-[#e0f2fe] uppercase whitespace-nowrap">
              {hud.spectateTargetName ? `Following ${hud.spectateTargetName}` : 'Spectator · Free Cam'}
            </span>
          </div>
        </div>
      )}

      {/* Supply Refill Nearby Hint */}
      {!isSpectating && hud.nearSupply && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 bg-[#1b3a29]/90 border border-[#4ade80]/50 px-3 py-1 rounded text-xs font-medium text-[#e9fce9] whitespace-nowrap ${
            showTouch ? 'bottom-16' : 'bottom-14'
          }`}
        >
          Green Flare Depot · Refill Active
        </div>
      )}

      {isSpectating ? (
        <>
          {/* Spectator Bottom Control Bar */}
          <div className="fixed bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 pb-safe flex flex-col items-center gap-1.5 pointer-events-auto">
            <div className="flex items-center gap-1.5 bg-[#14181d]/88 border border-white/15 rounded-md px-2 py-1.5 shadow-xl">
              <button
                type="button"
                onClick={() => onCycleSpectate(-1)}
                aria-label="Previous bot"
                className="min-w-[38px] h-9 px-2 rounded bg-white/8 hover:bg-white/16 text-[#f3efe6] flex items-center justify-center active:scale-95"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onCycleSpectate(0)}
                className={`h-9 px-3 rounded text-xs font-semibold flex items-center gap-1.5 active:scale-95 whitespace-nowrap ${
                  !hud.spectateTargetName
                    ? 'bg-[#38bdf8] text-[#0d1115]'
                    : 'bg-white/8 hover:bg-white/16 text-[#f3efe6]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                Free Cam
              </button>
              <button
                type="button"
                onClick={() => onCycleSpectate(1)}
                aria-label="Next bot"
                className="min-w-[38px] h-9 px-2 rounded bg-white/8 hover:bg-white/16 text-[#f3efe6] flex items-center justify-center active:scale-95"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="w-px h-5 bg-white/15 mx-0.5" />
              <button
                type="button"
                onClick={onExitSpectate}
                className="h-9 px-3 rounded bg-[#d99b26] text-[#14181d] text-xs font-bold active:scale-95 whitespace-nowrap"
              >
                Exit
              </button>
            </div>
            {!showTouch && (
              <div className="text-[10px] text-[#f3efe6]/70 bg-[#14181d]/65 px-2.5 py-0.5 rounded whitespace-nowrap">
                WASD Move · Space/Shift Up-Down · Drag Look · V Follow Bot
              </div>
            )}
          </div>

          {/* Mobile Spectator Free-Cam Joystick + Up/Down Altitude Controls */}
          {showTouch && (
            <div className="fixed bottom-0 left-0 right-0 flex items-end justify-between pb-safe pl-safe pr-safe pointer-events-none">
              <div
                ref={joyBaseRef}
                onPointerDown={handleJoyStart}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyEnd}
                onPointerCancel={handleJoyEnd}
                className={`pointer-events-auto touch-pad relative ${joySizeClass} rounded-full border-2 border-[#38bdf8]/40 bg-[#14181d]/48 flex items-center justify-center mb-1 origin-bottom-left`}
                aria-label="Spectator move joystick"
              >
                <div
                  className={`${knobSizeClass} rounded-full bg-[#e0f2fe]/85 border-2 border-[#38bdf8]`}
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>

              <div className="pointer-events-auto flex flex-col gap-2 mb-1">
                <button
                  type="button"
                  onPointerDown={(e) => { e.stopPropagation(); onTouchChange({ upHeld: true }); }}
                  onPointerUp={(e) => { e.stopPropagation(); onTouchChange({ upHeld: false }); }}
                  onPointerCancel={() => onTouchChange({ upHeld: false })}
                  className="touch-pad w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#1e4b63]/88 border-2 border-[#38bdf8]/80 font-display font-bold text-xs sm:text-sm text-[#e0f2fe] active:scale-95"
                >
                  UP
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => { e.stopPropagation(); onTouchChange({ downHeld: true }); }}
                  onPointerUp={(e) => { e.stopPropagation(); onTouchChange({ downHeld: false }); }}
                  onPointerCancel={() => onTouchChange({ downHeld: false })}
                  className="touch-pad w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#1c242e]/88 border-2 border-white/40 font-display font-bold text-xs sm:text-sm text-[#f3efe6] active:scale-95"
                >
                  DOWN
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Landscape Bottom-Center Compact Vital Strip (HP / GAS / BLD visible on all landscape widths) */}
          <div
            className={`fixed pb-safe flex items-center gap-2 origin-bottom ${
              showTouch
                ? 'bottom-2 left-1/2 -translate-x-1/2'
                : 'bottom-3 left-0 right-0 justify-between pl-safe pr-safe'
            }`}
            style={{
              opacity: prefs.opacity,
              transform: showTouch ? `translateX(-50%) scale(${prefs.scale})` : `scale(${prefs.scale})`,
            }}
          >
            <div className="bg-[#14181d]/80 border border-white/12 rounded-md px-2 sm:px-2.5 py-1.5 flex items-center gap-2 sm:gap-3">
              <div className="flex flex-col gap-0.5 w-14 sm:w-20 md:w-24">
                <div className="flex items-center justify-between text-[9px] sm:text-[10px] leading-none">
                  <span className="text-[#f3efe6]/75">HP</span>
                  <span className="font-mono-num text-[#f3efe6]">{hud.hp}</span>
                </div>
                <div className="h-1.5 bg-white/15 rounded-sm overflow-hidden">
                  <div className="h-full bg-[#3f8f65] transition-[width] duration-100" style={{ width: `${hpPct}%` }} />
                </div>
              </div>

              <div className="flex flex-col gap-0.5 w-14 sm:w-20 md:w-24">
                <div className="flex items-center justify-between text-[9px] sm:text-[10px] leading-none">
                  <span className="text-[#f3efe6]/75">GAS</span>
                  <span className="font-mono-num text-[#7dd3fc]">{hud.gas}%</span>
                </div>
                <div className="h-1.5 bg-white/15 rounded-sm overflow-hidden">
                  <div className="h-full bg-[#38bdf8] transition-[width] duration-100" style={{ width: `${gasPct}%` }} />
                </div>
              </div>

              <div className="flex flex-col gap-0.5 w-14 sm:w-20 md:w-24">
                <div className="flex items-center justify-between text-[9px] sm:text-[10px] leading-none">
                  <span className="text-[#f3efe6]/75">BLD {hud.bladeStocks}×</span>
                  <span className="font-mono-num text-[#f3efe6]">{hud.blade}%</span>
                </div>
                <div className="h-1.5 bg-white/15 rounded-sm overflow-hidden">
                  <div className="h-full bg-[#e2e8f0] transition-[width] duration-100" style={{ width: `${bladePct}%` }} />
                </div>
              </div>
            </div>

            {/* Speedometer & Thunder Spears cluster */}
            <div className="bg-[#14181d]/80 border border-white/12 rounded-md px-2 sm:px-2.5 py-1.5 flex items-center gap-2">
              {prefs.showSpeedometer && (
                <>
                  <div className="text-right">
                    <div className="font-mono-num text-xs sm:text-base font-bold leading-none text-[#f3efe6]">
                      {hud.speedKmh}
                    </div>
                    <div className="text-[9px] text-[#f3efe6]/65 mt-0.5">km/h</div>
                  </div>
                  <div className="w-px h-5 bg-white/15" />
                </>
              )}
              <div className="text-right">
                <div className="font-mono-num text-xs sm:text-base font-bold leading-none text-[#d99b26]">
                  {hud.spears}
                </div>
                <div className="text-[9px] text-[#f3efe6]/65 mt-0.5">Spear</div>
              </div>
            </div>
          </div>

          {/* Ergonomic Landscape Mobile Thumb Controls (Left-handed swap supported) */}
          {showTouch && (
            <div
              className={`fixed bottom-0 left-0 right-0 flex items-end justify-between pb-safe pl-safe pr-safe pointer-events-none ${
                prefs.swapSides ? 'flex-row-reverse' : 'flex-row'
              }`}
              style={{ opacity: prefs.opacity }}
            >
              {/* Virtual Joystick */}
              <div
                ref={joyBaseRef}
                onPointerDown={handleJoyStart}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyEnd}
                onPointerCancel={handleJoyEnd}
                className={`pointer-events-auto touch-pad relative ${joySizeClass} rounded-full border-2 border-white/25 bg-[#14181d]/48 flex items-center justify-center mb-1 ${
                  prefs.swapSides ? 'origin-bottom-right' : 'origin-bottom-left'
                }`}
                aria-label="Move joystick"
              >
                <div
                  className={`${knobSizeClass} rounded-full bg-[#f3efe6]/85 border-2 border-[#d99b26]`}
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>

              {/* Thumb Action Cluster */}
              <div
                className={`pointer-events-auto flex flex-col mb-1 ${btnGapClass} ${
                  prefs.swapSides ? 'items-start origin-bottom-left' : 'items-end origin-bottom-right'
                }`}
              >
                <div className={`flex items-center ${btnGapClass}`}>
                  <button
                    type="button"
                    onPointerDown={(e) => { e.stopPropagation(); onTouchChange({ boostHeld: true }); }}
                    onPointerUp={(e) => { e.stopPropagation(); onTouchChange({ boostHeld: false }); }}
                    onPointerCancel={() => onTouchChange({ boostHeld: false })}
                    className={`touch-pad ${btnSmallClass} rounded-full bg-[#1e4b63]/86 border-2 border-[#38bdf8]/75 font-display font-bold tracking-wide text-[#f3efe6] active:scale-95`}
                  >
                    BOOST
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => { e.stopPropagation(); onSpear(); }}
                    className={`touch-pad ${btnSmallClass} rounded-full bg-[#5c3d15]/88 border-2 border-[#d99b26]/85 font-display font-bold tracking-wide text-[#f3efe6] active:scale-95`}
                  >
                    SPEAR
                  </button>
                </div>
                <div className={`flex items-center ${btnGapClass}`}>
                  <button
                    type="button"
                    onPointerDown={(e) => { e.stopPropagation(); onHookDown(true); }}
                    onPointerUp={(e) => { e.stopPropagation(); onHookDown(false); }}
                    onPointerCancel={() => onHookDown(false)}
                    className={`touch-pad ${btnLargeClass} rounded-full bg-[#2f5d4a]/90 border-2 border-[#f3efe6]/70 font-display font-bold tracking-wide text-[#f3efe6] active:scale-95`}
                  >
                    HOOK
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => { e.stopPropagation(); onSlash(); }}
                    className={`touch-pad ${btnLargeClass} rounded-full bg-[#991b1b]/92 border-2 border-[#fca5a5]/80 font-display font-bold tracking-wide text-[#f3efe6] active:scale-95`}
                  >
                    SLASH
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
