import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Palette,
  Play,
  Settings,
  Smartphone,
  Trophy,
  Users,
} from 'lucide-react';
import { HudOverlay } from './components/HudOverlay';
import { LoadingScreen } from './components/LoadingScreen';
import {
  CustomizeModal,
  LeaderboardModal,
  MultiplayerModal,
  PauseModal,
  ResultModal,
  SettingsModal,
} from './components/Modals';
import { TitleEmblem } from './components/TitleEmblem';
import { WingsOfSteelEngine, type TouchInputState } from './game/engine';
import { MultiplayerClient } from './game/net';
import {
  fetchGlobalLeaderboard,
  flushPendingScores,
  loadCustomization,
  loadSettings,
  recordMatchScore,
  saveCustomization,
  saveSettings,
} from './game/storage';
import type {
  ActiveModal,
  GameMode,
  GameSettings,
  HudSnapshot,
  LeaderboardEntry,
  MatchConfig,
  MatchResult,
  PlayerCustomization,
  RoomStatePayload,
  ScreenState,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  maxHp: 100,
  gas: 100,
  maxGas: 100,
  blade: 100,
  maxBlade: 100,
  bladeStocks: 4,
  spears: 3,
  maxSpears: 3,
  speedKmh: 0,
  kills: 0,
  deaths: 0,
  score: 0,
  combo: 0,
  comboTimer: 0,
  wave: 1,
  maxWaves: 3,
  titansRemaining: 0,
  timeRemaining: 240,
  elapsedTime: 0,
  currentWeather: 'sunset',
  bossActive: false,
  bossName: '',
  bossHp: 0,
  bossMaxHp: 1,
  bossArmor: 0,
  bossMaxArmor: 0,
  bossTelegraph: '',
  squad: [],
  reticle: {
    hasLeftAnchor: false,
    hasRightAnchor: false,
    leftScreenX: 50,
    leftScreenY: 50,
    rightScreenX: 50,
    rightScreenY: 50,
    leftHooked: false,
    rightHooked: false,
    napeLocked: false,
    napeScreenX: 50,
    napeScreenY: 50,
    napeDistance: 999,
    targetIsPlayer: false,
    targetLabel: '',
  },
  threatDir: 'none',
  threatDistance: 0,
  threatLabel: '',
  scoutMarkers: [],
  nearSupply: false,
  eventBanner: '',
  hitMarkerSeq: 0,
  hitMarkerCrit: false,
  damageSeq: 0,
  connectedPlayers: 1,
  roomCode: null,
  isOffline: true,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WingsOfSteelEngine | null>(null);
  const netRef = useRef<MultiplayerClient | null>(null);

  const [screen, setScreen] = useState<ScreenState>('title');
  const [modal, setModal] = useState<ActiveModal>('none');
  const [loading, setLoading] = useState({
    visible: true,
    progress: 18,
    label: 'Inspecting ODM gear…',
  });
  const deployTimerRef = useRef<number | null>(null);
  const [customization, setCustomization] = useState<PlayerCustomization>(() => loadCustomization());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [settingsTab, setSettingsTab] = useState<'general' | 'hud'>('general');
  const [matchConfig, setMatchConfig] = useState<MatchConfig>({
    mode: 'coop',
    mapId: 'shiganshina',
    weather: 'dynamic',
    online: false,
    roomCode: null,
    fillBots: true,
    targetKills: 8,
    customTeammates: 3,
    customTitans: 10,
    customTitanMix: 'mixed',
    customIncludeBoss: true,
  });

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [lastRank, setLastRank] = useState<number | null>(null);

  // Multiplayer room state
  const [netConnected, setNetConnected] = useState(false);
  const [netTransport, setNetTransport] = useState<'ws' | 'lan-ws' | 'lan-p2p' | 'none'>('none');
  const [room, setRoom] = useState<RoomStatePayload | null>(null);
  const [roomError, setRoomError] = useState('');

  // Leaderboard state
  const [lbMode, setLbMode] = useState<GameMode>('coop');
  const [lbEntries, setLbEntries] = useState<LeaderboardEntry[]>([]);
  const [lbOnline, setLbOnline] = useState(true);
  const [lbLoading, setLbLoading] = useState(false);

  const customizationRef = useRef(customization);
  customizationRef.current = customization;

  const isTouchDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  }, []);

  const showTouch =
    settings.touchControls === 'on' || (settings.touchControls === 'auto' && isTouchDevice);

  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth && window.innerWidth < 768 : false
  );
  const [dismissRotate, setDismissRotate] = useState(false);

  useEffect(() => {
    const check = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 768;
      setIsPortrait(portrait);
      if (!portrait) setDismissRotate(false);
    };
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  const tryLockLandscape = useCallback(() => {
    if (!isTouchDevice) return;
    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      const reqFs = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
      if (reqFs && !document.fullscreenElement) {
        Promise.resolve(reqFs.call(docEl)).catch(() => {});
      }
    } catch {
      // ignore
    }
    try {
      const orient = window.screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      orient?.lock?.('landscape')?.catch(() => {});
    } catch {
      // iOS Safari may block programmatic orientation lock outside PWA
    }
  }, [isTouchDevice]);

  const tryLockLandscapeRef = useRef(tryLockLandscape);
  tryLockLandscapeRef.current = tryLockLandscape;

  // Mount isolated Three.js engine once (zero React loop teardown)
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const net = new MultiplayerClient();
    netRef.current = net;

    const t1 = window.setTimeout(() => {
      setLoading((prev) => (prev.visible && prev.progress < 52 ? { ...prev, progress: 52, label: 'Building district geometry…' } : prev));
    }, 120);
    const t2 = window.setTimeout(() => {
      setLoading((prev) => (prev.visible && prev.progress < 80 ? { ...prev, progress: 80, label: 'Sealing outer gates…' } : prev));
    }, 320);
    let dismissed = false;
    const finishBoot = () => {
      if (dismissed) return;
      dismissed = true;
      setLoading({ visible: true, progress: 100, label: 'Ready for deployment' });
      window.setTimeout(() => {
        setLoading((prev) => ({ ...prev, visible: false }));
      }, 280);
    };
    const safetyTimer = window.setTimeout(finishBoot, 2200);

    const engine = new WingsOfSteelEngine(
      mount,
      net,
      loadCustomization(),
      loadSettings(),
      {
        onReady: finishBoot,
        onHudUpdate: (snap) => setHud(snap),
        onMatchEnd: async (res) => {
          setScreen(res.victory ? 'victory' : 'defeat');
          setResult(res);
          const { synced, rank } = await recordMatchScore({
            callsign: customizationRef.current.callsign,
            mode: res.mode,
            mapId: res.mapId,
            loadout: customizationRef.current.loadout,
            score: res.score,
            kills: res.kills,
            elapsedTime: res.elapsedTime,
          });
          setLastRank(rank);
          setResult((prev) => (prev ? { ...prev, syncedToGlobal: synced } : prev));
        },
        onPauseRequest: () => {
          setScreen((prev) => {
            if (prev === 'playing') {
              engine.setPaused(true);
              return 'paused';
            }
            if (prev === 'paused') {
              engine.setPaused(false);
              return 'playing';
            }
            return prev;
          });
        },
      }
    );
    engineRef.current = engine;

    // Try opportunistic background sync of offline scores & WS probe
    void flushPendingScores();
    void net.connect().then((ok) => setNetConnected(ok));

    net.setListeners({
      onStatus: (ok: boolean, transport?: 'ws' | 'lan-ws' | 'lan-p2p' | 'none') => {
        setNetConnected(ok);
        setNetTransport(transport ?? (ok ? 'ws' : 'none'));
      },
      onRoomState: (r: RoomStatePayload) => {
        setRoom(r);
        setRoomError('');
      },
      onRoomError: (msg: string) => setRoomError(msg),
      onRoomStarted: (r: RoomStatePayload) => {
        tryLockLandscapeRef.current();
        const cfg: MatchConfig = {
          mode: r.mode,
          mapId: r.mapId,
          weather: r.weather,
          online: true,
          roomCode: r.code,
          fillBots: r.fillBots,
          targetKills: 8,
          customTeammates: r.customTeammates,
          customTitans: r.customTitans,
          customTitanMix: r.customTitanMix,
          customIncludeBoss: r.customIncludeBoss,
        };
        setMatchConfig(cfg);
        setModal('none');
        setLoading({ visible: true, progress: 65, label: 'Joining squad mission…' });
        setScreen('playing');
        window.setTimeout(() => {
          engine.startMatch(cfg);
          setLoading({ visible: true, progress: 100, label: 'Deployed' });
          window.setTimeout(() => setLoading((prev) => ({ ...prev, visible: false })), 240);
        }, 120);
      },
    });

    // Re-register engine events alongside room UI events cleanly
    const handleOnline = () => {
      void flushPendingScores();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(safetyTimer);
      if (deployTimerRef.current) window.clearTimeout(deployTimerRef.current);
      window.removeEventListener('online', handleOnline);
      engine.dispose();
      net.dispose();
      engineRef.current = null;
      netRef.current = null;
    };
  }, []);

  // Enter/Space quick start on Title Screen
  useEffect(() => {
    if (screen !== 'title' || modal !== 'none') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleQuickPlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Load leaderboard whenever modal opens or mode changes
  useEffect(() => {
    if (modal !== 'leaderboard') return;
    let cancelled = false;
    setLbLoading(true);
    void fetchGlobalLeaderboard(lbMode).then(({ entries, online }) => {
      if (cancelled) return;
      setLbEntries(entries);
      setLbOnline(online);
      setLbLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [modal, lbMode]);

  const handleCustomizationChange = useCallback((next: PlayerCustomization) => {
    setCustomization(next);
    saveCustomization(next);
    engineRef.current?.updateCustomization(next);
  }, []);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const openModal = useCallback((next: ActiveModal) => {
    setModal(next);
    engineRef.current?.setPreviewMode(next === 'customize');
  }, []);

  const runWithLoading = useCallback((label: string, action: () => void) => {
    if (deployTimerRef.current) window.clearTimeout(deployTimerRef.current);
    setLoading({ visible: true, progress: 45, label });
    deployTimerRef.current = window.setTimeout(() => {
      action();
      setLoading({ visible: true, progress: 100, label: 'Deployed' });
      deployTimerRef.current = window.setTimeout(() => {
        setLoading((prev) => ({ ...prev, visible: false }));
      }, 240);
    }, 110);
  }, []);

  const handleQuickPlay = useCallback(() => {
    tryLockLandscape();
    const cfg: MatchConfig = {
      ...matchConfig,
      online: false,
      roomCode: null,
    };
    setMatchConfig(cfg);
    setModal('none');
    runWithLoading(`Deploying to ${cfg.mapId}…`, () => {
      setScreen('playing');
      engineRef.current?.startMatch(cfg);
    });
  }, [matchConfig, runWithLoading, tryLockLandscape]);

  const handleStartOffline = useCallback(() => {
    tryLockLandscape();
    const cfg: MatchConfig = {
      ...matchConfig,
      online: false,
      roomCode: null,
    };
    setMatchConfig(cfg);
    setModal('none');
    runWithLoading(`Deploying to ${cfg.mapId}…`, () => {
      setScreen('playing');
      engineRef.current?.startMatch(cfg);
    });
  }, [matchConfig, runWithLoading, tryLockLandscape]);

  const handleCreateRoom = useCallback(async () => {
    setRoomError('');
    const net = netRef.current;
    if (!net) return;
    const ok = await net.connect();
    if (!ok) {
      setRoomError('No online multiplayer server detected. Play Offline Squad (4P Bots) works anywhere.');
      return;
    }
    net.createRoom(customization, matchConfig.mode, matchConfig.mapId, matchConfig.weather, matchConfig.fillBots, {
      customTeammates: matchConfig.customTeammates,
      customTitans: matchConfig.customTitans,
      customTitanMix: matchConfig.customTitanMix,
      customIncludeBoss: matchConfig.customIncludeBoss,
    });
  }, [customization, matchConfig]);

  const handleJoinRoom = useCallback(
    async (code: string) => {
      setRoomError('');
      if (!code.trim()) {
        setRoomError('Enter a 4-character room code.');
        return;
      }
      const net = netRef.current;
      if (!net) return;
      const ok = await net.connect();
      if (!ok) {
        setRoomError('Could not reach multiplayer server.');
        return;
      }
      net.joinRoom(code, customization);
    },
    [customization]
  );

  const handleConnectLan = useCallback(async (lanAddress: string) => {
    setRoomError('');
    const net = netRef.current;
    if (!net) return false;
    const ok = await net.connect(lanAddress);
    if (!ok) {
      setRoomError('Could not reach LAN server at that IP/port.');
    }
    return ok;
  }, []);

  const handleHostLanP2P = useCallback(async () => {
    setRoomError('');
    const net = netRef.current;
    if (!net) return '';
    return net.hostLanP2P(
      customization,
      matchConfig.mode,
      matchConfig.mapId,
      matchConfig.weather,
      matchConfig.fillBots,
      {
        customTeammates: matchConfig.customTeammates,
        customTitans: matchConfig.customTitans,
        customTitanMix: matchConfig.customTitanMix,
        customIncludeBoss: matchConfig.customIncludeBoss,
      }
    );
  }, [customization, matchConfig]);

  const handleAcceptLanOffer = useCallback(
    async (offerCode: string) => {
      setRoomError('');
      const net = netRef.current;
      if (!net) return null;
      return net.acceptLanP2POffer(offerCode, customization);
    },
    [customization]
  );

  const handleCompleteLanAnswer = useCallback(async (answerCode: string) => {
    setRoomError('');
    const net = netRef.current;
    if (!net) return false;
    return net.completeLanP2PAnswer(answerCode);
  }, []);

  const handleConfigChange = useCallback(
    (partial: Partial<MatchConfig>) => {
      setMatchConfig((prev) => {
        const next = { ...prev, ...partial };
        if (room && netRef.current) {
          netRef.current.updateRoom(next.mode, next.mapId, next.weather, next.fillBots, {
            customTeammates: next.customTeammates,
            customTitans: next.customTitans,
            customTitanMix: next.customTitanMix,
            customIncludeBoss: next.customIncludeBoss,
          });
        }
        return next;
      });
    },
    [room]
  );

  const handleTouchChange = useCallback((partial: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleToggleMute = useCallback(() => {
    handleSettingsChange({ ...settings, muted: !settings.muted });
  }, [settings, handleSettingsChange]);

  const handlePause = useCallback(() => {
    setScreen('paused');
    engineRef.current?.setPaused(true);
  }, []);

  const handleResume = useCallback(() => {
    setModal('none');
    setScreen('playing');
    engineRef.current?.setPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    setModal('none');
    runWithLoading('Reloading battlefield…', () => {
      setScreen('playing');
      engineRef.current?.startMatch(matchConfig);
    });
  }, [matchConfig, runWithLoading]);

  const handleStartSpectate = useCallback(() => {
    tryLockLandscape();
    const cfg: MatchConfig = {
      ...matchConfig,
      online: false,
      roomCode: null,
      fillBots: true,
    };
    setMatchConfig(cfg);
    setModal('none');
    runWithLoading('Initializing spectator cam…', () => {
      setScreen('playing');
      engineRef.current?.startSpectatorMatch(cfg);
    });
  }, [matchConfig, runWithLoading, tryLockLandscape]);

  const handleContinueEndless = useCallback(() => {
    setModal('none');
    setResult(null);
    setScreen('playing');
    engineRef.current?.continueToEndless();
  }, []);

  const handleToggleSpectate = useCallback(() => {
    setModal('none');
    setScreen('playing');
    engineRef.current?.toggleSpectator();
    engineRef.current?.setPaused(false);
  }, []);

  const handleCycleSpectate = useCallback((dir: 1 | -1 | 0) => {
    engineRef.current?.cycleSpectateTarget(dir);
  }, []);

  const handleQuitToTitle = useCallback(() => {
    setModal('none');
    setScreen('title');
    engineRef.current?.returnToTitle();
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#14181d]">
      {/* Isolated Full-Viewport Three.js Canvas Container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full z-0 touch-pad" />

      {/* Title Screen — Live Shiganshina Diorama Optimized for Landscape */}
      {screen === 'title' && modal === 'none' && (
        <div
          className="fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6 [@media(min-height:520px)]:p-8 pb-safe pt-safe pl-safe pr-safe pointer-events-none overflow-y-auto"
          style={{
            background:
              'linear-gradient(90deg, rgba(14,18,22,0.88) 0%, rgba(14,18,22,0.62) 48%, rgba(14,18,22,0.14) 84%)',
          }}
        >
          <div className="flex-1 flex flex-row items-center justify-between gap-4 [@media(min-height:520px)]:flex-col [@media(min-height:520px)]:items-start [@media(min-height:520px)]:justify-center [@media(min-height:520px)]:max-w-md w-full">
            <div className="flex flex-col items-start max-w-[330px] [@media(min-height:520px)]:max-w-md">
              <TitleEmblem />
              <p className="text-xs [@media(min-height:520px)]:text-sm md:text-base text-[#f3efe6]/84 mt-2.5 [@media(min-height:520px)]:mt-3.5 max-w-[34ch] leading-snug [@media(min-height:520px)]:leading-relaxed">
                Dual-anchor ODM action across destructible districts, giant forests, and dynamic storms. Play 4-player co-op or PvP offline and online.
              </p>
            </div>

            <div className="pointer-events-auto flex flex-col gap-2 w-full max-w-[260px] sm:max-w-[288px] shrink-0 [@media(min-height:520px)]:mt-6">
              <button
                type="button"
                onClick={handleQuickPlay}
                className="h-11 [@media(min-height:520px)]:h-13 px-6 rounded-md bg-[#d99b26] text-[#14181d] font-display text-xl [@media(min-height:520px)]:text-2xl font-extrabold tracking-wide flex items-center justify-center gap-2.5 shadow-lg hover:bg-[#e5aa3c] active:scale-[0.98] transition-transform"
              >
                <Play className="w-5 h-5 fill-current" />
                Deploy Now
              </button>

              <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => openModal('multiplayer')}
                  className="h-10 [@media(min-height:520px)]:h-11 px-3 rounded-md bg-[#161b21]/90 border border-white/15 text-xs font-semibold text-[#f3efe6] flex items-center justify-center gap-1.5 hover:bg-[#232b34] whitespace-nowrap"
                >
                  <Users className="w-4 h-4 text-[#d99b26]" />
                  Multiplayer
                </button>
                <button
                  type="button"
                  onClick={() => openModal('customize')}
                  className="h-10 [@media(min-height:520px)]:h-11 px-3 rounded-md bg-[#161b21]/90 border border-white/15 text-xs font-semibold text-[#f3efe6] flex items-center justify-center gap-1.5 hover:bg-[#232b34] whitespace-nowrap"
                >
                  <Palette className="w-4 h-4 text-[#4ade80]" />
                  Customize
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLbMode(matchConfig.mode);
                    openModal('leaderboard');
                  }}
                  className="h-10 [@media(min-height:520px)]:h-11 px-3 rounded-md bg-[#161b21]/90 border border-white/15 text-xs font-semibold text-[#f3efe6] flex items-center justify-center gap-1.5 hover:bg-[#232b34] whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4 text-[#d99b26]" />
                  Rankings
                </button>
                <button
                  type="button"
                  onClick={() => openModal('settings')}
                  className="h-10 [@media(min-height:520px)]:h-11 px-3 rounded-md bg-[#161b21]/90 border border-white/15 text-xs font-semibold text-[#f3efe6] flex items-center justify-center gap-1.5 hover:bg-[#232b34] whitespace-nowrap"
                >
                  <Settings className="w-4 h-4 text-[#a9b4c2]" />
                  Settings
                </button>
              </div>
              <button
                type="button"
                onClick={handleStartSpectate}
                className="h-9 [@media(min-height:520px)]:h-10 px-4 rounded-md bg-[#162735]/90 border border-[#38bdf8]/45 text-xs font-semibold text-[#e0f2fe] flex items-center justify-center gap-1.5 hover:bg-[#1e384d] active:scale-[0.98] whitespace-nowrap"
              >
                <Eye className="w-4 h-4 text-[#38bdf8]" />
                Spectate Bots
              </button>
            </div>
          </div>

          <div className="text-[11px] sm:text-xs text-[#f3efe6]/72 tracking-wide pt-1">
            {showTouch
              ? 'Left Stick Move · Drag Look · Hook · Boost · Slash · Spear'
              : 'WASD Move · Q/E or Shift Hook · Space Boost · Click/F Slash · R Spear · Esc Pause'}
          </div>
        </div>
      )}

      {/* Portrait Mobile Prompt — Encourage Rotating to Landscape */}
      {isPortrait && !dismissRotate && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 p-6 bg-[#101418]/96 text-center">
          <div className="animate-tilt-landscape text-[#d99b26]">
            <Smartphone className="w-16 h-16 stroke-[1.5]" />
          </div>
          <div>
            <h2 className="font-display text-3xl font-extrabold tracking-wide text-[#f3efe6]">
              Rotate to Landscape
            </h2>
            <p className="text-sm text-[#f3efe6]/72 mt-2 max-w-[28ch]">
              Wings of Steel is designed for wide horizontal view and dual-thumb ODM controls.
            </p>
          </div>
          <div className="flex flex-col gap-2.5 w-full max-w-[220px]">
            <button
              type="button"
              onClick={() => {
                tryLockLandscape();
                setDismissRotate(true);
              }}
              className="h-11 rounded-md bg-[#d99b26] text-[#14181d] font-display text-lg font-bold tracking-wide"
            >
              Lock &amp; Play
            </button>
            <button
              type="button"
              onClick={() => setDismissRotate(true)}
              className="h-10 rounded-md bg-white/8 border border-white/12 text-xs font-medium text-[#f3efe6]/80"
            >
              Continue Anyway
            </button>
          </div>
        </div>
      )}

      {/* Active Playing HUD */}
      {screen === 'playing' && (
        <HudOverlay
          hud={hud}
          mode={matchConfig.mode}
          muted={settings.muted}
          showTouch={showTouch}
          prefs={settings.hud}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onTouchChange={handleTouchChange}
          onHookDown={(down) => engineRef.current?.triggerHookButton(down)}
          onSlash={() => engineRef.current?.triggerSlash()}
          onSpear={() => engineRef.current?.triggerSpear()}
          onCycleSpectate={handleCycleSpectate}
          onExitSpectate={handleQuitToTitle}
        />
      )}

      {/* Pause Overlay */}
      {screen === 'paused' && modal === 'none' && (
        <PauseModal
          isSpectating={Boolean(hud.spectating)}
          onResume={handleResume}
          onRestart={handleRestart}
          onToggleSpectate={handleToggleSpectate}
          onHudLayout={() => {
            setSettingsTab('hud');
            openModal('settings');
          }}
          onSettings={() => {
            setSettingsTab('general');
            openModal('settings');
          }}
          onQuit={handleQuitToTitle}
        />
      )}

      {/* Victory / Defeat Summary */}
      {(screen === 'victory' || screen === 'defeat') && result && modal === 'none' && (
        <ResultModal
          result={result}
          rank={lastRank}
          onContinueEndless={handleContinueEndless}
          onReplay={handleRestart}
          onLeaderboard={() => {
            setLbMode(result.mode);
            openModal('leaderboard');
          }}
          onTitle={handleQuitToTitle}
        />
      )}

      {/* Feature Modals */}
      {modal === 'customize' && (
        <CustomizeModal
          customization={customization}
          onChange={handleCustomizationChange}
          onClose={() => openModal('none')}
        />
      )}

      {modal === 'multiplayer' && (
        <MultiplayerModal
          config={matchConfig}
          onlineConnected={netConnected}
          netTransport={netTransport}
          room={room}
          roomError={roomError}
          onConfigChange={handleConfigChange}
          onCreateRoom={() => void handleCreateRoom()}
          onJoinRoom={(code) => void handleJoinRoom(code)}
          onConnectLan={handleConnectLan}
          onHostLanP2P={handleHostLanP2P}
          onAcceptLanOffer={handleAcceptLanOffer}
          onCompleteLanAnswer={handleCompleteLanAnswer}
          onStartRoom={() => netRef.current?.startRoom()}
          onLeaveRoom={() => {
            netRef.current?.leaveRoom();
            setRoom(null);
          }}
          onStartOffline={handleStartOffline}
          onClose={() => openModal('none')}
        />
      )}

      {modal === 'leaderboard' && (
        <LeaderboardModal
          mode={lbMode}
          entries={lbEntries}
          isOnline={lbOnline}
          loading={lbLoading}
          onModeChange={setLbMode}
          onClose={() => openModal('none')}
        />
      )}

      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          initialTab={settingsTab}
          onChange={handleSettingsChange}
          onClose={() => openModal('none')}
        />
      )}

      {/* Boot & Match Deployment Loading Screen */}
      <LoadingScreen
        visible={loading.visible}
        progress={loading.progress}
        label={loading.label}
      />
    </div>
  );
}
