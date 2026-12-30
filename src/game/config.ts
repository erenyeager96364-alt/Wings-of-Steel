import type {
  BladeId,
  CloakId,
  GameMode,
  LoadoutId,
  MapId,
  PlayerCustomization,
  ScarfId,
  WeatherId,
} from './types';

export const WORLD_HALF_SIZE = 195;
export const WALL_HEIGHT = 48;
export const MAX_PLAYERS = 4;

export interface CloakOption {
  id: CloakId;
  name: string;
  color: number;
  hex: string;
  trim: string;
}

export const CLOAK_OPTIONS: CloakOption[] = [
  { id: 'scout', name: 'Survey Green', color: 0x2f5d4a, hex: '#2f5d4a', trim: '#f3efe6' },
  { id: 'garrison', name: 'Garrison Rose', color: 0x7c2d2d, hex: '#7c2d2d', trim: '#e5d3b3' },
  { id: 'military', name: 'Vanguard Gold', color: 0x9c7224, hex: '#9c7224', trim: '#1f242b' },
  { id: 'shadow', name: 'Night Slate', color: 0x252b34, hex: '#252b34', trim: '#d99b26' },
];

export interface BladeOption {
  id: BladeId;
  name: string;
  color: number;
  emissive: number;
  hex: string;
}

export const BLADE_OPTIONS: BladeOption[] = [
  { id: 'standard', name: 'Ultrahard Steel', color: 0xdbe3eb, emissive: 0x1b2632, hex: '#dbe3eb' },
  { id: 'crimson', name: 'Crimson Edge', color: 0xe2584e, emissive: 0x451212, hex: '#e2584e' },
  { id: 'azure', name: 'Azure Folded', color: 0x72b6df, emissive: 0x132b3c, hex: '#72b6df' },
  { id: 'obsidian', name: 'Dark Iron', color: 0x4b5563, emissive: 0x111827, hex: '#4b5563' },
];

export interface ScarfOption {
  id: ScarfId;
  name: string;
  color: number;
  hex: string;
}

export const SCARF_OPTIONS: ScarfOption[] = [
  { id: 'scarlet', name: 'Scarlet', color: 0xb91c1c, hex: '#b91c1c' },
  { id: 'amber', name: 'Amber', color: 0xd99b26, hex: '#d99b26' },
  { id: 'ivory', name: 'Ivory', color: 0xede6d6, hex: '#ede6d6' },
  { id: 'slate', name: 'Charcoal', color: 0x333c48, hex: '#333c48' },
];

export const HAIR_COLORS = [
  { label: 'Jet', hex: '#1e1f24' },
  { label: 'Chestnut', hex: '#543524' },
  { label: 'Flaxen', hex: '#c8a35a' },
  { label: 'Ash', hex: '#767c85' },
];

export interface LoadoutSpec {
  id: LoadoutId;
  name: string;
  summary: string;
  maxHp: number;
  maxGas: number;
  gasBurnRate: number;
  reelSpeed: number;
  boostForce: number;
  slashDamage: number;
  slashRange: number;
  maxBlade: number;
  bladeStocks: number;
  maxSpears: number;
  spearCooldown: number;
}

export const LOADOUTS: Record<LoadoutId, LoadoutSpec> = {
  vanguard: {
    id: 'vanguard',
    name: 'Vanguard',
    summary: 'Balanced speed, gas reserve, and nape strike damage.',
    maxHp: 100,
    maxGas: 100,
    gasBurnRate: 12,
    reelSpeed: 64,
    boostForce: 48,
    slashDamage: 125,
    slashRange: 10.5,
    maxBlade: 100,
    bladeStocks: 4,
    maxSpears: 3,
    spearCooldown: 2.0,
  },
  acrobat: {
    id: 'acrobat',
    name: 'Acrobat',
    summary: 'High-pressure gas rig for relentless high-speed aerial swings.',
    maxHp: 90,
    maxGas: 135,
    gasBurnRate: 9.5,
    reelSpeed: 76,
    boostForce: 56,
    slashDamage: 110,
    slashRange: 10,
    maxBlade: 95,
    bladeStocks: 4,
    maxSpears: 2,
    spearCooldown: 2.4,
  },
  slayer: {
    id: 'slayer',
    name: 'Slayer',
    summary: 'Extended blade arc and lethal nape critical strikes.',
    maxHp: 105,
    maxGas: 95,
    gasBurnRate: 12.5,
    reelSpeed: 62,
    boostForce: 46,
    slashDamage: 175,
    slashRange: 12.8,
    maxBlade: 120,
    bladeStocks: 5,
    maxSpears: 2,
    spearCooldown: 2.5,
  },
  thunder: {
    id: 'thunder',
    name: 'Thunder',
    summary: 'Heavy thunder-spear rack built to shatter boss armor.',
    maxHp: 115,
    maxGas: 100,
    gasBurnRate: 12,
    reelSpeed: 60,
    boostForce: 45,
    slashDamage: 115,
    slashRange: 10,
    maxBlade: 90,
    bladeStocks: 3,
    maxSpears: 6,
    spearCooldown: 1.25,
  },
};

export interface MapMeta {
  id: MapId;
  name: string;
  subtitle: string;
  anchorDensity: string;
  wallColor: number;
  groundTint: number;
}

export const MAP_OPTIONS: MapMeta[] = [
  {
    id: 'shiganshina',
    name: 'Shiganshina District',
    subtitle: 'Dense masonry rooftops, central clock tower, and destructible streets.',
    anchorDensity: 'High rooftop anchors',
    wallColor: 0x9b9282,
    groundTint: 0x7b7568,
  },
  {
    id: 'forest',
    name: 'Giant Tree Forest',
    subtitle: 'Towering ancient trunks and high canopy lanes built for vertical swings.',
    anchorDensity: 'High vertical anchors',
    wallColor: 0x5c5347,
    groundTint: 0x4b5c3b,
  },
  {
    id: 'plain',
    name: 'Frontier Outpost',
    subtitle: 'Ruined watchtowers, stone bastions, and wide boss battlegrounds.',
    anchorDensity: 'Mid-range open lanes',
    wallColor: 0x877e71,
    groundTint: 0x6f734c,
  },
];

export interface WeatherPreset {
  id: Exclude<WeatherId, 'dynamic'>;
  name: string;
  skyHex: number;
  fogHex: number;
  fogDensity: number;
  sunHex: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  windX: number;
  windZ: number;
  rainAlpha: number;
}

export const WEATHER_PRESETS: Record<Exclude<WeatherId, 'dynamic'>, WeatherPreset> = {
  clear: {
    id: 'clear',
    name: 'Clear Sky',
    skyHex: 0x7ea6c8,
    fogHex: 0x9fb8cc,
    fogDensity: 0.0032,
    sunHex: 0xfff1d6,
    sunIntensity: 2.35,
    hemiSky: 0x9cc7eb,
    hemiGround: 0x5c5342,
    hemiIntensity: 1.0,
    windX: 0.4,
    windZ: 0.2,
    rainAlpha: 0,
  },
  rain: {
    id: 'rain',
    name: 'Thunderstorm',
    skyHex: 0x3b4856,
    fogHex: 0x4a5561,
    fogDensity: 0.0058,
    sunHex: 0xc2d1e0,
    sunIntensity: 1.15,
    hemiSky: 0x697c8f,
    hemiGround: 0x2f3530,
    hemiIntensity: 0.9,
    windX: 5.2,
    windZ: 2.1,
    rainAlpha: 0.72,
  },
  fog: {
    id: 'fog',
    name: 'Dense Mist',
    skyHex: 0x9ea9ad,
    fogHex: 0xaab4b7,
    fogDensity: 0.0115,
    sunHex: 0xf4eee1,
    sunIntensity: 1.35,
    hemiSky: 0xc2cbce,
    hemiGround: 0x5a5e5a,
    hemiIntensity: 1.05,
    windX: 1.1,
    windZ: -0.6,
    rainAlpha: 0,
  },
  sunset: {
    id: 'sunset',
    name: 'Amber Dusk',
    skyHex: 0xc47b4a,
    fogHex: 0xb87a56,
    fogDensity: 0.0044,
    sunHex: 0xffb66b,
    sunIntensity: 2.15,
    hemiSky: 0xf2a979,
    hemiGround: 0x49352d,
    hemiIntensity: 0.85,
    windX: 1.8,
    windZ: 0.5,
    rainAlpha: 0,
  },
};

export const WEATHER_CHOICES: Array<{ id: WeatherId; name: string }> = [
  { id: 'dynamic', name: 'Dynamic' },
  { id: 'clear', name: 'Clear' },
  { id: 'rain', name: 'Storm' },
  { id: 'fog', name: 'Mist' },
  { id: 'sunset', name: 'Dusk' },
];

export const MODE_CHOICES: Array<{ id: GameMode; name: string; subtitle: string }> = [
  { id: 'coop', name: 'Co-op Mission', subtitle: 'Squad vs 3 waves & boss' },
  { id: 'boss', name: 'Boss Raid', subtitle: 'Armored & Colossal hunt' },
  { id: 'pvp', name: 'ODM Deathmatch', subtitle: 'Aerial free-for-all duel' },
  { id: 'survival', name: 'Endless Survival', subtitle: 'Infinite escalating waves' },
  { id: 'defense', name: 'District Defense', subtitle: 'Protect Supply HQ integrity' },
  { id: 'custom', name: 'Custom Sandbox', subtitle: 'Pick teammates & up to 25 titans' },
];

export const DEFAULT_CUSTOMIZATION: PlayerCustomization = {
  callsign: 'Scout-104',
  cloak: 'scout',
  blade: 'standard',
  scarf: 'scarlet',
  loadout: 'vanguard',
  hairColor: '#1e1f24',
};

export const BOT_NAME_POOL: string[] = [
  'Kaelen', 'Voss', 'Maren', 'Talon', 'Corin', 'Bram', 'Lyra', 'Dax',
  'Nora', 'Rowan', 'Sable', 'Orin', 'Tessa', 'Garrick', 'Vega', 'Flint',
  'Mira', 'Cade', 'Halen', 'Zane', 'Riven', 'Kira', 'Jarek', 'Solen',
];

export const BOT_ROSTER: Array<{
  name: string;
  cloak: CloakId;
  blade: BladeId;
  scarf: ScarfId;
  loadout: LoadoutId;
  hairColor: string;
}> = [
  { name: 'Kaelen', cloak: 'scout', blade: 'azure', scarf: 'scarlet', loadout: 'slayer', hairColor: '#1e1f24' },
  { name: 'Voss', cloak: 'scout', blade: 'crimson', scarf: 'amber', loadout: 'vanguard', hairColor: '#543524' },
  { name: 'Maren', cloak: 'garrison', blade: 'standard', scarf: 'ivory', loadout: 'thunder', hairColor: '#c8a35a' },
  { name: 'Talon', cloak: 'scout', blade: 'standard', scarf: 'slate', loadout: 'acrobat', hairColor: '#767c85' },
  { name: 'Lyra', cloak: 'garrison', blade: 'obsidian', scarf: 'amber', loadout: 'vanguard', hairColor: '#543524' },
  { name: 'Corin', cloak: 'military', blade: 'azure', scarf: 'ivory', loadout: 'slayer', hairColor: '#c8a35a' },
  { name: 'Bram', cloak: 'shadow', blade: 'crimson', scarf: 'amber', loadout: 'thunder', hairColor: '#1e1f24' },
];

export function pickRandomBotProfile(index: number, usedNames: Set<string>) {
  const base = BOT_ROSTER[index % BOT_ROSTER.length];
  const available = BOT_NAME_POOL.filter((n) => !usedNames.has(n));
  const name =
    available.length > 0
      ? available[Math.floor(Math.random() * available.length)]
      : `${base.name}-${index + 1}`;
  usedNames.add(name);
  return { ...base, name };
}

export function getCloakColor(id: CloakId): number {
  return CLOAK_OPTIONS.find((c) => c.id === id)?.color ?? 0x2f5d4a;
}

export function getBladeOption(id: BladeId): BladeOption {
  return BLADE_OPTIONS.find((b) => b.id === id) ?? BLADE_OPTIONS[0];
}

export function getScarfColor(id: ScarfId): number {
  return SCARF_OPTIONS.find((s) => s.id === id)?.color ?? 0xb91c1c;
}
