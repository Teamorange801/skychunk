// Gift Storm bridge — TikTok LIVE ➜ browser game.
//
// Runs on YOUR PC (never on GitHub Pages: browsers can't join TikTok's LIVE
// socket directly). It uses the unofficial `tiktok-live-connector` package to
// listen to a public LIVE room by @username, normalises every event into one
// small shape, and forwards it to the game page over Socket.IO:
//
//   { type:"gift", userId, uniqueId, nickname, giftName, coinCount,
//     repeatCount, repeatEnd, giftType, totalCoins }
//   (coinCount mirrors the connector's diamondCount price field: coins are
//   what viewers spend; diamondCount/totalDiamonds are kept as aliases.)
//   { type:"chat" | "like" | "follow" | "share" | "roomUser", ... }
//
// Usage:
//   npm install
//   npm start -- @your_username        (or just `npm start`, then use the
//                                        Connect box on live.html)
//
// Env: PORT (default 3000), HOST (default 127.0.0.1 — localhost only),
//      SIGN_API_KEY (optional; only if your signing provider plan needs one)
//
// This project never asks for your TikTok password or session cookie, and
// never sends chat messages. Unofficial connector: TikTok can break it at
// any time — see ../docs/tiktok-live.md.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, ".."); // repo root: the game lives here

/* ------------------------- payload normalisation -------------------------- */
// Handles BOTH connector generations defensively, so an upgrade (or a TikTok
// protocol change) degrades gracefully instead of silently dropping gifts:
//   modern (v2): event.user.displayId/.nickname/.id, event.gift.{name,diamondCount,type}
//   legacy (v1): event.uniqueId/.nickname/.userId, flat giftName/diamondCount/giftType

function pickUser(source) {
  const s = source || {};
  const u = s.user || {};
  return {
    userId: String(s.userId ?? u.id ?? u.userId ?? ""),
    uniqueId: String(s.uniqueId ?? u.displayId ?? u.uniqueId ?? ""),
    nickname: String(s.nickname ?? u.nickname ?? u.nickName ?? ""),
  };
}

function lookupGiftMeta(availableGifts, giftId) {
  if (!Array.isArray(availableGifts) || giftId === null || giftId === undefined) return null;
  const want = String(giftId);
  for (const g of availableGifts) {
    if (!g || typeof g !== "object") continue;
    const id = g.id ?? g.gift_id ?? g.giftId;
    if (id !== undefined && String(id) === want) return g;
  }
  return null;
}

export function normalizeGiftEvent(event, availableGifts) {
  const e = event || {};
  const gift = e.gift || {};
  const extended = e.extendedGiftInfo || {};
  const giftId = e.giftId ?? gift.id ?? gift.gift_id ?? null;
  const meta = lookupGiftMeta(availableGifts, giftId);

  let diamondCount =
    e.diamondCount ?? gift.diamondCount ?? gift.diamond_count ??
    extended.diamondCount ?? extended.diamond_count ??
    meta?.diamondCount ?? meta?.diamond_count ?? null;
  diamondCount = diamondCount === null ? null : Number(diamondCount);
  if (diamondCount !== null && !Number.isFinite(diamondCount)) diamondCount = null;

  const giftName = String(e.giftName ?? gift.name ?? extended.name ?? meta?.name ?? "Gift");
  const giftType = Number(e.giftType ?? gift.type ?? 2);
  const repeatCount = Math.max(1, Math.floor(Number(e.repeatCount) || 1));
  const rawEnd = e.repeatEnd;
  const repeatEnd = rawEnd === true || rawEnd === 1 || rawEnd === "1" || rawEnd === undefined;

  return {
    type: "gift",
    ...pickUser(e),
    giftId,
    giftName,
    giftType,
    diamondCount, // null = connector didn't tell us; game treats it as 1 each
    coinCount: diamondCount,
    repeatCount,
    repeatEnd,
    totalDiamonds: diamondCount === null ? null : diamondCount * repeatCount,
    totalCoins: diamondCount === null ? null : diamondCount * repeatCount,
  };
}

export function normalizeChatEvent(event) {
  return { type: "chat", ...pickUser(event), comment: String(event?.content ?? event?.comment ?? "") };
}
export function normalizeLikeEvent(event) {
  const e = event || {};
  return {
    type: "like", ...pickUser(e),
    likeCount: Math.max(0, Math.floor(Number(e.likeCount ?? e.count) || 0)),
    totalLikeCount: Number.isFinite(Number(e.totalLikeCount ?? e.total))
      ? Number(e.totalLikeCount ?? e.total)
      : null,
  };
}
export function normalizeSocialEvent(event, type) {
  return { type, ...pickUser(event) };
}
export function normalizeRoomUserEvent(event) {
  const e = event || {};
  const viewers = Number(e.viewerCount ?? e.total ?? e.totalUser);
  return { type: "roomUser", viewerCount: Number.isFinite(viewers) ? viewers : null };
}

export function sanitizeUsername(raw) {
  let name = String(raw || "").trim();
  const urlMatch = name.match(/@([\w.\-]+)/);
  if (urlMatch) name = urlMatch[1];
  return name.replace(/^@/, "").replace(/[^A-Za-z0-9_.]/g, "").slice(0, 24);
}

/* ------------------------------ static files ------------------------------ */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function serveStatic(req, res, pathname) {
  const rel = pathname === "/" ? "/live.html" : pathname;
  const filePath = path.normalize(path.join(ROOT, rel));
  const insideRoot = filePath === ROOT || filePath.startsWith(ROOT + path.sep);
  const blocked =
    !insideRoot ||
    rel.includes("node_modules") ||
    rel.split("/").some((seg) => seg.startsWith("."));
  if (blocked) { res.writeHead(404).end("not found"); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain" }).end("not found"); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  });
}

/* --------------------------------- main ----------------------------------- */
async function main() {
  // Load the TikTok connector lazily so the bridge still serves the game and
  // the /api/simulate endpoint even before `npm install` has been run.
  let connector = null;
  try {
    connector = await import("tiktok-live-connector");
  } catch (err) {
    console.warn("[bridge] tiktok-live-connector not installed yet — run `npm install` in gift-bridge/.");
    console.warn("[bridge] The game page and simulator will still work; real gifts need the connector.");
  }

  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || "127.0.0.1";

  const state = {
    tiktokConnected: false,
    connecting: false,
    username: "",
    roomId: null,
    intentionalDisconnect: false,
    reconnectAttempts: 0,
    reconnectTimer: null,
  };
  let connection = null;

  const httpServer = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/api/health" && req.method === "GET") {
      return json(res, 200, bridgeStatus());
    }
    if (url.pathname === "/api/connect" && req.method === "POST") {
      return readJson(req).then(async (body) => {
        const username = sanitizeUsername(body?.username);
        if (!username) return json(res, 400, { ok: false, error: "username required" });
        connectTikTok(username).catch((err) => console.error("[bridge] connect failed:", err?.message || err));
        return json(res, 200, { ok: true, connecting: true, username });
      });
    }
    if (url.pathname === "/api/disconnect" && req.method === "POST") {
      disconnectTikTok();
      return json(res, 200, { ok: true });
    }
    if (url.pathname === "/api/simulate" && req.method === "POST") {
      // Test hook: curl a fake event in and watch the game react.
      // e.g. curl -X POST localhost:3000/api/simulate -H 'content-type: application/json' \
      //        -d '{"type":"gift","uniqueId":"tester","nickname":"Tester","giftName":"Rose","diamondCount":1,"repeatCount":1,"giftType":2,"repeatEnd":true}'
      return readJson(req).then((body) => {
        const event = normalizeIncoming(body);
        if (!event) return json(res, 400, { ok: false, error: "unknown event type" });
        emitEvent(event);
        return json(res, 200, { ok: true, event });
      });
    }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
    serveStatic(req, res, url.pathname);
  });

  const io = new Server(httpServer, { cors: { origin: "*", methods: ["GET", "POST"] } });

  function bridgeStatus() {
    return {
      ok: true,
      tiktokConnected: state.tiktokConnected,
      connecting: state.connecting,
      username: state.username,
      roomId: state.roomId,
      connectorInstalled: Boolean(connector),
    };
  }
  function emitEvent(event) {
    if (event && event.type === "roomUser" && event.viewerCount === null) return;
    io.emit("event", event);
  }
  function emitStatus(extra = {}) {
    io.emit("bridgeStatus", { ...bridgeStatus(), ...extra });
  }

  io.on("connection", (socket) => {
    socket.emit("bridgeStatus", bridgeStatus());
    socket.on("connect:tiktok", ({ username } = {}) => {
      const name = sanitizeUsername(username);
      if (name) connectTikTok(name).catch((e) => console.error("[bridge]", e?.message || e));
    });
    socket.on("disconnect:tiktok", () => disconnectTikTok());
  });

  function normalizeIncoming(body) {
    if (!body || typeof body !== "object") return null;
    switch (body.type) {
      case "gift": return normalizeGiftEvent(withUserDefaults(body), connection?.availableGifts);
      case "chat": return normalizeChatEvent(body);
      case "like": return normalizeLikeEvent(body);
      case "follow": return normalizeSocialEvent(body, "follow");
      case "share": return normalizeSocialEvent(body, "share");
      case "roomUser": return normalizeRoomUserEvent(body);
      default: return null;
    }
  }
  function withUserDefaults(body) {
    return {
      nickname: "Tester", uniqueId: "tester", giftName: "Rose", diamondCount: 1,
      repeatCount: 1, giftType: 2, repeatEnd: true,
      ...body,
    };
  }

  async function connectTikTok(username) {
    if (!connector) {
      emitStatus({ message: "tiktok-live-connector is not installed — run `npm install` in gift-bridge/ first." });
      return;
    }
    if (state.connecting || state.tiktokConnected) {
      if (state.username === username) return;
      await disconnectTikTok();
    }
    state.intentionalDisconnect = false;
    if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }

    const { TikTokLiveConnection, WebcastEvent, ControlEvent } = connector;
    const ev = (name) => WebcastEvent?.[name] ?? name.toLowerCase();
    const ctrl = (name) => ControlEvent?.[name] ?? name.toLowerCase();

    connection = new TikTokLiveConnection(username, {
      processInitialData: false,       // don't replay gifts from before we joined
      fetchRoomInfoOnConnect: true,    // fail fast with a clear error if not LIVE
      enableExtendedGiftInfo: true,    // gift names + diamond costs
      apiKey: process.env.SIGN_API_KEY || undefined,
    });
    state.username = username;
    state.connecting = true;
    emitStatus({ state: "connecting", message: "Connecting to @" + username + "…" });
    console.log("[bridge] connecting to @" + username + " …");

    // Register ALL listeners before connect() — early events can fire first.
    connection.on(ev("GIFT"), (event) => emitEvent(normalizeGiftEvent(event, connection.availableGifts)));
    connection.on(ev("CHAT"), (event) => emitEvent(normalizeChatEvent(event)));
    connection.on(ev("LIKE"), (event) => emitEvent(normalizeLikeEvent(event)));
    connection.on(ev("FOLLOW"), (event) => emitEvent(normalizeSocialEvent(event, "follow")));
    connection.on(ev("SHARE"), (event) => emitEvent(normalizeSocialEvent(event, "share")));
    connection.on(ev("ROOM_USER"), (event) => emitEvent(normalizeRoomUserEvent(event)));
    connection.on(ctrl("CONNECTED"), (s) => {
      state.tiktokConnected = true;
      state.connecting = false;
      state.reconnectAttempts = 0;
      state.roomId = s?.roomId ?? null;
      console.log("[bridge] connected to @" + username + " (room " + state.roomId + ")");
      emitStatus();
    });
    connection.on(ctrl("DISCONNECTED"), ({ code, reason } = {}) => {
      state.tiktokConnected = false;
      state.connecting = false;
      console.log("[bridge] disconnected:", code || "", reason || "");
      emitStatus({ message: "TikTok disconnected. Reconnecting soon — or press Connect again." });
      scheduleReconnect();
    });
    connection.on(ctrl("ERROR"), (err) => {
      const msg = err?.exception?.message || err?.info || "connector error";
      console.error("[bridge] connector error:", msg);
      emitStatus({ message: "TikTok connector: " + msg });
    });

    try {
      const s = await connection.connect();
      state.roomId = s?.roomId ?? state.roomId;
    } catch (err) {
      state.connecting = false;
      const msg = err?.message || String(err);
      // The common case: the creator is not actually LIVE right now.
      console.error("[bridge] could not connect to @" + username + ":", msg);
      emitStatus({
        message: "Could not join @" + username + " — are they LIVE right now? (" + msg + ")",
      });
    }
  }

  function scheduleReconnect() {
    if (state.intentionalDisconnect || !state.username) return;
    if (state.reconnectAttempts >= 12) {
      emitStatus({ message: "Gave up reconnecting after 12 tries. Press Connect when you are LIVE again." });
      return;
    }
    state.reconnectAttempts += 1;
    const waitMs = Math.min(30000, 3000 * state.reconnectAttempts);
    state.reconnectTimer = setTimeout(() => {
      if (!state.intentionalDisconnect && state.username) {
        connectTikTok(state.username).catch(() => {});
      }
    }, waitMs);
    if (typeof state.reconnectTimer.unref === "function") state.reconnectTimer.unref();
  }

  async function disconnectTikTok() {
    state.intentionalDisconnect = true;
    state.tiktokConnected = false;
    state.connecting = false;
    state.reconnectAttempts = 0;
    if (state.reconnectTimer) { clearTimeout(state.reconnectTimer); state.reconnectTimer = null; }
    try { await connection?.disconnect?.(); } catch (e) { /* already gone */ }
    connection = null;
    emitStatus({ message: "Disconnected from TikTok LIVE." });
  }

  function readJson(req) {
    return new Promise((resolve) => {
      let data = "";
      req.on("data", (chunk) => {
        data += chunk;
        if (data.length > 65536) req.destroy();
      });
      req.on("end", () => {
        try { resolve(data ? JSON.parse(data) : {}); } catch (e) { resolve({}); }
      });
      req.on("error", () => resolve({}));
    });
  }
  function json(res, code, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
    res.end(body);
  }

  httpServer.listen(port, host, () => {
    console.log("[bridge] Gift Storm ready at http://" + host + ":" + port + "/live.html");
    console.log("[bridge] Overlay URL for OBS / LIVE Studio capture: http://" + host + ":" + port + "/live.html?overlay=1");
    const argUser = sanitizeUsername(process.argv[2] || "");
    if (argUser) {
      connectTikTok(argUser).catch((e) => console.error("[bridge]", e?.message || e));
    } else {
      console.log("[bridge] No @username given — start the stream, then connect from the game page (or restart: npm start -- @you).");
    }
  });

  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.once(sig, async () => {
      await disconnectTikTok().catch(() => {});
      httpServer.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 2000).unref();
    });
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => { console.error("[bridge] fatal:", err); process.exit(1); });
}
