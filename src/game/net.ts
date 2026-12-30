import type {
  CustomTitanMix,
  GameMode,
  MapId,
  NetPlayerState,
  PlayerCustomization,
  RoomStatePayload,
  WeatherId,
} from './types';

export type NetListener = {
  onWelcome?: (id: string) => void;
  onStatus?: (connected: boolean, transport?: 'ws' | 'lan-ws' | 'lan-p2p' | 'none') => void;
  onRoomState?: (room: RoomStatePayload) => void;
  onRoomStarted?: (room: RoomStatePayload, destroyedBuildings: string[]) => void;
  onRoomError?: (message: string) => void;
  onPlayerState?: (state: NetPlayerState) => void;
  onPlayerLeft?: (id: string) => void;
  onBuildingDamage?: (buildingId: string, destroyed: boolean, hp: number) => void;
  onTitanKill?: (titanId: string, killerId: string) => void;
  onPvpHit?: (targetId: string, attackerId: string, damage: number) => void;
  onBossDamage?: (amount: number, armorHit: boolean, senderId: string) => void;
  onWeatherSync?: (weather: Exclude<WeatherId, 'dynamic'>) => void;
};

const LAN_HOST_KEY = 'wos_lan_host_v1';

export function getSavedLanHost(): string {
  try {
    return localStorage.getItem(LAN_HOST_KEY) || '';
  } catch {
    return '';
  }
}

export function saveLanHost(host: string) {
  try {
    localStorage.setItem(LAN_HOST_KEY, host);
  } catch {
    // ignore
  }
}

function encodeSdp(desc: RTCSessionDescriptionInit): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(desc))));
}

function decodeSdp(code: string): RTCSessionDescriptionInit {
  return JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
}

function waitForIceComplete(pc: RTCPeerConnection, timeoutMs = 2400): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(resolve, timeoutMs);
    const onState = () => {
      if (pc.iceGatheringState === 'complete') {
        pc.removeEventListener('icegatheringstatechange', onState);
        window.clearTimeout(timer);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

function normalizeWsUrl(rawAddress?: string): string {
  const input = (rawAddress ?? '').trim();
  if (input) {
    let cleaned = input.replace(/\/+$/, '');
    if (/^https?:\/\//i.test(cleaned)) {
      cleaned = cleaned.replace(/^http/i, 'ws');
    } else if (!/^wss?:\/\//i.test(cleaned)) {
      cleaned = `ws://${cleaned}`;
    }
    return cleaned.endsWith('/ws') ? cleaned : `${cleaned}/ws`;
  }
  const backendUrl = (import.meta.env.VITE_BACKEND_URL as string | undefined)?.trim();
  if (backendUrl) {
    const wsBase = backendUrl.replace(/^http/i, 'ws').replace(/\/+$/, '');
    return `${wsBase}/ws`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${window.location.host}/ws`;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private isP2PHost = false;
  private transport: 'ws' | 'lan-ws' | 'lan-p2p' | 'none' = 'none';
  private lastWsUrl = '';
  private lastWasLan = false;
  private listeners: NetListener = {};
  public clientId: string | null = null;
  public connected = false;
  public currentRoom: RoomStatePayload | null = null;
  private lastSendAt = 0;
  private reconnectTimer: number | null = null;
  private intentionallyClosed = false;

  get transportMode() {
    return this.transport;
  }

  setListeners(listeners: NetListener) {
    this.listeners = { ...this.listeners, ...listeners };
  }

  connect(lanAddress?: string): Promise<boolean> {
    this.closeP2P();
    const isLan = Boolean(lanAddress && lanAddress.trim());
    const url = normalizeWsUrl(lanAddress);
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.lastWsUrl === url) {
      return Promise.resolve(true);
    }
    if (this.ws) {
      this.intentionallyClosed = true;
      this.ws.close();
      this.ws = null;
    }
    this.intentionallyClosed = false;
    this.lastWsUrl = url;
    this.lastWasLan = isLan;
    if (isLan && lanAddress) saveLanHost(lanAddress.trim());

    return new Promise((resolve) => {
      try {
        const ws = new WebSocket(url);
        this.ws = ws;

        const timeout = window.setTimeout(() => {
          if (!this.connected) {
            resolve(false);
          }
        }, 3200);

        ws.onopen = () => {
          this.connected = true;
          this.transport = isLan ? 'lan-ws' : 'ws';
          this.listeners.onStatus?.(true, this.transport);
          window.clearTimeout(timeout);
          resolve(true);
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data));
            this.handleMessage(msg);
          } catch {
            // ignore malformed
          }
        };

        ws.onerror = () => {
          this.connected = false;
          this.transport = 'none';
          this.listeners.onStatus?.(false, 'none');
          window.clearTimeout(timeout);
          resolve(false);
        };

        ws.onclose = () => {
          this.connected = false;
          this.transport = 'none';
          this.listeners.onStatus?.(false, 'none');
          if (!this.intentionallyClosed && this.currentRoom) {
            this.scheduleReconnect();
          }
        };
      } catch {
        this.connected = false;
        this.transport = 'none';
        this.listeners.onStatus?.(false, 'none');
        resolve(false);
      }
    });
  }

  // Direct Phone-to-Phone LAN P2P (WebRTC DataChannel with empty iceServers — ZERO internet/data needed!)
  async hostLanP2P(
    customization: PlayerCustomization,
    mode: GameMode,
    mapId: MapId,
    weather: WeatherId,
    fillBots: boolean,
    custom?: {
      customTeammates?: number;
      customTitans?: number;
      customTitanMix?: CustomTitanMix;
      customIncludeBoss?: boolean;
    }
  ): Promise<string> {
    this.closeWs();
    this.closeP2P();
    this.isP2PHost = true;
    this.clientId = `host-${Math.random().toString(36).slice(2, 6)}`;
    this.currentRoom = {
      code: 'LAN',
      hostId: this.clientId,
      mode,
      mapId,
      weather,
      fillBots,
      started: false,
      customTeammates: custom?.customTeammates,
      customTitans: custom?.customTitans,
      customTitanMix: custom?.customTitanMix,
      customIncludeBoss: custom?.customIncludeBoss,
      players: [
        {
          id: this.clientId,
          name: customization.callsign,
          cloak: customization.cloak,
          loadout: customization.loadout,
          ready: true,
        },
      ],
    };

    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    const dc = pc.createDataChannel('wos-lan', { ordered: false, maxRetransmits: 0 });
    this.attachDataChannel(dc, customization);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceComplete(pc);
    this.listeners.onRoomState?.(this.currentRoom);
    return encodeSdp(pc.localDescription!);
  }

  async completeLanP2PAnswer(answerCode: string): Promise<boolean> {
    if (!this.pc || !this.isP2PHost) return false;
    try {
      const answer = decodeSdp(answerCode);
      await this.pc.setRemoteDescription(answer);
      return true;
    } catch {
      this.listeners.onRoomError?.('Invalid LAN answer code.');
      return false;
    }
  }

  async acceptLanP2POffer(
    offerCode: string,
    customization: PlayerCustomization
  ): Promise<string | null> {
    this.closeWs();
    this.closeP2P();
    this.isP2PHost = false;
    this.clientId = `peer-${Math.random().toString(36).slice(2, 6)}`;
    try {
      const offer = decodeSdp(offerCode);
      const pc = new RTCPeerConnection({ iceServers: [] });
      this.pc = pc;
      pc.ondatachannel = (ev) => {
        this.attachDataChannel(ev.channel, customization);
      };
      await pc.setRemoteDescription(offer);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIceComplete(pc);
      return encodeSdp(pc.localDescription!);
    } catch {
      this.listeners.onRoomError?.('Invalid LAN invite code.');
      return null;
    }
  }

  private attachDataChannel(dc: RTCDataChannel, customization: PlayerCustomization) {
    this.dc = dc;
    dc.onopen = () => {
      this.connected = true;
      this.transport = 'lan-p2p';
      this.listeners.onStatus?.(true, 'lan-p2p');
      this.listeners.onWelcome?.(this.clientId || 'peer');
      if (!this.isP2PHost) {
        this.send({
          type: 'p2p:hello',
          id: this.clientId,
          name: customization.callsign,
          cloak: customization.cloak,
          loadout: customization.loadout,
        });
      }
    };
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        if (msg.type === 'p2p:hello' && this.isP2PHost && this.currentRoom) {
          const peerId = String(msg.id || 'peer-2');
          if (!this.currentRoom.players.some((p) => p.id === peerId)) {
            this.currentRoom.players.push({
              id: peerId,
              name: String(msg.name || 'Scout'),
              cloak: (msg.cloak as RoomStatePayload['players'][number]['cloak']) || 'scout',
              loadout: (msg.loadout as RoomStatePayload['players'][number]['loadout']) || 'vanguard',
              ready: true,
            });
          }
          this.listeners.onRoomState?.({ ...this.currentRoom, players: [...this.currentRoom.players] });
          this.send({ type: 'room:state', room: this.currentRoom });
          return;
        }
        this.handleMessage(msg);
      } catch {
        // ignore malformed
      }
    };
    dc.onclose = () => {
      this.connected = false;
      this.transport = 'none';
      this.listeners.onStatus?.(false, 'none');
    };
  }

  private closeWs() {
    this.intentionallyClosed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private closeP2P() {
    try {
      this.dc?.close();
      this.pc?.close();
    } catch {
      // ignore
    }
    this.dc = null;
    this.pc = null;
    this.isP2PHost = false;
  }

  private scheduleReconnect() {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.lastWsUrl) {
        void this.connect(this.lastWasLan ? this.lastWsUrl : undefined);
      }
    }, 2500);
  }

  private handleMessage(msg: Record<string, unknown>) {
    const type = String(msg.type || '');
    switch (type) {
      case 'welcome':
        this.clientId = String(msg.id);
        this.listeners.onWelcome?.(this.clientId);
        break;
      case 'room:state':
        this.currentRoom = msg.room as RoomStatePayload;
        this.listeners.onRoomState?.(this.currentRoom);
        break;
      case 'room:started':
        this.currentRoom = msg.room as RoomStatePayload;
        this.listeners.onRoomStarted?.(
          this.currentRoom,
          Array.isArray(msg.destroyedBuildings) ? (msg.destroyedBuildings as string[]) : []
        );
        break;
      case 'room:error':
        this.listeners.onRoomError?.(String(msg.message || 'Room error'));
        break;
      case 'player:state':
        this.listeners.onPlayerState?.(msg.state as NetPlayerState);
        break;
      case 'player:left':
        this.listeners.onPlayerLeft?.(String(msg.id));
        break;
      case 'building:damage':
        this.listeners.onBuildingDamage?.(
          String(msg.buildingId),
          Boolean(msg.destroyed),
          Number(msg.hp || 0)
        );
        break;
      case 'titan:kill':
        this.listeners.onTitanKill?.(String(msg.titanId), String(msg.senderId || ''));
        break;
      case 'pvp:hit':
        this.listeners.onPvpHit?.(
          String(msg.targetId),
          String(msg.senderId || ''),
          Number(msg.damage || 30)
        );
        break;
      case 'boss:damage':
        this.listeners.onBossDamage?.(
          Number(msg.amount || 0),
          Boolean(msg.armorHit),
          String(msg.senderId || '')
        );
        break;
      case 'weather:sync':
        this.listeners.onWeatherSync?.(msg.weather as Exclude<WeatherId, 'dynamic'>);
        break;
    }
  }

  private send(payload: unknown) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify(payload));
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  createRoom(
    customization: PlayerCustomization,
    mode: GameMode,
    mapId: MapId,
    weather: WeatherId,
    fillBots: boolean,
    custom?: {
      customTeammates?: number;
      customTitans?: number;
      customTitanMix?: CustomTitanMix;
      customIncludeBoss?: boolean;
    }
  ) {
    this.send({
      type: 'room:create',
      name: customization.callsign,
      cloak: customization.cloak,
      loadout: customization.loadout,
      mode,
      mapId,
      weather,
      fillBots,
      ...custom,
    });
  }

  joinRoom(code: string, customization: PlayerCustomization) {
    this.send({
      type: 'room:join',
      code: code.trim().toUpperCase(),
      name: customization.callsign,
      cloak: customization.cloak,
      loadout: customization.loadout,
    });
  }

  updateRoom(
    mode: GameMode,
    mapId: MapId,
    weather: WeatherId,
    fillBots: boolean,
    custom?: {
      customTeammates?: number;
      customTitans?: number;
      customTitanMix?: CustomTitanMix;
      customIncludeBoss?: boolean;
    }
  ) {
    if (this.transport === 'lan-p2p' && this.isP2PHost && this.currentRoom) {
      this.currentRoom = {
        ...this.currentRoom,
        mode,
        mapId,
        weather,
        fillBots,
        ...custom,
      };
      this.send({ type: 'room:state', room: this.currentRoom });
      return;
    }
    this.send({ type: 'room:update', mode, mapId, weather, fillBots, ...custom });
  }

  startRoom() {
    if (this.transport === 'lan-p2p' && this.isP2PHost && this.currentRoom) {
      this.currentRoom.started = true;
      this.send({ type: 'room:started', room: this.currentRoom, destroyedBuildings: [] });
      this.listeners.onRoomStarted?.(this.currentRoom, []);
      return;
    }
    this.send({ type: 'room:start' });
  }

  leaveRoom() {
    if (this.transport === 'lan-p2p' || this.pc) {
      this.closeP2P();
      this.currentRoom = null;
      this.connected = false;
      this.transport = 'none';
      this.listeners.onStatus?.(false, 'none');
      return;
    }
    this.currentRoom = null;
    this.send({ type: 'room:leave' });
  }

  sendPlayerState(state: NetPlayerState) {
    const now = performance.now();
    if (now - this.lastSendAt < 50) return; // 20Hz cap
    this.lastSendAt = now;
    this.send({ type: 'player:state', state });
  }

  sendBuildingDamage(buildingId: string, destroyed: boolean, hp: number) {
    this.send({ type: 'building:damage', buildingId, destroyed, hp });
  }

  sendTitanKill(titanId: string) {
    this.send({ type: 'titan:kill', titanId, senderId: this.clientId });
  }

  sendPvpHit(targetId: string, damage: number) {
    this.send({ type: 'pvp:hit', targetId, damage, senderId: this.clientId });
  }

  sendBossDamage(amount: number, armorHit: boolean) {
    this.send({ type: 'boss:damage', amount, armorHit, senderId: this.clientId });
  }

  sendWeatherSync(weather: Exclude<WeatherId, 'dynamic'>) {
    this.send({ type: 'weather:sync', weather });
  }

  dispose() {
    this.closeWs();
    this.closeP2P();
  }
}
