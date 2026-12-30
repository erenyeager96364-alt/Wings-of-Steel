export type GameMode = 'coop' | 'pvp' | 'boss' | 'survival' | 'defense' | 'custom';

export type CustomTitanMix = 'mixed' | 'pure' | 'abnormal' | 'bosses';

export type MapId = 'shiganshina' | 'forest' | 'plain';

export type WeatherId = 'clear' | 'rain' | 'fog' | 'sunset' | 'dynamic';

export type CloakId = 'scout' | 'garrison' | 'military' | 'shadow';

export type BladeId = 'standard' | 'crimson' | 'azure' | 'obsidian';

export type ScarfId = 'scarlet' | 'amber' | 'ivory' | 'slate';

export type LoadoutId = 'vanguard' | 'acrobat' | 'slayer' | 'thunder';

export type GraphicsQuality = 'auto' | 'high' | 'battery';

export type ScreenState = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type ActiveModal =
  | 'none'
  | 'customize'
  | 'multiplayer'
  | 'leaderboard'
  | 'settings';

export interface PlayerCustomization {
  callsign: string;
  cloak: CloakId;
  blade: BladeId;
  scarf: ScarfId;
  loadout: LoadoutId;
  hairColor: string;
}

export type ReticleStyle = 'ring' | 'cross' | 'dot';

export type HudButtonLayout = 'standard' | 'spread' | 'compact';

export interface HudPreferences {
  scale: number;
  opacity: number;
  buttonLayout: HudButtonLayout;
  reticleStyle: ReticleStyle;
  reticleColor: string;
  joystickSize: 'sm' | 'md' | 'lg';
  swapSides: boolean;
  showSquad: boolean;
  showScoutMarkers: boolean;
  showThreatIndicator: boolean;
  showSpeedometer: boolean;
}

export interface GameSettings {
  quality: GraphicsQuality;
  touchControls: 'auto' | 'on' | 'off';
  sensitivity: number;
  invertY: boolean;
  muted: boolean;
  hud: HudPreferences;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface MatchConfig {
  mode: GameMode;
  mapId: MapId;
  weather: WeatherId;
  online: boolean;
  roomCode: string | null;
  fillBots: boolean;
  targetKills: number;
  customTeammates?: number;
  customTitans?: number;
  customTitanMix?: CustomTitanMix;
  customIncludeBoss?: boolean;
}

export interface SquadMemberHud {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  kills: number;
  score: number;
  isBot: boolean;
  isLocal: boolean;
  alive: boolean;
  eaten?: boolean;
  grabbed?: boolean;
  cloak: CloakId;
}

export interface ReticleInfo {
  hasLeftAnchor: boolean;
  hasRightAnchor: boolean;
  leftScreenX: number;
  leftScreenY: number;
  rightScreenX: number;
  rightScreenY: number;
  leftHooked: boolean;
  rightHooked: boolean;
  napeLocked: boolean;
  napeScreenX: number;
  napeScreenY: number;
  napeDistance: number;
  targetIsPlayer: boolean;
  targetLabel: string;
}

export interface ScoutMarkerHud {
  id: string;
  name: string;
  screenX: number;
  screenY: number;
  distance: number;
  hp: number;
  maxHp: number;
  hpPct: number;
  isEnemy: boolean;
  isBot: boolean;
  grabbed?: boolean;
  eaten?: boolean;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  gas: number;
  maxGas: number;
  blade: number;
  maxBlade: number;
  bladeStocks: number;
  spears: number;
  maxSpears: number;
  speedKmh: number;
  kills: number;
  deaths: number;
  score: number;
  combo: number;
  comboTimer: number;
  wave: number;
  maxWaves: number;
  titansRemaining: number;
  timeRemaining: number;
  elapsedTime: number;
  currentWeather: Exclude<WeatherId, 'dynamic'>;
  bossActive: boolean;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  bossArmor: number;
  bossMaxArmor: number;
  bossTelegraph: string;
  squad: SquadMemberHud[];
  reticle: ReticleInfo;
  threatDir: 'none' | 'left' | 'right' | 'behind';
  threatDistance: number;
  threatLabel: string;
  scoutMarkers: ScoutMarkerHud[];
  nearSupply: boolean;
  eventBanner: string;
  hitMarkerSeq: number;
  hitMarkerCrit: boolean;
  damageSeq: number;
  grabbedByTitan?: boolean;
  eatenWaitingRound?: boolean;
  isEndless?: boolean;
  spectating?: boolean;
  spectateTargetName?: string;
  hqHp?: number;
  hqMaxHp?: number;
  connectedPlayers: number;
  roomCode: string | null;
  isOffline: boolean;
}

export interface MatchResult {
  victory: boolean;
  mode: GameMode;
  mapId: MapId;
  weather: WeatherId;
  score: number;
  kills: number;
  deaths: number;
  bossDamage: number;
  maxSpeedKmh: number;
  elapsedTime: number;
  buildingsDestroyed: number;
  bestCombo: number;
  placement: number;
  syncedToGlobal: boolean;
  canContinueEndless?: boolean;
}

export interface LeaderboardEntry {
  id: string;
  callsign: string;
  mode: GameMode;
  mapId: MapId;
  loadout: LoadoutId;
  score: number;
  kills: number;
  elapsedTime: number;
  createdAt: string;
  pendingSync?: boolean;
}

export interface NetPlayerState {
  id: string;
  name: string;
  isBot: boolean;
  cloak: CloakId;
  blade: BladeId;
  scarf: ScarfId;
  loadout: LoadoutId;
  hairColor: string;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  score: number;
  alive: boolean;
  leftHook: Vec3 | null;
  rightHook: Vec3 | null;
  slashing: boolean;
  boosting: boolean;
}

export interface RoomSummary {
  code: string;
  mode: GameMode;
  mapId: MapId;
  weather: WeatherId;
  playerCount: number;
  maxPlayers: number;
  started: boolean;
}

export interface RoomStatePayload {
  code: string;
  hostId: string;
  mode: GameMode;
  mapId: MapId;
  weather: WeatherId;
  fillBots: boolean;
  started: boolean;
  customTeammates?: number;
  customTitans?: number;
  customTitanMix?: CustomTitanMix;
  customIncludeBoss?: boolean;
  players: Array<{
    id: string;
    name: string;
    cloak: CloakId;
    loadout: LoadoutId;
    ready: boolean;
  }>;
}
