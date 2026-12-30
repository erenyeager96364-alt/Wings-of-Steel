import { DEFAULT_CUSTOMIZATION } from './config';
import type {
  GameMode,
  GameSettings,
  LeaderboardEntry,
  PlayerCustomization,
} from './types';

const CUSTOMIZATION_KEY = 'wos_customization_v1';
const SETTINGS_KEY = 'wos_settings_v1';
const LOCAL_SCORES_KEY = 'wos_local_scores_v1';
const PENDING_SYNC_KEY = 'wos_pending_sync_v1';

export const DEFAULT_HUD_PREFS: GameSettings['hud'] = {
  scale: 1.0,
  opacity: 0.92,
  buttonLayout: 'standard',
  reticleStyle: 'ring',
  reticleColor: '#f3efe6',
  joystickSize: 'md',
  swapSides: false,
  showSquad: true,
  showScoutMarkers: true,
  showThreatIndicator: true,
  showSpeedometer: true,
};

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'auto',
  touchControls: 'auto',
  sensitivity: 1.0,
  invertY: false,
  muted: false,
  hud: { ...DEFAULT_HUD_PREFS },
};

export function loadCustomization(): PlayerCustomization {
  try {
    const raw = localStorage.getItem(CUSTOMIZATION_KEY);
    if (!raw) return { ...DEFAULT_CUSTOMIZATION };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CUSTOMIZATION, ...parsed };
  } catch {
    return { ...DEFAULT_CUSTOMIZATION };
  }
}

export function saveCustomization(c: PlayerCustomization) {
  try {
    localStorage.setItem(CUSTOMIZATION_KEY, JSON.stringify(c));
  } catch {
    // ignore storage errors
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, hud: { ...DEFAULT_HUD_PREFS } };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      hud: { ...DEFAULT_HUD_PREFS, ...(parsed.hud ?? {}) },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, hud: { ...DEFAULT_HUD_PREFS } };
  }
}

export function saveSettings(s: GameSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalScores(mode?: GameMode): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_SCORES_KEY);
    const list: LeaderboardEntry[] = raw ? JSON.parse(raw) : [];
    const filtered = mode ? list.filter((e) => e.mode === mode) : list;
    return filtered.sort((a, b) => b.score - a.score || a.elapsedTime - b.elapsedTime).slice(0, 50);
  } catch {
    return [];
  }
}

function saveLocalScores(entries: LeaderboardEntry[]) {
  try {
    localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(entries.slice(0, 120)));
  } catch {
    // ignore
  }
}

function loadPendingSync(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(PENDING_SYNC_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function savePendingSync(entries: LeaderboardEntry[]) {
  try {
    localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(entries.slice(0, 50)));
  } catch {
    // ignore
  }
}

const API_BASE = ((import.meta.env.VITE_BACKEND_URL as string | undefined) || '').trim().replace(/\/+$/, '');

export async function fetchGlobalLeaderboard(mode: GameMode): Promise<{
  entries: LeaderboardEntry[];
  online: boolean;
}> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${API_BASE}/api/leaderboard?mode=${encodeURIComponent(mode)}`, {
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) throw new Error('HTTP error');
    const data = await res.json();
    return { entries: Array.isArray(data.entries) ? data.entries : [], online: true };
  } catch {
    return { entries: loadLocalScores(mode), online: false };
  }
}

export async function recordMatchScore(
  entry: Omit<LeaderboardEntry, 'id' | 'createdAt' | 'pendingSync'>
): Promise<{ synced: boolean; rank: number | null }> {
  const localEntry: LeaderboardEntry = {
    ...entry,
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    pendingSync: true,
  };

  const localAll = loadLocalScores();
  localAll.push(localEntry);
  saveLocalScores(localAll);

  try {
    const res = await fetch(`${API_BASE}/api/leaderboard`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    if (!res.ok) throw new Error('Failed to post score');
    const data = await res.json();
    localEntry.pendingSync = false;
    saveLocalScores(localAll);
    // Attempt flushing queued offline entries
    void flushPendingScores();
    return { synced: true, rank: typeof data.rank === 'number' ? data.rank : null };
  } catch {
    const pending = loadPendingSync();
    pending.push(localEntry);
    savePendingSync(pending);
    const sameMode = loadLocalScores(entry.mode);
    const localRank = sameMode.findIndex((e) => e.id === localEntry.id) + 1;
    return { synced: false, rank: localRank > 0 ? localRank : null };
  }
}

export async function flushPendingScores(): Promise<number> {
  const pending = loadPendingSync();
  if (pending.length === 0) return 0;
  const remaining: LeaderboardEntry[] = [];
  let flushed = 0;

  for (const item of pending) {
    try {
      const res = await fetch(`${API_BASE}/api/leaderboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callsign: item.callsign,
          mode: item.mode,
          mapId: item.mapId,
          loadout: item.loadout,
          score: item.score,
          kills: item.kills,
          elapsedTime: item.elapsedTime,
        }),
      });
      if (res.ok) {
        flushed++;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }
  savePendingSync(remaining);
  return flushed;
}
