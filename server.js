// server.ts
import crypto from "crypto";
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocket, WebSocketServer } from "ws";
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var isProd = process.env.NODE_ENV === "production";
var DATA_DIR = path.resolve(__dirname, "data");
var LEADERBOARD_FILE = path.join(DATA_DIR, "leaderboard.json");
function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}
function loadLeaderboard() {
  try {
    ensureDataDir();
    if (!fs.existsSync(LEADERBOARD_FILE)) return [];
    const raw = fs.readFileSync(LEADERBOARD_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function saveLeaderboard(entries) {
  try {
    ensureDataDir();
    fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(entries.slice(0, 300), null, 2));
  } catch (err) {
    console.error("Failed to save leaderboard:", err);
  }
}
var leaderboard = loadLeaderboard();
var VALID_MODES = /* @__PURE__ */ new Set(["coop", "pvp", "boss", "survival", "defense", "custom"]);
var VALID_MAPS = /* @__PURE__ */ new Set(["shiganshina", "forest", "plain"]);
var VALID_WEATHERS = /* @__PURE__ */ new Set(["clear", "rain", "fog", "sunset", "dynamic"]);
var VALID_LOADOUTS = /* @__PURE__ */ new Set(["vanguard", "acrobat", "slayer", "thunder"]);
var VALID_TITAN_MIX = /* @__PURE__ */ new Set(["mixed", "pure", "abnormal", "bosses"]);
function sanitizeString(value, maxLen, fallback) {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/[^a-zA-Z0-9 _\-]/g, "").trim().slice(0, maxLen);
  return cleaned || fallback;
}
var app = express();
app.use(express.json({ limit: "64kb" }));
app.use((_req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  res.header("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  next();
});
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});
app.get("/api/leaderboard", (req, res) => {
  const modeParam = String(req.query.mode || "coop");
  const mode = VALID_MODES.has(modeParam) ? modeParam : "coop";
  const filtered = leaderboard.filter((entry) => entry.mode === mode).sort((a, b) => b.score - a.score || a.elapsedTime - b.elapsedTime).slice(0, 50);
  res.json({ mode, entries: filtered });
});
app.post("/api/leaderboard", (req, res) => {
  const body = req.body ?? {};
  const mode = VALID_MODES.has(body.mode) ? body.mode : "coop";
  const mapId = VALID_MAPS.has(body.mapId) ? body.mapId : "shiganshina";
  const loadout = VALID_LOADOUTS.has(body.loadout) ? body.loadout : "vanguard";
  const callsign = sanitizeString(body.callsign, 18, "Scout");
  const score = Number.isFinite(body.score) ? Math.max(0, Math.min(999999, Math.round(body.score))) : 0;
  const kills = Number.isFinite(body.kills) ? Math.max(0, Math.min(500, Math.round(body.kills))) : 0;
  const elapsedTime = Number.isFinite(body.elapsedTime) ? Math.max(1, Math.min(7200, Math.round(body.elapsedTime * 10) / 10)) : 60;
  if (score <= 0) {
    res.status(400).json({ error: "Score must be greater than zero." });
    return;
  }
  const entry = {
    id: crypto.randomUUID(),
    callsign,
    mode,
    mapId,
    loadout,
    score,
    kills,
    elapsedTime,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  leaderboard.push(entry);
  leaderboard = leaderboard.sort((a, b) => b.score - a.score || a.elapsedTime - b.elapsedTime).slice(0, 300);
  saveLeaderboard(leaderboard);
  const modeList = leaderboard.filter((e) => e.mode === mode).sort((a, b) => b.score - a.score || a.elapsedTime - b.elapsedTime);
  const rank = modeList.findIndex((e) => e.id === entry.id) + 1;
  res.status(201).json({ entry, rank, entries: modeList.slice(0, 50) });
});
app.get("/api/rooms", (_req, res) => {
  const list = [];
  for (const room of rooms.values()) {
    list.push({
      code: room.code,
      mode: room.mode,
      mapId: room.mapId,
      weather: room.weather,
      playerCount: room.clients.size,
      maxPlayers: 4,
      started: room.started
    });
  }
  res.json({ rooms: list });
});
var rooms = /* @__PURE__ */ new Map();
var socketMeta = /* @__PURE__ */ new WeakMap();
function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? makeRoomCode() : code;
}
function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}
function broadcastRoom(room, payload, exceptId) {
  const encoded = JSON.stringify(payload);
  for (const client of room.clients.values()) {
    if (exceptId && client.id === exceptId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(encoded);
    }
  }
}
function roomPayload(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    mapId: room.mapId,
    weather: room.weather,
    fillBots: room.fillBots,
    customTeammates: room.customTeammates,
    customTitans: room.customTitans,
    customTitanMix: room.customTitanMix,
    customIncludeBoss: room.customIncludeBoss,
    started: room.started,
    players: Array.from(room.clients.values()).map((c) => ({
      id: c.id,
      name: c.name,
      cloak: c.cloak,
      loadout: c.loadout,
      ready: c.ready
    }))
  };
}
function leaveCurrentRoom(ws) {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;
  room.clients.delete(meta.clientId);
  if (room.clients.size === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === meta.clientId) {
    const next = room.clients.values().next().value;
    if (next) room.hostId = next.id;
  }
  broadcastRoom(room, { type: "room:state", room: roomPayload(room) });
  broadcastRoom(room, { type: "player:left", id: meta.clientId });
}
var server = http.createServer(app);
var wss = new WebSocketServer({ server, path: "/ws" });
wss.on("connection", (ws) => {
  const clientId = crypto.randomUUID().slice(0, 8);
  socketMeta.set(ws, { clientId, roomCode: null });
  sendJson(ws, { type: "welcome", id: clientId });
  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    const meta = socketMeta.get(ws);
    if (!meta) return;
    const type = String(msg.type || "");
    if (type === "room:create") {
      leaveCurrentRoom(ws);
      const code = makeRoomCode();
      const mode = VALID_MODES.has(msg.mode) ? msg.mode : "coop";
      const mapId = VALID_MAPS.has(msg.mapId) ? msg.mapId : "shiganshina";
      const weather = VALID_WEATHERS.has(msg.weather) ? msg.weather : "dynamic";
      const client = {
        id: meta.clientId,
        ws,
        name: sanitizeString(msg.name, 18, "Scout"),
        cloak: typeof msg.cloak === "string" ? msg.cloak : "scout",
        loadout: VALID_LOADOUTS.has(msg.loadout) ? msg.loadout : "vanguard",
        ready: true,
        state: null
      };
      const room2 = {
        code,
        hostId: client.id,
        mode,
        mapId,
        weather,
        fillBots: msg.fillBots !== false,
        customTeammates: Math.max(0, Math.min(7, Math.round(Number(msg.customTeammates ?? 3)))),
        customTitans: Math.max(1, Math.min(25, Math.round(Number(msg.customTitans ?? 10)))),
        customTitanMix: VALID_TITAN_MIX.has(msg.customTitanMix) ? msg.customTitanMix : "mixed",
        customIncludeBoss: Boolean(msg.customIncludeBoss),
        started: false,
        clients: /* @__PURE__ */ new Map([[client.id, client]]),
        destroyedBuildings: /* @__PURE__ */ new Set()
      };
      rooms.set(code, room2);
      meta.roomCode = code;
      sendJson(ws, { type: "room:state", room: roomPayload(room2) });
      return;
    }
    if (type === "room:join") {
      const code = sanitizeString(msg.code, 6, "").toUpperCase();
      const room2 = rooms.get(code);
      if (!room2) {
        sendJson(ws, { type: "room:error", message: `Room ${code || "code"} not found.` });
        return;
      }
      if (room2.clients.size >= 4) {
        sendJson(ws, { type: "room:error", message: `Room ${code} is full (4/4).` });
        return;
      }
      leaveCurrentRoom(ws);
      const client = {
        id: meta.clientId,
        ws,
        name: sanitizeString(msg.name, 18, "Scout"),
        cloak: typeof msg.cloak === "string" ? msg.cloak : "scout",
        loadout: VALID_LOADOUTS.has(msg.loadout) ? msg.loadout : "vanguard",
        ready: true,
        state: null
      };
      room2.clients.set(client.id, client);
      meta.roomCode = room2.code;
      broadcastRoom(room2, { type: "room:state", room: roomPayload(room2) });
      if (room2.started) {
        sendJson(ws, {
          type: "room:started",
          room: roomPayload(room2),
          destroyedBuildings: Array.from(room2.destroyedBuildings)
        });
      }
      return;
    }
    if (type === "room:leave") {
      leaveCurrentRoom(ws);
      return;
    }
    if (!meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    if (type === "room:update" && room.hostId === meta.clientId) {
      if (VALID_MODES.has(msg.mode)) room.mode = msg.mode;
      if (VALID_MAPS.has(msg.mapId)) room.mapId = msg.mapId;
      if (VALID_WEATHERS.has(msg.weather)) room.weather = msg.weather;
      if (typeof msg.fillBots === "boolean") room.fillBots = msg.fillBots;
      if (Number.isFinite(Number(msg.customTeammates))) {
        room.customTeammates = Math.max(0, Math.min(7, Math.round(Number(msg.customTeammates))));
      }
      if (Number.isFinite(Number(msg.customTitans))) {
        room.customTitans = Math.max(1, Math.min(25, Math.round(Number(msg.customTitans))));
      }
      if (VALID_TITAN_MIX.has(msg.customTitanMix)) {
        room.customTitanMix = msg.customTitanMix;
      }
      if (typeof msg.customIncludeBoss === "boolean") {
        room.customIncludeBoss = msg.customIncludeBoss;
      }
      broadcastRoom(room, { type: "room:state", room: roomPayload(room) });
      return;
    }
    if (type === "room:start" && room.hostId === meta.clientId) {
      room.started = true;
      room.destroyedBuildings.clear();
      broadcastRoom(room, {
        type: "room:started",
        room: roomPayload(room),
        destroyedBuildings: []
      });
      return;
    }
    if (type === "player:state") {
      const client = room.clients.get(meta.clientId);
      if (!client || !msg.state || typeof msg.state !== "object") return;
      const incoming = msg.state;
      client.state = { ...incoming, id: meta.clientId, isBot: false };
      broadcastRoom(
        room,
        { type: "player:state", state: client.state },
        meta.clientId
      );
      return;
    }
    if (type === "building:damage") {
      const id = sanitizeString(msg.buildingId, 32, "");
      const destroyed = Boolean(msg.destroyed);
      if (id && destroyed) room.destroyedBuildings.add(id);
      broadcastRoom(
        room,
        { type: "building:damage", buildingId: id, destroyed, hp: msg.hp },
        meta.clientId
      );
      return;
    }
    if (type === "titan:kill" || type === "pvp:hit" || type === "spear:fire" || type === "boss:damage") {
      broadcastRoom(room, { ...msg, senderId: meta.clientId }, meta.clientId);
      return;
    }
    if (type === "weather:sync" && room.hostId === meta.clientId) {
      broadcastRoom(room, { type: "weather:sync", weather: msg.weather }, meta.clientId);
    }
  });
  ws.on("close", () => {
    leaveCurrentRoom(ws);
  });
});
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Wings of Steel server listening on http://localhost:${PORT}`);
    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
      if (!iface) continue;
      for (const info of iface) {
        if (info.family === "IPv4" && !info.internal) {
          console.log(`  LAN (No Data) URL: http://${info.address}:${PORT}`);
        }
      }
    }
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
