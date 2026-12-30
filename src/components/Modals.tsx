import { useState } from 'react';
import { Copy, Check, X, Wifi, WifiOff } from 'lucide-react';
import {
  BLADE_OPTIONS,
  CLOAK_OPTIONS,
  HAIR_COLORS,
  LOADOUTS,
  MAP_OPTIONS,
  MODE_CHOICES,
  SCARF_OPTIONS,
  WEATHER_CHOICES,
} from '../game/config';
import { getSavedLanHost } from '../game/net';
import { DEFAULT_HUD_PREFS } from '../game/storage';
import type {
  CustomTitanMix,
  GameMode,
  GameSettings,
  HudButtonLayout,
  HudPreferences,
  LeaderboardEntry,
  LoadoutId,
  MapId,
  MatchConfig,
  MatchResult,
  PlayerCustomization,
  ReticleStyle,
  RoomStatePayload,
  WeatherId,
} from '../game/types';

function ModalShell({
  title,
  onClose,
  wide = false,
  sideAlign = false,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  sideAlign?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`fixed inset-0 z-30 flex items-center p-4 ${
        sideAlign ? 'justify-start bg-transparent pointer-events-none' : 'justify-center bg-[#0d1115]/78'
      }`}
    >
      <div
        className={`pointer-events-auto w-full ${
          sideAlign ? 'max-w-[min(350px,46vw)] ml-1 sm:ml-4' : wide ? 'max-w-[680px]' : 'max-w-[480px]'
        } max-h-[92dvh] flex flex-col bg-[#161b21]/95 border border-white/14 rounded-lg shadow-2xl overflow-hidden`}
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
          <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-[#f3efe6]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-md hover:bg-white/10 text-[#f3efe6]/80"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="panel-scroll overflow-y-auto p-4 flex-1">{children}</div>
      </div>
    </div>
  );
}

export function CustomizeModal({
  customization,
  onChange,
  onClose,
}: {
  customization: PlayerCustomization;
  onChange: (next: PlayerCustomization) => void;
  onClose: () => void;
}) {
  return (
    <ModalShell title="Scout Customization" onClose={onClose} sideAlign>
      <div className="flex flex-col gap-5">
        <div>
          <label className="block text-xs font-medium text-[#f3efe6]/70 mb-1.5">Callsign</label>
          <input
            type="text"
            maxLength={16}
            value={customization.callsign}
            onChange={(e) => onChange({ ...customization, callsign: e.target.value })}
            className="w-full h-11 px-3 rounded-md bg-[#0f1318] border border-white/15 text-[#f3efe6] text-sm focus:outline-none focus:border-[#d99b26]"
          />
        </div>

        <div>
          <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">ODM Loadout</div>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(LOADOUTS) as LoadoutId[]).map((id) => {
              const spec = LOADOUTS[id];
              const active = customization.loadout === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChange({ ...customization, loadout: id })}
                  className={`text-left p-2.5 rounded-md border transition-colors ${
                    active
                      ? 'bg-[#2f5d4a]/45 border-[#d99b26] text-[#f3efe6]'
                      : 'bg-white/4 border-white/10 text-[#f3efe6]/80 hover:bg-white/8'
                  }`}
                >
                  <div className="font-display text-base font-bold">{spec.name}</div>
                  <div className="text-[11px] text-[#f3efe6]/65 leading-snug mt-0.5">
                    {spec.summary}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Regiment Cloak</div>
          <div className="grid grid-cols-2 gap-2">
            {CLOAK_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onChange({ ...customization, cloak: c.id })}
                className={`flex items-center gap-2.5 px-3 min-h-[44px] rounded-md border text-xs font-medium ${
                  customization.cloak === c.id
                    ? 'border-[#d99b26] bg-white/10 text-[#f3efe6]'
                    : 'border-white/10 bg-white/4 text-[#f3efe6]/75'
                }`}
              >
                <span className="w-4 h-4 rounded-sm shrink-0 border border-white/25" style={{ background: c.hex }} />
                <span className="truncate">{c.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Blade Finish</div>
          <div className="grid grid-cols-2 gap-2">
            {BLADE_OPTIONS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onChange({ ...customization, blade: b.id })}
                className={`flex items-center gap-2.5 px-3 min-h-[44px] rounded-md border text-xs font-medium ${
                  customization.blade === b.id
                    ? 'border-[#d99b26] bg-white/10 text-[#f3efe6]'
                    : 'border-white/10 bg-white/4 text-[#f3efe6]/75'
                }`}
              >
                <span className="w-4 h-4 rounded-sm shrink-0 border border-white/25" style={{ background: b.hex }} />
                <span className="truncate">{b.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Scarf</div>
            <div className="flex flex-wrap gap-2">
              {SCARF_OPTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onChange({ ...customization, scarf: s.id })}
                  title={s.name}
                  className={`w-9 h-9 rounded-md border-2 ${
                    customization.scarf === s.id ? 'border-[#d99b26]' : 'border-white/20'
                  }`}
                  style={{ background: s.hex }}
                />
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Hair</div>
            <div className="flex flex-wrap gap-2">
              {HAIR_COLORS.map((h) => (
                <button
                  key={h.hex}
                  type="button"
                  onClick={() => onChange({ ...customization, hairColor: h.hex })}
                  title={h.label}
                  className={`w-9 h-9 rounded-md border-2 ${
                    customization.hairColor === h.hex ? 'border-[#d99b26]' : 'border-white/20'
                  }`}
                  style={{ background: h.hex }}
                />
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 rounded-md bg-[#d99b26] text-[#14181d] font-display text-lg font-bold tracking-wide hover:bg-[#e3aa3c]"
        >
          Save Appearance
        </button>
      </div>
    </ModalShell>
  );
}

export function MultiplayerModal({
  config,
  onlineConnected,
  netTransport,
  room,
  roomError,
  onConfigChange,
  onCreateRoom,
  onJoinRoom,
  onConnectLan,
  onHostLanP2P,
  onAcceptLanOffer,
  onCompleteLanAnswer,
  onStartRoom,
  onLeaveRoom,
  onStartOffline,
  onClose,
}: {
  config: MatchConfig;
  onlineConnected: boolean;
  netTransport: 'ws' | 'lan-ws' | 'lan-p2p' | 'none';
  room: RoomStatePayload | null;
  roomError: string;
  onConfigChange: (partial: Partial<MatchConfig>) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onConnectLan: (lanAddress: string) => Promise<boolean>;
  onHostLanP2P: () => Promise<string>;
  onAcceptLanOffer: (offerCode: string) => Promise<string | null>;
  onCompleteLanAnswer: (answerCode: string) => Promise<boolean>;
  onStartRoom: () => void;
  onLeaveRoom: () => void;
  onStartOffline: () => void;
  onClose: () => void;
}) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [netTab, setNetTab] = useState<'online' | 'lan'>(() =>
    netTransport === 'lan-ws' || netTransport === 'lan-p2p' ? 'lan' : 'online'
  );
  const [lanHost, setLanHost] = useState(() => getSavedLanHost() || '192.168.43.1:3000');
  const [lanBusy, setLanBusy] = useState(false);
  const [lanStatus, setLanStatus] = useState('');
  const [p2pMode, setP2pMode] = useState<'host' | 'join'>('host');
  const [offerOut, setOfferOut] = useState('');
  const [offerIn, setOfferIn] = useState('');
  const [answerOut, setAnswerOut] = useState('');
  const [answerIn, setAnswerIn] = useState('');
  const [copiedKey, setCopiedKey] = useState<'room' | 'offer' | 'answer' | null>(null);

  const copyText = (text: string, key: 'room' | 'offer' | 'answer') => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    if (key === 'room') setCopied(true);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
      if (key === 'room') setCopied(false);
    }, 1600);
  };

  const handleCopy = () => {
    if (!room) return;
    copyText(room.code, 'room');
  };

  const handleConnectLan = async () => {
    setLanBusy(true);
    setLanStatus('');
    const ok = await onConnectLan(lanHost);
    setLanBusy(false);
    setLanStatus(ok ? 'Connected to LAN host. Create or join a room below.' : 'Could not reach LAN host. Check hotspot/Wi-Fi IP and port.');
  };

  const handleHostP2P = async () => {
    setLanBusy(true);
    setLanStatus('Generating local LAN invite…');
    setP2pMode('host');
    setAnswerIn('');
    try {
      const code = await onHostLanP2P();
      setOfferOut(code);
      setLanStatus('Copy this Invite Code to your friend. Paste their Answer Code to link.');
    } catch {
      setLanStatus('Could not create local P2P invite on this device.');
    }
    setLanBusy(false);
  };

  const handleAcceptOffer = async () => {
    if (!offerIn.trim()) {
      setLanStatus('Paste the host Invite Code first.');
      return;
    }
    setLanBusy(true);
    setLanStatus('Generating Answer Code…');
    const ans = await onAcceptLanOffer(offerIn.trim());
    setLanBusy(false);
    if (ans) {
      setAnswerOut(ans);
      setLanStatus('Copy this Answer Code back to the host. Linking automatically once pasted.');
    } else {
      setLanStatus('Invalid Invite Code.');
    }
  };

  const handleLinkAnswer = async () => {
    if (!answerIn.trim()) {
      setLanStatus('Paste your friend Answer Code first.');
      return;
    }
    setLanBusy(true);
    const ok = await onCompleteLanAnswer(answerIn.trim());
    setLanBusy(false);
    setLanStatus(ok ? 'Linking directly over LAN…' : 'Invalid Answer Code.');
  };

  return (
    <ModalShell title="Deploy & Multiplayer" onClose={onClose} wide>
      <div className="flex flex-col gap-5">
        {/* Mode Switch (6 modes including Endless Survival, District Defense & Custom Sandbox) */}
        <div>
          <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Mission Mode</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {MODE_CHOICES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onConfigChange({ mode: m.id as GameMode })}
                className={`text-left p-2.5 rounded-md border ${
                  config.mode === m.id
                    ? 'bg-[#2f5d4a]/48 border-[#d99b26] text-[#f3efe6]'
                    : 'bg-white/4 border-white/10 text-[#f3efe6]/80 hover:bg-white/8'
                }`}
              >
                <div className="font-display text-base font-bold leading-tight">{m.name}</div>
                <div className="text-[11px] text-[#f3efe6]/65 mt-0.5 leading-snug">{m.subtitle}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Custom Sandbox Configuration Panel */}
        {config.mode === 'custom' && (
          <div className="bg-[#0f1318] border border-[#d99b26]/40 rounded-md p-3.5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <span className="font-display text-base font-bold text-[#d99b26] tracking-wide">
                Custom Sandbox Rules
              </span>
              <span className="font-mono-num text-[11px] text-[#f3efe6]/70">
                {(config.customTeammates ?? 3) + 1} Scouts · {config.customTitans ?? 10} Titans
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-[#f3efe6]/80 mb-1.5">
                <span>Teammates (Bots / Players)</span>
                <span className="font-mono-num font-bold text-[#f3efe6]">
                  {config.customTeammates ?? 3}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={7}
                step={1}
                value={config.customTeammates ?? 3}
                onChange={(e) => onConfigChange({ customTeammates: Number(e.target.value) })}
                className="w-full accent-[#d99b26]"
              />
              <div className="flex gap-1.5 mt-1.5">
                {[0, 1, 3, 5, 7].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onConfigChange({ customTeammates: n })}
                    className={`flex-1 h-7 rounded text-[11px] font-medium border ${
                      (config.customTeammates ?? 3) === n
                        ? 'bg-[#d99b26] border-[#d99b26] text-[#14181d]'
                        : 'bg-white/4 border-white/10 text-[#f3efe6]/75'
                    }`}
                  >
                    {n === 0 ? 'Solo' : `${n}`}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-[#f3efe6]/80 mb-1.5">
                <span>Titan Count (Max 25)</span>
                <span className="font-mono-num font-bold text-[#d99b26]">
                  {config.customTitans ?? 10} / 25
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={25}
                step={1}
                value={config.customTitans ?? 10}
                onChange={(e) => onConfigChange({ customTitans: Number(e.target.value) })}
                className="w-full accent-[#d99b26]"
              />
              <div className="flex gap-1.5 mt-1.5">
                {[5, 10, 15, 20, 25].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onConfigChange({ customTitans: n })}
                    className={`flex-1 h-7 rounded text-[11px] font-mono-num font-medium border ${
                      (config.customTitans ?? 10) === n
                        ? 'bg-[#d99b26] border-[#d99b26] text-[#14181d]'
                        : 'bg-white/4 border-white/10 text-[#f3efe6]/75'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <div className="text-[11px] text-[#f3efe6]/70 mb-1.5">Titan Mix</div>
                <div className="grid grid-cols-4 gap-1">
                  {(['mixed', 'pure', 'abnormal', 'bosses'] as CustomTitanMix[]).map((mix) => (
                    <button
                      key={mix}
                      type="button"
                      onClick={() => onConfigChange({ customTitanMix: mix })}
                      className={`h-8 rounded border text-[10px] font-medium capitalize ${
                        (config.customTitanMix ?? 'mixed') === mix
                          ? 'bg-[#2f5d4a] border-[#d99b26] text-[#f3efe6]'
                          : 'bg-white/4 border-white/10 text-[#f3efe6]/75'
                      }`}
                    >
                      {mix}
                    </button>
                  ))}
                </div>
              </div>
              {(config.customTitanMix ?? 'mixed') !== 'bosses' && (
                <label className="flex items-center justify-between gap-2 cursor-pointer sm:pt-4">
                  <span className="text-xs text-[#f3efe6]">Include Boss Titans</span>
                  <input
                    type="checkbox"
                    checked={Boolean(config.customIncludeBoss)}
                    onChange={(e) => onConfigChange({ customIncludeBoss: e.target.checked })}
                    className="w-4 h-4 accent-[#d99b26]"
                  />
                </label>
              )}
            </div>
          </div>
        )}

        {/* Map Selector */}
        <div>
          <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Battleground</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {MAP_OPTIONS.map((mp) => (
              <button
                key={mp.id}
                type="button"
                onClick={() => onConfigChange({ mapId: mp.id as MapId })}
                className={`text-left p-3 rounded-md border ${
                  config.mapId === mp.id
                    ? 'bg-white/12 border-[#d99b26] text-[#f3efe6]'
                    : 'bg-white/4 border-white/10 text-[#f3efe6]/80 hover:bg-white/8'
                }`}
              >
                <div className="font-display text-base font-bold leading-tight">{mp.name}</div>
                <div className="text-[11px] text-[#f3efe6]/60 mt-1">{mp.anchorDensity}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Weather Selector */}
        <div>
          <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Weather</div>
          <div className="flex flex-wrap gap-2">
            {WEATHER_CHOICES.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => onConfigChange({ weather: w.id as WeatherId })}
                className={`px-3.5 min-h-[40px] rounded-md border text-xs font-medium whitespace-nowrap ${
                  config.weather === w.id
                    ? 'bg-[#d99b26] border-[#d99b26] text-[#14181d]'
                    : 'bg-white/4 border-white/12 text-[#f3efe6]/80 hover:bg-white/10'
                }`}
              >
                {w.name}
              </button>
            ))}
          </div>
        </div>

        {/* AI Squad Toggle (hidden in Custom mode where teammate slider controls exact count) */}
        {config.mode !== 'custom' && (
          <label className="flex items-center justify-between gap-4 py-2 border-y border-white/10 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-[#f3efe6]">Fill Squad with AI Scouts</div>
              <div className="text-xs text-[#f3efe6]/60">Pads empty slots up to 4 players offline or online.</div>
            </div>
            <input
              type="checkbox"
              checked={config.fillBots}
              onChange={(e) => onConfigChange({ fillBots: e.target.checked })}
              className="w-5 h-5 accent-[#d99b26]"
            />
          </label>
        )}

        {/* Online & Zero-Data LAN Room */}
        <div className="bg-[#0f1318] border border-white/10 rounded-md p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1 bg-white/6 p-0.5 rounded-md">
              <button
                type="button"
                onClick={() => setNetTab('online')}
                className={`px-3 py-1 rounded text-xs font-semibold ${
                  netTab === 'online'
                    ? 'bg-[#2f5d4a] text-[#f3efe6]'
                    : 'text-[#f3efe6]/70 hover:text-[#f3efe6]'
                }`}
              >
                Online
              </button>
              <button
                type="button"
                onClick={() => setNetTab('lan')}
                className={`px-3 py-1 rounded text-xs font-semibold ${
                  netTab === 'lan'
                    ? 'bg-[#d99b26] text-[#14181d]'
                    : 'text-[#f3efe6]/70 hover:text-[#f3efe6]'
                }`}
              >
                LAN (No Data)
              </button>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-[#f3efe6]/75">
              {netTransport === 'lan-p2p' ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-[#4ade80]" /> LAN P2P Linked
                </>
              ) : netTransport === 'lan-ws' ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-[#4ade80]" /> LAN Server
                </>
              ) : onlineConnected ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-[#4ade80]" /> Online Ready
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[#f59e0b]" /> No server · LAN / Bots ready
                </>
              )}
            </span>
          </div>

          {!room ? (
            netTab === 'online' ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={onCreateRoom}
                  className="flex-1 h-11 rounded-md bg-[#2f5d4a] text-[#f3efe6] text-sm font-semibold hover:bg-[#386f58]"
                >
                  Create Room
                </button>
                <div className="flex flex-1 gap-2">
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="Code"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    className="flex-1 h-11 px-3 rounded-md bg-[#161b21] border border-white/15 font-mono-num text-sm uppercase text-[#f3efe6] focus:outline-none focus:border-[#d99b26]"
                  />
                  <button
                    type="button"
                    onClick={() => onJoinRoom(joinCode)}
                    className="px-4 h-11 rounded-md bg-white/10 border border-white/15 text-sm font-medium text-[#f3efe6] hover:bg-white/16"
                  >
                    Join
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {/* Method 1: Local Wi-Fi / Hotspot LAN Server */}
                <div className="bg-[#161b21] border border-white/8 rounded p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#f3efe6]">Wi-Fi / Hotspot LAN Server</span>
                    <span className="text-[10px] text-[#f3efe6]/55">Up to 4 players · No internet</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="192.168.43.1:3000"
                      value={lanHost}
                      onChange={(e) => setLanHost(e.target.value)}
                      className="flex-1 h-10 px-3 rounded-md bg-[#0f1318] border border-white/15 font-mono-num text-xs text-[#f3efe6] focus:outline-none focus:border-[#d99b26]"
                    />
                    <button
                      type="button"
                      disabled={lanBusy}
                      onClick={() => void handleConnectLan()}
                      className="px-3.5 h-10 rounded-md bg-[#2f5d4a] text-[#f3efe6] text-xs font-semibold hover:bg-[#386f58] disabled:opacity-50 whitespace-nowrap"
                    >
                      Connect LAN
                    </button>
                  </div>
                  {netTransport === 'lan-ws' && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={onCreateRoom}
                        className="flex-1 h-9 rounded-md bg-[#d99b26] text-[#14181d] text-xs font-bold"
                      >
                        Create LAN Room
                      </button>
                      <input
                        type="text"
                        maxLength={4}
                        placeholder="Code"
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        className="w-20 h-9 px-2 rounded-md bg-[#0f1318] border border-white/15 font-mono-num text-xs uppercase text-[#f3efe6]"
                      />
                      <button
                        type="button"
                        onClick={() => onJoinRoom(joinCode)}
                        className="px-3 h-9 rounded-md bg-white/10 border border-white/15 text-xs font-semibold text-[#f3efe6]"
                      >
                        Join
                      </button>
                    </div>
                  )}
                </div>

                {/* Method 2: Direct Phone-to-Phone P2P (Zero Server, Zero Data) */}
                <div className="bg-[#161b21] border border-white/8 rounded p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#f3efe6]">Direct P2P (No Server)</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setP2pMode('host');
                          setLanStatus('');
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          p2pMode === 'host'
                            ? 'bg-[#d99b26] text-[#14181d]'
                            : 'bg-white/8 text-[#f3efe6]/70'
                        }`}
                      >
                        Host
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setP2pMode('join');
                          setLanStatus('');
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          p2pMode === 'join'
                            ? 'bg-[#d99b26] text-[#14181d]'
                            : 'bg-white/8 text-[#f3efe6]/70'
                        }`}
                      >
                        Join
                      </button>
                    </div>
                  </div>
                  {p2pMode === 'host' ? (
                    <button
                      type="button"
                      disabled={lanBusy}
                      onClick={() => void handleHostP2P()}
                      className="h-9 rounded-md bg-white/10 border border-white/15 text-xs font-semibold text-[#f3efe6] hover:bg-white/15 disabled:opacity-50"
                    >
                      Generate Direct LAN Invite
                    </button>
                  ) : (
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Paste host Invite Code…"
                          value={offerIn}
                          onChange={(e) => setOfferIn(e.target.value)}
                          className="flex-1 h-9 px-2.5 rounded-md bg-[#0f1318] border border-white/15 font-mono-num text-[11px] text-[#f3efe6]"
                        />
                        <button
                          type="button"
                          disabled={lanBusy}
                          onClick={() => void handleAcceptOffer()}
                          className="px-3 h-9 rounded-md bg-[#2f5d4a] text-[#f3efe6] text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                        >
                          Accept
                        </button>
                      </div>
                      {answerOut && (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            readOnly
                            value={answerOut}
                            className="flex-1 h-9 px-2.5 rounded-md bg-[#0f1318] border border-[#d99b26]/50 font-mono-num text-[10px] text-[#d99b26]"
                          />
                          <button
                            type="button"
                            onClick={() => copyText(answerOut, 'answer')}
                            className="flex items-center gap-1 px-2.5 h-9 rounded-md bg-[#d99b26] text-[#14181d] text-xs font-bold whitespace-nowrap"
                          >
                            {copiedKey === 'answer' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedKey === 'answer' ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {lanStatus && <p className="text-[11px] text-[#f3efe6]/70">{lanStatus}</p>}
                </div>
              </div>
            )
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-[#f3efe6]/70">
                  {room.code === 'LAN' ? (
                    <span className="font-mono-num text-sm font-bold text-[#d99b26]">
                      Direct LAN P2P Room
                    </span>
                  ) : (
                    <>
                      Room Code:{' '}
                      <span className="font-mono-num text-base font-bold text-[#d99b26] ml-1">
                        {room.code}
                      </span>
                    </>
                  )}
                </div>
                {room.code !== 'LAN' && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-white/10 text-xs text-[#f3efe6]"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>

              {/* Show P2P Invite/Answer exchange while host awaits peer link */}
              {room.code === 'LAN' && netTransport !== 'lan-p2p' && offerOut && (
                <div className="bg-[#161b21] border border-[#d99b26]/35 rounded p-2.5 flex flex-col gap-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={offerOut}
                      className="flex-1 h-8 px-2 rounded bg-[#0f1318] border border-white/15 font-mono-num text-[10px] text-[#d99b26]"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(offerOut, 'offer')}
                      className="flex items-center gap-1 px-2.5 h-8 rounded bg-[#d99b26] text-[#14181d] text-[11px] font-bold whitespace-nowrap"
                    >
                      {copiedKey === 'offer' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === 'offer' ? 'Copied' : 'Copy Invite'}
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Paste peer Answer Code…"
                      value={answerIn}
                      onChange={(e) => setAnswerIn(e.target.value)}
                      className="flex-1 h-8 px-2 rounded bg-[#0f1318] border border-white/15 font-mono-num text-[10px] text-[#f3efe6]"
                    />
                    <button
                      type="button"
                      disabled={lanBusy}
                      onClick={() => void handleLinkAnswer()}
                      className="px-3 h-8 rounded bg-[#2f5d4a] text-[#f3efe6] text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
                    >
                      Link Peer
                    </button>
                  </div>
                  {lanStatus && <p className="text-[11px] text-[#f3efe6]/70">{lanStatus}</p>}
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {room.players.map((p) => (
                  <div key={p.id} className="bg-white/6 rounded px-2.5 py-1.5 text-[#f3efe6]">
                    {p.name} · {p.loadout}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onStartRoom}
                  className="flex-1 h-11 rounded-md bg-[#d99b26] text-[#14181d] font-display text-lg font-bold"
                >
                  Launch Room ({room.players.length}/4)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOfferOut('');
                    setOfferIn('');
                    setAnswerOut('');
                    setAnswerIn('');
                    setLanStatus('');
                    onLeaveRoom();
                  }}
                  className="px-4 h-11 rounded-md bg-white/10 text-sm text-[#f3efe6]"
                >
                  Leave
                </button>
              </div>
            </div>
          )}

          {roomError && <p className="text-xs text-[#fca5a5] mt-2">{roomError}</p>}
        </div>

        <button
          type="button"
          onClick={onStartOffline}
          className="w-full h-12 rounded-md bg-[#d99b26] text-[#14181d] font-display text-xl font-bold tracking-wide hover:bg-[#e5aa3d]"
        >
          {config.mode === 'custom'
            ? `Deploy Custom (${config.customTitans ?? 10} Titans)`
            : 'Play Offline Squad (4P Bots)'}
        </button>
      </div>
    </ModalShell>
  );
}

export function LeaderboardModal({
  mode,
  entries,
  isOnline,
  loading,
  onModeChange,
  onClose,
}: {
  mode: GameMode;
  entries: LeaderboardEntry[];
  isOnline: boolean;
  loading: boolean;
  onModeChange: (m: GameMode) => void;
  onClose: () => void;
}) {
  return (
    <ModalShell title="Global Rankings" onClose={onClose} wide>
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-1 bg-white/6 p-1 rounded-md overflow-x-auto">
          {MODE_CHOICES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onModeChange(m.id as GameMode)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                mode === m.id ? 'bg-[#d99b26] text-[#14181d]' : 'text-[#f3efe6]/75 hover:text-[#f3efe6]'
              }`}
            >
              {m.id === 'coop'
                ? 'Co-op'
                : m.id === 'boss'
                  ? 'Boss'
                  : m.id === 'pvp'
                    ? 'PvP'
                    : m.id === 'survival'
                      ? 'Survival'
                      : m.id === 'defense'
                        ? 'Defense'
                        : 'Custom'}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#f3efe6]/65 whitespace-nowrap">
          {isOnline ? 'Global Server' : 'Offline Local'}
        </span>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#f3efe6]/65">Loading rankings…</div>
      ) : entries.length === 0 ? (
        <div className="py-12 text-center text-sm text-[#f3efe6]/65">
          No runs recorded yet. Complete a mission to claim Rank #1.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/12 text-xs text-[#f3efe6]/60">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Scout</th>
                <th className="py-2 pr-3">Map</th>
                <th className="py-2 pr-3 text-right">Kills</th>
                <th className="py-2 pr-3 text-right">Time</th>
                <th className="py-2 text-right">Score</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e, i) => (
                <tr key={e.id} className="border-b border-white/6">
                  <td className="py-2.5 pr-3 font-mono-num text-[#d99b26]">{i + 1}</td>
                  <td className="py-2.5 pr-3 font-medium text-[#f3efe6]">
                    {e.callsign}
                    {e.pendingSync && (
                      <span className="text-[10px] text-[#f59e0b] ml-1.5">(Unsynced)</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-xs text-[#f3efe6]/70 capitalize">{e.mapId}</td>
                  <td className="py-2.5 pr-3 font-mono-num text-right text-[#f3efe6]">{e.kills}</td>
                  <td className="py-2.5 pr-3 font-mono-num text-right text-[#f3efe6]/75">
                    {e.elapsedTime.toFixed(1)}s
                  </td>
                  <td className="py-2.5 font-mono-num font-bold text-right text-[#f3efe6]">
                    {e.score}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ModalShell>
  );
}

const RETICLE_COLORS = ['#f3efe6', '#d99b26', '#4ade80', '#38bdf8', '#f87171'];

export function SettingsModal({
  settings,
  initialTab = 'general',
  onChange,
  onClose,
}: {
  settings: GameSettings;
  initialTab?: 'general' | 'hud';
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'general' | 'hud'>(initialTab);
  const hud = settings.hud;

  const updateHud = (partial: Partial<HudPreferences>) => {
    onChange({ ...settings, hud: { ...hud, ...partial } });
  };

  return (
    <ModalShell title="Settings" onClose={onClose} wide={tab === 'hud'}>
      <div className="flex flex-col gap-4">
        {/* General | HUD Layout Tab Switch */}
        <div className="flex gap-1 bg-white/6 p-1 rounded-md">
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`flex-1 h-9 rounded text-xs font-semibold ${
              tab === 'general' ? 'bg-[#d99b26] text-[#14181d]' : 'text-[#f3efe6]/75'
            }`}
          >
            General
          </button>
          <button
            type="button"
            onClick={() => setTab('hud')}
            className={`flex-1 h-9 rounded text-xs font-semibold ${
              tab === 'hud' ? 'bg-[#d99b26] text-[#14181d]' : 'text-[#f3efe6]/75'
            }`}
          >
            HUD Layout
          </button>
        </div>

        {tab === 'general' ? (
          <div className="flex flex-col gap-4">
            <div>
              <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Graphics Quality</div>
              <div className="grid grid-cols-3 gap-2">
                {(['auto', 'high', 'battery'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onChange({ ...settings, quality: q })}
                    className={`min-h-[44px] rounded-md border text-xs font-medium capitalize ${
                      settings.quality === q
                        ? 'bg-[#d99b26] border-[#d99b26] text-[#14181d]'
                        : 'bg-white/4 border-white/12 text-[#f3efe6]/80'
                    }`}
                  >
                    {q === 'battery' ? '60fps Lite' : q}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#f3efe6]/70 mb-2">Mobile Touch Controls</div>
              <div className="grid grid-cols-3 gap-2">
                {(['auto', 'on', 'off'] as const).map((tc) => (
                  <button
                    key={tc}
                    type="button"
                    onClick={() => onChange({ ...settings, touchControls: tc })}
                    className={`min-h-[44px] rounded-md border text-xs font-medium capitalize ${
                      settings.touchControls === tc
                        ? 'bg-[#d99b26] border-[#d99b26] text-[#14181d]'
                        : 'bg-white/4 border-white/12 text-[#f3efe6]/80'
                    }`}
                  >
                    {tc}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-[#f3efe6]/75 mb-1.5">
                <span>Look Sensitivity</span>
                <span className="font-mono-num">{settings.sensitivity.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={settings.sensitivity}
                onChange={(e) => onChange({ ...settings, sensitivity: Number(e.target.value) })}
                className="w-full accent-[#d99b26]"
              />
            </div>

            <label className="flex items-center justify-between cursor-pointer py-1">
              <span className="text-sm text-[#f3efe6]">Invert Vertical Look</span>
              <input
                type="checkbox"
                checked={settings.invertY}
                onChange={(e) => onChange({ ...settings, invertY: e.target.checked })}
                className="w-5 h-5 accent-[#d99b26]"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer py-1">
              <span className="text-sm text-[#f3efe6]">Mute Audio</span>
              <input
                type="checkbox"
                checked={settings.muted}
                onChange={(e) => onChange({ ...settings, muted: e.target.checked })}
                className="w-5 h-5 accent-[#d99b26]"
              />
            </label>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Compact live HUD preview strip */}
            <div className="relative h-24 rounded-md border border-white/12 bg-[#232c36] overflow-hidden flex items-center justify-center px-4">
              <div
                className={`absolute inset-x-3 bottom-2 flex items-end justify-between ${
                  hud.swapSides ? 'flex-row-reverse' : 'flex-row'
                }`}
                style={{ opacity: hud.opacity }}
              >
                <div className="rounded-full border-2 border-white/30 bg-[#14181d]/60 flex items-center justify-center w-9 h-9">
                  <div className="w-3.5 h-3.5 rounded-full bg-[#f3efe6]/85 border border-[#d99b26]" />
                </div>
                <div className="flex gap-1">
                  <div className="w-6 h-6 rounded-full bg-[#2f5d4a]/90 border border-[#f3efe6]/60" />
                  <div className="w-7 h-7 rounded-full bg-[#991b1b]/90 border border-[#fca5a5]/70" />
                </div>
              </div>
              <div
                className="absolute top-2 left-3 px-2 py-0.5 rounded bg-[#14181d]/80 text-[10px] font-mono-num text-[#d99b26]"
                style={{ opacity: hud.opacity }}
              >
                Preview · {Math.round(hud.scale * 100)}%
              </div>
              {/* Preview reticle */}
              <div className="flex items-center justify-center">
                {hud.reticleStyle === 'ring' && (
                  <div
                    className="w-4 h-4 rounded-full border-2 ring-1 ring-[#14181d]/85"
                    style={{ borderColor: hud.reticleColor }}
                  />
                )}
                {hud.reticleStyle === 'dot' && (
                  <div
                    className="w-2.5 h-2.5 rounded-full ring-2 ring-[#14181d]/90"
                    style={{ backgroundColor: hud.reticleColor }}
                  />
                )}
                {hud.reticleStyle === 'cross' && (
                  <svg width="24" height="24" viewBox="0 0 24 24">
                    <path d="M12 2V8M12 16V22M2 12H8M16 12H22" stroke="#14181d" strokeWidth="4" strokeLinecap="round" />
                    <path d="M12 2V8M12 16V22M2 12H8M16 12H22" stroke={hud.reticleColor} strokeWidth="2" strokeLinecap="round" />
                  </svg>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between text-xs text-[#f3efe6]/75 mb-1">
                  <span>HUD Scale</span>
                  <span className="font-mono-num">{hud.scale.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.25}
                  step={0.05}
                  value={hud.scale}
                  onChange={(e) => updateHud({ scale: Number(e.target.value) })}
                  className="w-full accent-[#d99b26]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-xs text-[#f3efe6]/75 mb-1">
                  <span>HUD Opacity</span>
                  <span className="font-mono-num">{Math.round(hud.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.0}
                  step={0.05}
                  value={hud.opacity}
                  onChange={(e) => updateHud({ opacity: Number(e.target.value) })}
                  className="w-full accent-[#d99b26]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-xs text-[#f3efe6]/70 mb-1.5">Reticle Style</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['ring', 'cross', 'dot'] as ReticleStyle[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => updateHud({ reticleStyle: st })}
                      className={`h-9 rounded border text-xs font-medium capitalize ${
                        hud.reticleStyle === st
                          ? 'bg-[#d99b26] border-[#d99b26] text-[#14181d]'
                          : 'bg-white/4 border-white/12 text-[#f3efe6]/80'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-[#f3efe6]/70 mb-1.5">Reticle Color</div>
                <div className="flex items-center gap-2 h-9">
                  {RETICLE_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateHud({ reticleColor: hex })}
                      aria-label={`Set reticle color ${hex}`}
                      className={`w-8 h-8 rounded-full border-2 ${
                        hud.reticleColor === hex ? 'border-[#d99b26] scale-110' : 'border-white/25'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-xs text-[#f3efe6]/70 mb-1.5">Button Layout</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['compact', 'standard', 'spread'] as HudButtonLayout[]).map((bl) => (
                    <button
                      key={bl}
                      type="button"
                      onClick={() => updateHud({ buttonLayout: bl })}
                      className={`h-9 rounded border text-xs font-medium capitalize ${
                        hud.buttonLayout === bl
                          ? 'bg-[#d99b26] border-[#d99b26] text-[#14181d]'
                          : 'bg-white/4 border-white/12 text-[#f3efe6]/80'
                      }`}
                    >
                      {bl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-[#f3efe6]/70 mb-1.5">Joystick Size</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['sm', 'md', 'lg'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => updateHud({ joystickSize: sz })}
                      className={`h-9 rounded border text-xs font-medium uppercase ${
                        hud.joystickSize === sz
                          ? 'bg-[#d99b26] border-[#d99b26] text-[#14181d]'
                          : 'bg-white/4 border-white/12 text-[#f3efe6]/80'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 border-t border-white/10 pt-3">
              <label className="flex items-center justify-between cursor-pointer text-xs text-[#f3efe6]">
                <span>Left-Handed (Swap Sides)</span>
                <input
                  type="checkbox"
                  checked={hud.swapSides}
                  onChange={(e) => updateHud({ swapSides: e.target.checked })}
                  className="w-4 h-4 accent-[#d99b26]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-xs text-[#f3efe6]">
                <span>Squad List</span>
                <input
                  type="checkbox"
                  checked={hud.showSquad}
                  onChange={(e) => updateHud({ showSquad: e.target.checked })}
                  className="w-4 h-4 accent-[#d99b26]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-xs text-[#f3efe6]">
                <span>Bot/Player Nameplates</span>
                <input
                  type="checkbox"
                  checked={hud.showScoutMarkers}
                  onChange={(e) => updateHud({ showScoutMarkers: e.target.checked })}
                  className="w-4 h-4 accent-[#d99b26]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-xs text-[#f3efe6]">
                <span>Off-Screen Threat Arrows</span>
                <input
                  type="checkbox"
                  checked={hud.showThreatIndicator}
                  onChange={(e) => updateHud({ showThreatIndicator: e.target.checked })}
                  className="w-4 h-4 accent-[#d99b26]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-xs text-[#f3efe6]">
                <span>Speedometer</span>
                <input
                  type="checkbox"
                  checked={hud.showSpeedometer}
                  onChange={(e) => updateHud({ showSpeedometer: e.target.checked })}
                  className="w-4 h-4 accent-[#d99b26]"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => updateHud({ ...DEFAULT_HUD_PREFS })}
              className="h-9 rounded-md bg-white/8 border border-white/12 text-xs font-medium text-[#f3efe6]/85 hover:bg-white/14"
            >
              Reset HUD Defaults
            </button>
          </div>
        )}
      </div>
    </ModalShell>
  );
}

export function PauseModal({
  isSpectating = false,
  onResume,
  onRestart,
  onToggleSpectate,
  onSettings,
  onHudLayout,
  onQuit,
}: {
  isSpectating?: boolean;
  onResume: () => void;
  onRestart: () => void;
  onToggleSpectate: () => void;
  onSettings: () => void;
  onHudLayout: () => void;
  onQuit: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d1115]/74 p-3 sm:p-4">
      <div className="w-full max-w-[360px] max-h-[92dvh] overflow-y-auto bg-[#161b21]/96 border border-white/14 rounded-lg p-4 sm:p-6 flex flex-col gap-2.5 sm:gap-3">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f3efe6] text-center">Paused</h2>
        <button
          type="button"
          onClick={onResume}
          className="h-10 sm:h-12 rounded-md bg-[#d99b26] text-[#14181d] font-display text-lg sm:text-xl font-bold"
        >
          Resume
        </button>
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onRestart}
            className="h-10 rounded-md bg-[#2f5d4a] text-[#f3efe6] text-xs font-semibold"
          >
            Restart
          </button>
          <button
            type="button"
            onClick={onHudLayout}
            className="h-10 rounded-md bg-white/8 border border-white/12 text-[#d99b26] text-xs font-medium"
          >
            HUD
          </button>
          <button
            type="button"
            onClick={onSettings}
            className="h-10 rounded-md bg-white/8 border border-white/12 text-[#f3efe6] text-xs font-medium"
          >
            Settings
          </button>
        </div>
        <button
          type="button"
          onClick={onToggleSpectate}
          className="h-10 rounded-md bg-[#1e4b63]/85 border border-[#38bdf8]/50 text-[#e0f2fe] text-xs sm:text-sm font-semibold hover:bg-[#235a76]"
        >
          {isSpectating ? 'Return to Combat' : 'Switch to Spectator Mode'}
        </button>
        <button
          type="button"
          onClick={onQuit}
          className="h-10 rounded-md bg-white/5 text-[#f3efe6]/75 text-xs sm:text-sm font-medium hover:bg-white/10"
        >
          Exit to Title
        </button>
      </div>
    </div>
  );
}

export function ResultModal({
  result,
  rank,
  onContinueEndless,
  onReplay,
  onLeaderboard,
  onTitle,
}: {
  result: MatchResult;
  rank: number | null;
  onContinueEndless?: () => void;
  onReplay: () => void;
  onLeaderboard: () => void;
  onTitle: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d1115]/82 p-3 sm:p-4">
      <div className="w-full max-w-[480px] max-h-[92dvh] overflow-y-auto bg-[#161b21]/96 border border-white/15 rounded-lg p-4 sm:p-6 flex flex-col gap-3 sm:gap-4">
        <div className="text-center">
          <div
            className={`font-display text-3xl sm:text-4xl font-extrabold tracking-wide leading-tight ${
              result.victory ? 'text-[#d99b26]' : 'text-[#ef4444]'
            }`}
          >
            {result.victory ? 'Victory' : 'Mission Failed'}
          </div>
          <div className="text-[11px] sm:text-xs text-[#f3efe6]/68 mt-0.5">
            Rank #{result.placement} in match ·{' '}
            {result.syncedToGlobal
              ? `Global Rank #${rank ?? '—'}`
              : 'Saved locally (offline)'}
          </div>
        </div>

        <div className="grid grid-cols-4 [@media(min-height:520px)]:grid-cols-2 gap-2 text-center">
          <div className="bg-white/5 rounded-md py-2 px-1">
            <div className="font-mono-num text-lg sm:text-2xl font-bold text-[#d99b26]">{result.score}</div>
            <div className="text-[10px] sm:text-[11px] text-[#f3efe6]/65">Score</div>
          </div>
          <div className="bg-white/5 rounded-md py-2 px-1">
            <div className="font-mono-num text-lg sm:text-2xl font-bold text-[#f3efe6]">{result.kills}</div>
            <div className="text-[10px] sm:text-[11px] text-[#f3efe6]/65">Kills</div>
          </div>
          <div className="bg-white/5 rounded-md py-2 px-1">
            <div className="font-mono-num text-sm sm:text-lg font-bold text-[#f3efe6]">{result.maxSpeedKmh}</div>
            <div className="text-[10px] sm:text-[11px] text-[#f3efe6]/65">km/h Peak</div>
          </div>
          <div className="bg-white/5 rounded-md py-2 px-1">
            <div className="font-mono-num text-sm sm:text-lg font-bold text-[#f3efe6]">{result.elapsedTime.toFixed(1)}s</div>
            <div className="text-[10px] sm:text-[11px] text-[#f3efe6]/65">Time</div>
          </div>
        </div>

        <div className="text-[11px] sm:text-xs text-[#f3efe6]/65 flex justify-between px-1">
          <span>Best Combo: {result.bestCombo}×</span>
          <span>Structures Destroyed: {result.buildingsDestroyed}</span>
        </div>

        <div className="flex flex-col gap-2">
          {result.victory && result.canContinueEndless && onContinueEndless && (
            <button
              type="button"
              onClick={onContinueEndless}
              className="h-11 sm:h-12 rounded-md bg-[#2f5d4a] border border-[#4ade80]/60 text-[#f3efe6] font-display text-lg sm:text-xl font-bold tracking-wide hover:bg-[#3a735b] active:scale-[0.98]"
            >
              Continue to Endless Mode
            </button>
          )}
          <button
            type="button"
            onClick={onReplay}
            className="h-10 sm:h-12 rounded-md bg-[#d99b26] text-[#14181d] font-display text-lg sm:text-xl font-bold"
          >
            Deploy Again
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onLeaderboard}
              className="h-9 sm:h-11 rounded-md bg-[#2f5d4a] text-[#f3efe6] text-xs sm:text-sm font-semibold"
            >
              Rankings
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="h-9 sm:h-11 rounded-md bg-white/8 text-[#f3efe6] text-xs sm:text-sm font-medium"
            >
              Title Screen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
