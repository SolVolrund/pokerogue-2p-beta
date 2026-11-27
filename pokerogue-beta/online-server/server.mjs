import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { PrivateRewardRoom, validRewardAction } from "./private-rewards.mjs";

const GAME_PROTOCOL = "pokerogue-2p-local-input";
const CONTROL_PROTOCOL = "pokerogue-online-v1";
const DEFAULT_BUILD_ID = "release-2026-11-19-sync1";
// Includes JSON escaping around the up-to-3-MiB saved-run string.
const MAX_PAYLOAD = 8 * 1024 * 1024;
const SEATS = ["p1", "p2", "p3", "ep"];
const diagnosticMessageTypes = new Set([
  "authenticate", "private-draft", "private-pause", "private-fight", "start-ready", "start-cancel", "start-commit",
  "load-request", "load-ready", "load-failed", "load-applied", "load-cancel", "title-reset",
  "input-accepted", "input-request", "state-checkpoint", "profile-snapshot", "run-bootstrap", "title-start", "settings-sync",
  ...["reward", "battle-team"].flatMap(prefix => ["open", "action", "review", "applied", "done", "fallback"].map(type => `${prefix}-${type}`)),
]);
const seatIndex = seat => (seat === "ep" ? "ep" : SEATS.indexOf(seat));
function parsePrivatePick(pick, fieldActions, specials, deferred) {
  if (!pick || !Number.isSafeInteger(pick.actor)) return;
  if (pick.special !== undefined && (!specials || pick.kind !== undefined || !["tera", "z"].includes(pick.special))) return;
  const { actor, kind, targetId, typeId, moveIndex, ball, reserve, baton, slot, move, target } = pick;
  switch (kind) {
    case "autoFight":
      if (deferred) return { actor, kind };
      break;
    case "pass":
      if (fieldActions) return { actor, kind };
      break;
    case "reposition":
      if (fieldActions && Number.isInteger(pick.position) && pick.position >= 0 && pick.position <= 4)
        return { actor, kind, position: pick.position };
      break;
    case "medicine":
      if (Number.isSafeInteger(targetId) && typeof typeId === "string" && /^[A-Z0-9_]{1,64}$/.test(typeId)
        && (moveIndex === undefined || Number.isInteger(moveIndex) && moveIndex >= 0 && moveIndex < 4))
        return { actor, kind, targetId, typeId, ...(moveIndex !== undefined ? { moveIndex } : {}) };
      break;
    case "ball":
      if (Number.isSafeInteger(targetId) && Number.isSafeInteger(ball) && ball >= 0) return { actor, kind, targetId, ball };
      break;
    case "switch":
      if (Number.isSafeInteger(reserve) && reserve !== actor && typeof baton === "boolean") return { actor, kind, reserve, baton };
      break;
    case undefined:
      if (Number.isInteger(slot) && slot >= 0 && slot < 4 && Number.isSafeInteger(move) && move > 0
        && (target === null || Number.isSafeInteger(target))) return { actor, slot, move, target, ...(pick.special && { special: pick.special }) };
  }
}
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const normalizeName = value =>
  typeof value === "string"
    ? Array.from(
        value
          .normalize("NFC")
          .replace(/[^\p{L}\p{M}\p{N} ._'’-]/gu, "")
          .replace(/\s+/g, " ")
          .trim(),
      )
        .slice(0, 20)
        .join("")
        .trim()
    : "";

/** In-memory directory and authenticated, room-scoped relay. No game saves are persisted. */
export function createOnlineServer({
  buildId = process.env.ONLINE_BUILD_ID || DEFAULT_BUILD_ID,
  origins = (process.env.ONLINE_ORIGINS || "http://localhost:8000,http://127.0.0.1:8000").split(","),
  reservationMs = 120_000,
  heartbeatMs = 15_000,
  heartbeatTimeoutMs = 60_000,
  onDisconnect = details => console.warn("[Lobby disconnect]", JSON.stringify(details)),
  maxRooms = 100,
  loadTimeoutMs = 120_000,
} = {}) {
  const rooms = new Map();
  const tickets = new Map();
  const connections = new WeakMap();
  const disconnectSocket = (ws, code, reason, terminate = false) => {
    const state = connections.get(ws);
    if (state && !state.failureReason) {
      state.failureReason = reason;
      state.failureStats = state.snapshot();
    }
    if (terminate) ws.terminate();
    else ws.close(code, reason);
  };
  const allowedOrigins = new Set(origins);
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, perMessageDeflate: false });
  const requiredSeats = room =>
    SEATS.filter((seat, index) => (seat === "ep" ? room.setup.enemyPlayer : index < room.setup.playerCount));
  const privateFightsEnabled = room => room.setup.playerCount === 2 && !room.setup.enemyPlayer
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateTurnV7 === true);
  const privateTripleFightsEnabled = room => room.setup.playerCount === 3 && !room.setup.enemyPlayer
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateTripleFightV1 === true);
  const privateEpSeats = room => room.setup.enemyPlayer && requiredSeats(room).every(seat => room.members.get(seat)?.privateEpFightV1)
    ? requiredSeats(room).length : 0;
  const privateMenuObserversEnabled = room => requiredSeats(room).every(seat => room.members.get(seat)?.privateMenuObserversV1 === true);
  const privateContestSeats = room => (!room.setup.enemyPlayer || privateMenuObserversEnabled(room)) && requiredSeats(room).every(seat => room.members.get(seat)?.privateContestV1)
    ? room.setup.playerCount : 0;
  const privateHordeFightsEnabled = room => (privateEpSeats(room) || privateFightsEnabled(room) || privateTripleFightsEnabled(room))
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateHordeFightV1 === true);
  const privateSpecialMovesEnabled = room => requiredSeats(room).every(seat => room.members.get(seat)?.privateSpecialMoveV1 === true);
  const privateDeferredMovesEnabled = room => requiredSeats(room).every(seat => room.members.get(seat)?.privateDeferredMoveV1 === true);
  const privateEpTrainerEncountersEnabled = room => !!privateEpSeats(room) && privateDeferredMovesEnabled(room)
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateEpTrainerEncounterV1 === true);
  const privateEpWildEncountersEnabled = room => !!privateEpSeats(room) && privateDeferredMovesEnabled(room)
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateEpWildEncounterV1 === true);
  const privateFieldActionsEnabled = room => (privateTripleFightsEnabled(room) || (privateFightsEnabled(room) && privateHordeFightsEnabled(room)))
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateFieldActionsV1);
  const privateEventVotesEnabled = room => privateContestSeats(room) > 0
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateEventVotesV1);
  const privateRewardsEnabled = room => (!room.setup.enemyPlayer || privateMenuObserversEnabled(room))
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardV1 === true);
  const privateBattleTeamEditsEnabled = room => !!(privateEpSeats(room) || privateFightsEnabled(room) || privateTripleFightsEnabled(room))
    && requiredSeats(room).every(seat => room.members.get(seat)?.privateBattleTeamEditV1 === true);
  const summary = room => ({
    id: room.id,
    hostDisplayName: room.members.get("p1").displayName,
    hostSeat: "p1",
    setup: room.setup,
    partySize: room.partySize,
    buildId,
    status: room.status,
    ...(room.runMode ? { runMode: room.runMode } : {}),
    hostAtMainMenu: room.hostAtMainMenu,
    seats: Object.fromEntries([...room.members].map(([seat, member]) => [seat, { displayName: member.displayName }])),
  });
  const send = (ws, value) => {
    if (ws?.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > MAX_PAYLOAD * 2) {
      disconnectSocket(ws, 4002, "Outgoing message backlog exceeded", true);
      return;
    }
    ws.send(JSON.stringify(value));
  };
  const publish = room => {
    if (!rooms.has(room.id)) return;
    const roster = requiredSeats(room)
      .map(seat => `${seat.toUpperCase()}: ${room.members.get(seat)?.displayName || "Open"}`)
      .join(" · ");
    for (const member of room.members.values())
      send(member.ws, {
        protocol: CONTROL_PROTOCOL,
        type: "status",
        privateTurnV7: privateFightsEnabled(room),
        privateBattleTeamEditV1: privateBattleTeamEditsEnabled(room),
        privateBattleHardcoreReleaseV1: privateBattleTeamEditsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateBattleHardcoreReleaseV1 === true),
        privateMoveEditV1: requiredSeats(room).every(seat => room.members.get(seat)?.privateMoveEditV1 === true),
        privateRewardV1: privateRewardsEnabled(room),
        privateMenuObserversV1: privateMenuObserversEnabled(room),
        privateRewardProgressionV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true),
        privateRewardItemsV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true
            && room.members.get(seat)?.privateRewardItemsV1 === true),
        privateRewardFormsV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true
            && room.members.get(seat)?.privateRewardFormsV1 === true),
        privateRewardPenPalFormsV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true
            && room.members.get(seat)?.privateRewardFormsV1 === true && room.members.get(seat)?.privateRewardPenPalFormsV1 === true),
        privateRewardFusionV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true
            && room.members.get(seat)?.privateRewardFusionV1 === true),
        privateRewardPartyActionsV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true
            && room.members.get(seat)?.privateRewardPartyActionsV1 === true),
        privateRewardInventoryV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true
            && room.members.get(seat)?.privateRewardInventoryV1 === true),
        privateRewardAlphDowsingV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true
            && room.members.get(seat)?.privateRewardAlphDowsingV1 === true),
        privateRewardTradeV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true
            && room.members.get(seat)?.privateRewardTradeV1 === true),
        privateRewardTeamEditV1: privateRewardsEnabled(room)
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardTeamEditV1 === true),
        privateEpSeats: privateEpSeats(room),
        privateEpTrainerEncounterV1: privateEpTrainerEncountersEnabled(room),
        privateEpWildEncounterV1: privateEpWildEncountersEnabled(room),
        privateHordeFightV1: !!privateHordeFightsEnabled(room),
        privateSpecialMoveV1: privateSpecialMovesEnabled(room),
        privateDeferredMoveV1: privateDeferredMovesEnabled(room),
        privateTowerFightV1: requiredSeats(room).every(seat => room.members.get(seat)?.privateTowerFightV1 === true),
        privateTripleFightV1: privateTripleFightsEnabled(room),
        privateFieldActionsV1: privateFieldActionsEnabled(room),
        privateTrainerFightV1: (privateFightsEnabled(room) || privateTripleFightsEnabled(room))
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateTrainerFightV1 === true),
        privateContestSeats: privateContestSeats(room),
        privateOpeningSwitchV1: privateContestSeats(room) > 0
          && requiredSeats(room).every(seat => room.members.get(seat)?.privateOpeningSwitchV1
            && (!room.setup.enemyPlayer || room.members.get(seat)?.privateEpOpeningSwitchV1 === true)),
        privateEventVotesV1: privateEventVotesEnabled(room),
        privateEventVotesV2: privateEventVotesEnabled(room) && requiredSeats(room).every(seat => room.members.get(seat)?.privateEventVotesV2),
        ready: room.ready,
        lobby: summary(room),
        message: room.load
          ? `Loading the host's saved run · ${roster}`
          : room.ready
            ? roster
            : `Waiting for players to reach the title screen · ${roster}`,
      });
  };
  const closeRoom = (room, reason, disconnect) => {
    if (!rooms.delete(room.id)) return;
    clearTimeout(room.load?.timeout);
    clearTimeout(room.start?.timeout);
    for (const member of room.members.values()) {
      tickets.delete(member.token);
      send(member.ws, { protocol: CONTROL_PROTOCOL, type: "closed", message: reason, ...(disconnect ? { disconnect } : {}) });
      member.ws?.close(4000, "Lobby closed");
    }
  };
  const reserve = (room, seat, displayName) => {
    const member = {
      room,
      seat,
      displayName,
      token: randomBytes(32).toString("base64url"),
      id: randomUUID(),
      expires: Date.now() + reservationMs,
      ws: undefined,
      atTitle: false,
    };
    room.members.set(seat, member);
    tickets.set(member.token, member);
    publish(room);
    return { lobby: summary(room), seat, token: member.token, expiresAt: member.expires };
  };
  const json = (res, status, value) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(value));
  };
  const readBody = async req => {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (Buffer.byteLength(body) > 8192) fail(413, "Request too large");
    }
    try {
      return JSON.parse(body);
    } catch {
      fail(400, "Invalid JSON");
    }
  };
  const server = createServer(async (req, res) => {
    try {
      const origin = req.headers.origin;
      if (origin && !allowedOrigins.has(origin)) fail(403, "Origin not allowed");
      if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }
      const path = new URL(req.url, "http://localhost").pathname;
      if (req.method === "GET" && path === "/health")
        return json(res, 200, { ok: true, protocol: CONTROL_PROTOCOL, buildId });
      if (req.method === "GET" && path === "/lobbies")
        return json(res, 200, { lobbies: [...rooms.values()].map(summary), buildId });
      if (req.method === "DELETE" && path === "/membership") {
        const member = tickets.get(req.headers.authorization?.replace(/^Bearer /, ""));
        if (!member) fail(401, "Membership expired");
        if (member.seat === "p1" || member.ws || member.room.ready)
          closeRoom(member.room, "A player left. Create a new lobby to play again.");
        else {
          tickets.delete(member.token);
          member.room.members.delete(member.seat);
          publish(member.room);
        }
        return json(res, 200, { ok: true });
      }
      if (req.method !== "POST") fail(404, "Not found");
      const data = await readBody(req);
      if (!data || typeof data !== "object") fail(400, "Invalid request");
      if (data.buildId !== buildId) fail(409, "Game build differs from the lobby service. Use the same build.");
      const displayName = normalizeName(data.displayName);
      if (!displayName) fail(400, "Set a player name first");
      if (path === "/lobbies") {
        if (rooms.size >= maxRooms) fail(503, "Lobby service is full");
        const { playerCount, enemyPlayer, computerPartner } = data.setup || {};
        if (
          ![1, 2, 3].includes(playerCount)
          || typeof enemyPlayer !== "boolean"
          || (playerCount === 1 && !enemyPlayer)
          || computerPartner
        )
          fail(400, "Unsupported lobby mode");
        if (![3, 6].includes(data.partySize) || (enemyPlayer && data.partySize !== 6)) fail(400, "Invalid team size");
        const room = {
          id: randomUUID(),
          setup: { label: `${playerCount}P${enemyPlayer ? " + EP" : ""}`, playerCount, enemyPlayer },
          partySize: data.partySize,
          members: new Map(),
          status: "starting",
          hostAtMainMenu: false,
          ready: false,
          started: false,
        };
        rooms.set(room.id, room);
        return json(res, 201, reserve(room, "p1", displayName));
      }
      const match = path.match(/^\/lobbies\/([^/]+)\/join$/);
      if (!match) fail(404, "Not found");
      const room = rooms.get(match[1]);
      if (!room) fail(404, "This lobby has closed");
      if (room.started || !room.hostAtMainMenu || room.status !== "waiting")
        fail(409, "This lobby is no longer accepting players");
      if (data.seat === "p1" || !requiredSeats(room).includes(data.seat))
        fail(400, "That seat is not available in this mode");
      if (room.members.has(data.seat)) fail(409, "That seat was just taken. Choose another seat.");
      // No await between checking and reserving: concurrent requests cannot claim the same seat.
      return json(res, 201, reserve(room, data.seat, displayName));
    } catch (error) {
      json(res, error.status || 500, { error: error.status ? error.message : "Lobby service error" });
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.on("upgrade", (req, socket, head) => {
    if (
      req.url !== "/relay"
      || (req.headers.origin && !allowedOrigins.has(req.headers.origin))
      || wss.clients.size >= maxRooms * 5
    ) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws));
  });
  // Team edits must finish before a battle batch or shared pause can leave the draft.
  const flushPrivateDraft = room => {
    if (!rooms.has(room.id)) return;
    const edits = room.battleTeamSession;
    if (edits && (!edits.ready || edits.transaction || edits.queue.length)) return;
    const drafts = room.privateDrafts;
    const request = room.pauseRequest;
    const closeEdits = () => {
      if (room.battleTeamSession) room.battleTeamSession.closed = true;
      room.battleTeamSession = undefined;
    };
    if (request && requiredSeats(room).every(seat => drafts?.get(seat) === request.key)) {
      drafts.clear();
      room.privateTurn = room.pauseRequest = undefined;
      closeEdits();
      const openedAt = Date.now();
      for (const peer of room.members.values()) send(peer.ws, request.veto ? {
        protocol: CONTROL_PROTOCOL, type: "private-vetoed", key: request.key,
      } : { protocol: CONTROL_PROTOCOL, type: "private-paused", openedAt, ...request });
      return;
    }
    const turn = room.privateTurn;
    if (!turn || turn.picks.size !== requiredSeats(room).length) return;
    const { key } = turn;
    const picks = requiredSeats(room).map(seat => turn.picks.get(seat));
    const choices = key.startsWith("contest:")
      ? requiredSeats(room).filter(seat => seat !== "ep").map(seat => turn.picks.get(seat)) : picks;
    if (key.endsWith(":review") || picks.includes(null)) {
      drafts.clear();
      room.pauseRequest = undefined;
      closeEdits();
    }
    room.lastPrivateTurn = key;
    room.privateTurn = undefined;
    for (const peer of room.members.values()) send(peer.ws, {
      protocol: CONTROL_PROTOCOL, type: "private-fight-result", key, picks: picks.includes(null) ? null : choices,
    });
  };

  wss.on("connection", ws => {
    let member;
    const state = { lastPongAt: Date.now(), lastMessageAt: null, pingSentAt: null, messageType: null, failureReason: null };
    connections.set(ws, state);
    const reject = (code, reason) => disconnectSocket(ws, code, reason);
    let windowStart = Date.now();
    let frameCount = 0;
    let byteCount = 0;
    state.snapshot = () => {
      const now = Date.now();
      return {
        at: new Date(now).toISOString(), lastPongAgoMs: now - state.lastPongAt,
        lastMessageAgoMs: state.lastMessageAt === null ? null : now - state.lastMessageAt,
        pendingPingMs: state.pingSentAt === null ? null : now - state.pingSentAt,
        messageType: state.messageType, framesInWindow: frameCount, bytesInWindow: byteCount,
        windowAgeMs: now - windowStart, bufferedBytes: ws.bufferedAmount,
      };
    };
    const authTimeout = setTimeout(() => reject(4001, "Authentication required"), 15_000);
    ws.on("error", error => {
      state.failureReason ??= error.code === "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH" ? "Message payload too large" : "Connection error";
      state.failureStats ??= state.snapshot();
    });
    ws.on("pong", () => {
      state.lastPongAt = Date.now();
      state.pingSentAt = null;
    });
    ws.checkHeartbeat = () => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const now = Date.now();
      if (state.pingSentAt !== null && now - state.pingSentAt >= heartbeatTimeoutMs) {
        disconnectSocket(ws, 4002, "Heartbeat timeout", true);
        return;
      }
      // Repeated probes do not extend the deadline for an unanswered ping.
      state.pingSentAt ??= now;
      ws.ping();
    };
    ws.on("message", (raw, binary) => {
      state.lastMessageAt = Date.now();
      if (Date.now() - windowStart > 1000) {
        windowStart = Date.now();
        frameCount = 0;
        byteCount = 0;
      }
      byteCount += raw.length;
      frameCount++;
      if (binary || frameCount > 120 || byteCount > MAX_PAYLOAD * 4) {
        reject(1008, binary ? "Binary messages are not supported"
          : frameCount > 120 ? "Message limit exceeded" : "Message byte limit exceeded");
        return;
      }
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        state.messageType = "invalid-json";
        reject(1008, "Invalid JSON");
        return;
      }
      if (!msg || typeof msg !== "object") {
        state.messageType = "invalid-message";
        reject(1008, "Invalid message");
        return;
      }
      const messageType = msg.protocol === CONTROL_PROTOCOL ? msg.type : msg.kind;
      state.messageType = diagnosticMessageTypes.has(messageType) ? messageType : "unknown";
      if (!member) {
        const candidate = tickets.get(msg.token);
        if (
          msg.protocol !== CONTROL_PROTOCOL
          || msg.type !== "authenticate"
          || msg.buildId !== buildId
          || !candidate
          || candidate.ws
          || candidate.expires <= Date.now()
        ) {
          reject(4001, "Invalid or expired membership");
          return;
        }
        member = candidate;
        member.privateTurnV7 = msg.privateTurnV7 === true;
        member.privateRewardV1 = msg.privateRewardV1 === true;
        member.privateMenuObserversV1 = msg.privateMenuObserversV1 === true;
        member.privateRewardProgressionV1 = msg.privateRewardProgressionV1 === true;
        member.privateRewardItemsV1 = msg.privateRewardItemsV1 === true;
        member.privateRewardFormsV1 = msg.privateRewardFormsV1 === true;
        member.privateRewardPenPalFormsV1 = msg.privateRewardPenPalFormsV1 === true;
        member.privateRewardFusionV1 = msg.privateRewardFusionV1 === true;
        member.privateRewardPartyActionsV1 = msg.privateRewardPartyActionsV1 === true;
        member.privateRewardInventoryV1 = msg.privateRewardInventoryV1 === true;
        member.privateRewardAlphDowsingV1 = msg.privateRewardAlphDowsingV1 === true;
        member.privateRewardTradeV1 = msg.privateRewardTradeV1 === true;
        member.privateRewardTeamEditV1 = msg.privateRewardTeamEditV1 === true;
        member.privateBattleTeamEditV1 = msg.privateBattleTeamEditV1 === true;
        member.privateBattleHardcoreReleaseV1 = msg.privateBattleHardcoreReleaseV1 === true;
        member.privateMoveEditV1 = msg.privateMoveEditV1 === true;
        member.privateEpFightV1 = msg.privateEpFightV1 === true;
        member.privateEpTrainerEncounterV1 = msg.privateEpTrainerEncounterV1 === true;
        member.privateEpWildEncounterV1 = msg.privateEpWildEncounterV1 === true;
        member.privateHordeFightV1 = msg.privateHordeFightV1 === true;
        member.privateSpecialMoveV1 = msg.privateSpecialMoveV1 === true;
        member.privateDeferredMoveV1 = msg.privateDeferredMoveV1 === true;
        member.privateTowerFightV1 = msg.privateTowerFightV1 === true;
        member.privateTripleFightV1 = msg.privateTripleFightV1 === true;
        member.privateFieldActionsV1 = msg.privateFieldActionsV1 === true;
        member.privateTrainerFightV1 = msg.privateTrainerFightV1 === true;
        member.privateContestV1 = msg.privateContestV1 === true;
        member.privateOpeningSwitchV1 = msg.privateOpeningSwitchV1 === true;
        member.privateEpOpeningSwitchV1 = msg.privateEpOpeningSwitchV1 === true;
        member.privateEventVotesV1 = msg.privateEventVotesV1 === true;
        member.privateEventVotesV2 = msg.privateEventVotesV2 === true;
        member.ws = ws;
        clearTimeout(authTimeout);
        send(ws, { protocol: CONTROL_PROTOCOL, type: "authenticated" });
        publish(member.room);
        // Existing clients announce their profiles/settings to a newly attached member (including EP).
        for (const peer of member.room.members.values())
          if (peer !== member) send(peer.ws, { protocol: CONTROL_PROTOCOL, type: "peer-joined" });
        return;
      }
      const room = member.room;
      if (!rooms.has(room.id)) return;
      const host = member.seat === "p1";
      if (msg.protocol === CONTROL_PROTOCOL) {
        if (["battle-team-open", "battle-team-action", "battle-team-review", "battle-team-applied"].includes(msg.type)) {
          if (!(room.started || room.resumed) || !room.ready || !privateBattleTeamEditsEnabled(room)) {
            return reject(1008, "Private battle team editing unavailable");
          }
          const edits = room.battleTeamSession;
          if (!edits || edits.key !== msg.key || room.privateDrafts?.get(member.seat) !== msg.key) return;
          if (msg.type === "battle-team-action") {
            if (member.seat === "ep" || !["rename", "set-evolution-paused", "swap-moves", "release-fainted"].includes(msg.action?.kind)
              || !validRewardAction(msg.action)) return reject(1008, "Invalid battle team edit");
            if (msg.action.kind === "release-fainted" && !requiredSeats(room).every(seat => room.members.get(seat)?.privateBattleHardcoreReleaseV1 === true))
              return reject(1008, "Private Hardcore release unavailable");
            if (msg.action.kind === "swap-moves" && !requiredSeats(room).every(seat => room.members.get(seat)?.privateMoveEditV1 === true))
              return reject(1008, "Private move editing unavailable");
            if (room.pauseRequest || room.lastPrivateTurn === msg.key || room.privateTurn?.picks.has(member.seat)) return;
          }
          edits.receive(member.seat, { ...msg, type: msg.type.replace("battle-team-", "reward-") });
          return;
        }
        if (["reward-open", "reward-action", "reward-review", "reward-applied"].includes(msg.type)) {
          if (msg.type === "reward-action" && msg.action?.kind === "release-fainted") return reject(1008, "Invalid reward action");
          if (!(room.started || room.resumed) || !room.ready || !privateRewardsEnabled(room)) {
            return reject(1008, "Private rewards unavailable");
          }
          if (msg.type === "reward-action" && ["progress", "learn", "evolve"].includes(msg.action?.kind)
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardProgressionV1 === true)) {
            return reject(1008, "Private reward progression unavailable");
          }
          if (msg.type === "reward-action" && ["rename", "set-evolution-paused"].includes(msg.action?.kind)
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardTeamEditV1 === true)) {
            return reject(1008, "Private reward team editing unavailable");
          }
          if (msg.type === "reward-action" && ["swap-moves", "delete-move"].includes(msg.action?.kind)
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateMoveEditV1 === true
              && room.members.get(seat)?.privateRewardTeamEditV1 === true)) {
            return reject(1008, "Private move editing unavailable");
          }
          if (msg.type === "reward-action" && msg.action?.rememberMoveId !== undefined
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardItemsV1 === true
              && room.members.get(seat)?.privateRewardProgressionV1 === true)) {
            return reject(1008, "Private reward items unavailable");
          }
          if (msg.type === "reward-action" && ["set-form-item", "select-form", "select-z-crystal"].includes(msg.action?.kind)
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardFormsV1 === true
              && room.members.get(seat)?.privateRewardProgressionV1 === true)) {
            return reject(1008, "Private reward form controls unavailable");
          }
          if (msg.type === "reward-action" && msg.action?.kind === "pen-pal-form"
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardFormsV1 === true
              && room.members.get(seat)?.privateRewardProgressionV1 === true && room.members.get(seat)?.privateRewardPenPalFormsV1 === true)) {
            return reject(1008, "Private pen-pal forms unavailable");
          }
          if (msg.type === "reward-action" && msg.action?.fusion !== undefined
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardFusionV1 === true
              && room.members.get(seat)?.privateRewardProgressionV1 === true)) {
            return reject(1008, "Private reward fusion unavailable");
          }
          if (msg.type === "reward-action" && ["unsplice", "release"].includes(msg.action?.kind)
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardPartyActionsV1 === true
              && room.members.get(seat)?.privateRewardProgressionV1 === true)) {
            return reject(1008, "Private reward party actions unavailable");
          }
          if (msg.type === "reward-action" && (["manage-item", "bag-medicine", "bag-tm"].includes(msg.action?.kind)
            || (["pick", "buy"].includes(msg.action?.kind) && msg.action?.targetOwner !== undefined))
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardInventoryV1 === true
              && room.members.get(seat)?.privateRewardProgressionV1 === true)) {
            return reject(1008, "Private reward inventory unavailable");
          }
          if (msg.type === "reward-action" && ["alph-tile", "alph-spell", "dowsing"].includes(msg.action?.kind)
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardAlphDowsingV1 === true
              && room.members.get(seat)?.privateRewardProgressionV1 === true)) {
            return reject(1008, "Private reward Alph/Dowsing unavailable");
          }
          if (msg.type === "reward-action" && ["trade-offer", "trade-answer", "trade-cancel"].includes(msg.action?.kind)
            && !requiredSeats(room).every(seat => room.members.get(seat)?.privateRewardTradeV1 === true
              && room.members.get(seat)?.privateRewardProgressionV1 === true)) {
            return reject(1008, "Private reward trading unavailable");
          }
          if (typeof msg.key !== "string" || !msg.key.startsWith("reward:") || msg.key.length > 256) {
            return reject(1008, "Invalid reward key");
          }
          if (room.rewardSession?.closed) {
            room.lastRewardKey = room.rewardSession.key;
            room.rewardSession = undefined;
          }
          if (msg.key === room.lastRewardKey) return;
          if (!room.rewardSession && msg.type === "reward-open") {
            room.rewardSession = new PrivateRewardRoom(msg.key, requiredSeats(room), message => {
              for (const peer of room.members.values()) send(peer.ws, { protocol: CONTROL_PROTOCOL, ...message });
            }, message => closeRoom(room, message), requiredSeats(room).filter(seat => seat !== "ep"));
          }
          if (room.rewardSession && msg.key !== room.rewardSession.key && msg.type === "reward-open") {
            return closeRoom(room, "Players entered different reward screens.");
          }
          room.rewardSession?.receive(member.seat, msg);
          return;
        }
        if (["private-draft", "private-pause", "private-fight"].includes(msg.type)) {
          const contest = typeof msg.key === "string" && msg.key.startsWith("contest:");
          const ep = typeof msg.key === "string" && msg.key.startsWith("ep:");
          const epEncounter = ep && msg.key.startsWith("ep:encounter:");
          const epWildEncounter = ep && msg.key.startsWith("ep:wild-encounter:");
          const horde = typeof msg.key === "string" && (msg.key.startsWith("horde:") || msg.key.startsWith("ep:horde:"));
          const enabled = ep ? privateEpSeats(room) : contest ? privateContestSeats(room) : privateFightsEnabled(room) || privateTripleFightsEnabled(room);
          if (!(room.started || room.resumed) || !room.ready || !enabled || (horde && !privateHordeFightsEnabled(room))
            || (epEncounter && !privateEpTrainerEncountersEnabled(room))
            || (epWildEncounter && !privateEpWildEncountersEnabled(room))) {
            return reject(1008, "Private turn unavailable");
          }
          const { key, pick } = msg;
          if (typeof key !== "string" || !key.length || key.length > 256) return reject(1008, "Invalid turn key");
          if (contest && member.seat === "ep" && msg.type === "private-fight" && pick !== -1 && pick !== null) {
            return reject(1008, "Enemy player cannot vote in player menus");
          }
          const drafts = room.privateDrafts ??= new Map();
          if (msg.type === "private-draft") {
            drafts.set(member.seat, key);
            if (!contest && privateBattleTeamEditsEnabled(room)) {
              if (room.battleTeamSession && room.battleTeamSession.key !== key) return closeRoom(room, "Players opened different battle turns.");
              room.battleTeamSession ??= new PrivateRewardRoom(key, requiredSeats(room), message => {
                for (const peer of room.members.values()) send(peer.ws, {
                  protocol: CONTROL_PROTOCOL, ...message, type: message.type.replace("reward-", "battle-team-"),
                });
                if (message.type === "reward-ready" || message.type === "reward-result") queueMicrotask(() => flushPrivateDraft(room));
              }, message => closeRoom(room, message));
            }
          } else if (drafts.get(member.seat) !== (msg.type === "private-fight" ? key.replace(/:review$/, "") : key)) {
            return; // Late input from a committed or interrupted draft.
          }
          // Like Esc, a veto waits for all menus to open, not for all players to choose.
          const veto = msg.type === "private-fight" && key.startsWith("contest:unanimous:")
            && !key.endsWith(":review") && pick === 1 && privateEventVotesEnabled(room);
          if (msg.type !== "private-fight" || veto) {
            if (veto && !room.privateTurn?.picks.has(member.seat)) room.pauseRequest ??= { key, veto: true };
            if (msg.type === "private-pause") room.pauseRequest ??= { key, owner: seatIndex(member.seat) };
            flushPrivateDraft(room);
            return;
          }
          let action;
          if (ep) {
            const maxPicks = horde ? (member.seat === "ep" ? 5 : 1) : 3;
            if (Array.isArray(pick) && pick.length >= 1 && pick.length <= maxPicks) {
              const parsed = pick.map(p => parsePrivatePick(p, true, member.seat !== "ep" && privateSpecialMovesEnabled(room), privateDeferredMovesEnabled(room)));
              if (parsed.every(Boolean) && new Set(parsed.map(p => p.actor)).size === parsed.length) action = parsed;
            }
          } else {
            action = contest ? (Number.isSafeInteger(pick) ? pick : undefined) : parsePrivatePick(pick, privateFieldActionsEnabled(room), privateSpecialMovesEnabled(room), privateDeferredMovesEnabled(room));
          }
          const valid = pick === null || action !== undefined;
          if (typeof key !== "string" || !key.length || key.length > 256 || !valid) {
            return reject(1008, "Invalid private turn");
          }
          if (key === room.lastPrivateTurn) return;
          const turn = room.privateTurn ??= { key, picks: new Map() };
          if (turn.key !== key) return closeRoom(room, "Players submitted different battle turns.");
          if (turn.picks.has(member.seat)) return;
          turn.picks.set(member.seat, action ?? null);
          flushPrivateDraft(room);
          return;
        }
        if (msg.type === "start-wait") {
          const start = room.start;
          if (!start || start.committed || msg.seed !== start.seed || room.load || room.resumed) return;
          if (!start.timeout) {
            start.timeout = setTimeout(
              () => closeRoom(room, "New-run startup timed out. Leave and create a new lobby."),
              loadTimeoutMs,
            );
          }
          start.waiting.add(member.seat);
          room.ready = false;
          publish(room);
          send(ws, { protocol: CONTROL_PROTOCOL, type: "start-prepare", startId: start.id });
          return;
        }
        if (msg.type === "start-ready" || msg.type === "start-cancel") {
          const start = room.start;
          if (!start || start.committed || msg.startId !== start.id) return;
          if (msg.type === "start-cancel") {
            if (!host) {
              reject(1008, "Only the host can cancel startup");
              return;
            }
            clearTimeout(start.timeout);
            room.start = undefined;
            room.runMode = undefined;
            room.ready = false;
            room.status = "starting";
            for (const peer of room.members.values()) {
              peer.atTitle = false;
              send(peer.ws, { protocol: CONTROL_PROTOCOL, type: "start-cancel", startId: start.id, seed: start.seed });
            }
            publish(room);
            return;
          }
          if (!start.waiting.has(member.seat)) return;
          start.acknowledgements.add(member.seat);
          if (requiredSeats(room).every(seat => start.acknowledgements.has(seat))) {
            clearTimeout(start.timeout);
            start.committed = true;
            room.ready = true;
            room.status = "in-progress";
            for (const peer of room.members.values())
              send(peer.ws, { protocol: CONTROL_PROTOCOL, type: "start-commit", startId: start.id });
            publish(room);
          }
          return;
        }
        if (
          msg.type === "title-reset"
          && host
          && !room.load
          && [...room.members.values()].every(peer => peer.phase === "TitlePhase")
        ) {
          room.privateTurn = undefined;
          room.lastPrivateTurn = undefined;
          room.privateDrafts?.clear();
          room.battleTeamSession = undefined;
          room.rewardSession = undefined;
          room.lastRewardKey = undefined;
          room.pauseRequest = undefined;
          for (const peer of room.members.values()) send(peer.ws, { protocol: CONTROL_PROTOCOL, type: "title-reset" });
          return;
        }
        if (msg.type === "load-request" && host) {
          const reject = message => send(ws, { protocol: CONTROL_PROTOCOL, type: "load-error", message });
          if (
            room.load
            || room.resumed
            || room.runMode
            || !room.ready
            || ![...room.members.values()].every(peer => peer.phase === "TitlePhase")
          ) {
            reject("The lobby is not ready to load a saved run.");
            return;
          }
          let save;
          try {
            if (typeof msg.snapshot !== "string" || Buffer.byteLength(msg.snapshot) > 3 * 1024 * 1024)
              throw new Error();
            save = JSON.parse(msg.snapshot);
            if (!save || typeof save !== "object") throw new Error();
          } catch {
            reject("Invalid or oversized saved run.");
            return;
          }
          const count = save.multiplayerPlayerCount ?? (save.players?.[2]?.party?.length ? 3 : 2);
          if (
            (!save.twoPlayerMode && !save.players?.length && !save.twoPlayerEnemyPlayerMode)
            || count !== room.setup.playerCount
            || !!save.twoPlayerEnemyPlayerMode !== room.setup.enemyPlayer
            || (save.twoPlayerPartySize ?? 6) !== room.partySize
            || (save.twoPlayerVsMode && (room.setup.enemyPlayer || count < 2))
            || save.twoPlayerComputerPartner
            || save.computerPartnerKey
            || save.computerPartnerPlayerIndexes?.length
            || Object.values(save.computerPartnerKeys ?? {}).some(Boolean)
            || typeof save.seed !== "string"
            || !save.seed
            || !Number.isInteger(save.waveIndex)
            || save.waveIndex < 1
            || !save.arena
            || !Array.isArray(save.enemyParty)
            || !Array.isArray(save.players)
            || save.players.slice(0, count).length !== count
            || save.players.slice(0, count).some(player => !Array.isArray(player?.party) || !player.party.length)
            || save.players
              .slice(1)
              .some(player => Array.isArray(player?.party) && player.party.some(pokemon => pokemon?.computerPartnerAce))
          ) {
            reject("The saved run does not match this lobby or is missing multiplayer data.");
            return;
          }
          const loadId = randomUUID();
          const snapshotHash = createHash("sha256").update(msg.snapshot).digest("hex");
          room.load = {
            id: loadId,
            snapshotHash,
            acknowledgements: new Map(),
            timeout: setTimeout(
              () => closeRoom(room, "Saved-run loading timed out. Leave and create a new lobby."),
              loadTimeoutMs,
            ),
          };
          room.ready = false;
          room.runMode = room.setup.enemyPlayer ? "ep" : save.twoPlayerVsMode ? "vs" : "coop";
          room.started = true;
          room.hostAtMainMenu = false;
          room.status = "starting";
          publish(room);
          for (const peer of room.members.values())
            send(peer.ws, {
              protocol: CONTROL_PROTOCOL,
              type: "load-prepare",
              loadId,
              snapshotHash,
              snapshot: msg.snapshot,
            });
          return;
        }
        if ((msg.type === "load-ready" || msg.type === "load-failed") && room.load) {
          const load = room.load;
          if (msg.loadId !== load.id) return; // Ignore acknowledgements from an earlier transaction.
          if (msg.type === "load-failed") {
            const detail = typeof msg.message === "string" ? msg.message.slice(0, 240) : "Could not restore the run.";
            closeRoom(room, `${member.seat.toUpperCase()} failed to load: ${detail}`);
            return;
          }
          if (msg.snapshotHash !== load.snapshotHash || !/^[a-f0-9]{64}$/.test(msg.stateHash || "")) {
            closeRoom(room, "Saved-run verification failed. Leave and create a new lobby.");
            return;
          }
          load.acknowledgements.set(member.seat, msg.stateHash);
          if (requiredSeats(room).every(seat => load.acknowledgements.has(seat))) {
            if (new Set(load.acknowledgements.values()).size !== 1) {
              closeRoom(
                room,
                "Players restored different run states. Check game versions and overrides before retrying.",
              );
              return;
            }
            clearTimeout(load.timeout);
            room.load = undefined;
            room.resumed = true;
            room.ready = true;
            room.status = "in-progress";
            for (const peer of room.members.values())
              send(peer.ws, { protocol: CONTROL_PROTOCOL, type: "load-commit", loadId: load.id });
            publish(room);
          }
          return;
        }
        // Late duplicate acknowledgements are harmless; guest requests cannot initiate a transfer.
        if (msg.type === "load-ready" || msg.type === "load-failed") return;
        reject(1008, "Unauthorized lobby control");
        return;
      }
      const ownIndex = seatIndex(member.seat);
      const sharedKinds = ["state-checkpoint", "profile-snapshot"];
      const kinds = host
        ? [...sharedKinds, "input-accepted", "run-bootstrap", "title-start", "settings-sync"]
        : [...sharedKinds, "input-request"];
      if (
        msg.protocol !== GAME_PROTOCOL
        || msg.version !== 1
        || msg.sessionId !== room.id
        || !kinds.includes(msg.kind)
        || !Number.isSafeInteger(msg.sequence)
        || msg.sequence < 0
        || (msg.kind !== "input-accepted" && msg.playerIndex !== ownIndex)
        || (msg.kind === "input-accepted" && !requiredSeats(room).some(seat => seatIndex(seat) === msg.playerIndex))
        || (msg.kind === "profile-snapshot"
          && (msg.profileSnapshot?.playerIndex !== ownIndex
            || (ownIndex === "ep"
              ? typeof msg.profileSnapshot?.identity?.name !== "string"
                || msg.profileSnapshot.identity.name.length > 40
                || typeof msg.profileSnapshot.identity.characterId !== "string"
                || msg.profileSnapshot.identity.characterId.length > 80
                || msg.profileSnapshot.systemSave !== undefined
                || msg.profileSnapshot.starterPreferences !== undefined
              : typeof msg.profileSnapshot?.systemSave !== "string")))
      ) {
        reject(1008, "Message does not match reserved seat");
        return;
      }
      if (["input-accepted", "input-request", "title-start", "run-bootstrap"].includes(msg.kind) && !room.ready) return;
      if (msg.kind === "title-start" && msg.titleStart?.action === "load-session") {
        reject(1008, "Saved runs require the shared load protocol");
        return;
      }
      if (msg.kind === "title-start") {
        const start = msg.titleStart;
        if (
          start?.action !== "new-run"
          || start.playerCount !== room.setup.playerCount
          || start.partySize !== room.partySize
          || typeof start.vsMode !== "boolean"
          || start.enemyPlayerMode !== room.setup.enemyPlayer
          || (start.vsMode && (room.setup.enemyPlayer || room.setup.playerCount < 2))
          || !Array.isArray(start.computerPartnerPlayerIndexes)
          || start.computerPartnerPlayerIndexes.length
          || Object.keys(start.computerPartnerKeys ?? {}).length
          || room.resumed
        ) {
          reject(1008, "Run settings do not match the lobby");
          return;
        }
        const runMode = room.setup.enemyPlayer ? "ep" : start.vsMode ? "vs" : "coop";
        if (room.runMode && room.runMode !== runMode) {
          reject(1008, "Run mode is already selected");
          return;
        }
        if (!room.runMode) {
          room.runMode = runMode;
          room.start = { id: randomUUID(), seed: start.seed, waiting: new Set(), acknowledgements: new Set(), committed: false };
          publish(room);
        }
      }
      if (msg.kind === "state-checkpoint") {
        const state = msg.checkpoint?.summary;
        member.phase = state?.phase;
        member.atTitle = state?.phase === "TitlePhase" && state?.uiModeName === "TITLE";
        if (host) {
          room.hostAtMainMenu = member.atTitle && !room.started;
          if (!room.started) room.status = member.atTitle ? "waiting" : "starting";
          else if (state?.phase && state.phase !== "TitlePhase") room.status = "in-progress";
        }
        if (
          !room.ready
          && !room.load
          && !room.start?.waiting.size
          && requiredSeats(room).every(
            seat => room.members.get(seat)?.atTitle && room.members.get(seat)?.ws?.readyState === WebSocket.OPEN,
          )
        )
          room.ready = true;
        publish(room);
      }
      if (host && ["input-accepted", "title-start"].includes(msg.kind) && !room.started) {
        room.started = true;
        room.hostAtMainMenu = false;
        room.status = "starting";
        publish(room);
      }
      // Identity and role come from the reservation, never from the incoming JSON.
      const forwarded = { ...msg, senderId: member.id, senderRole: host ? "host" : "guest" };
      for (const peer of room.members.values()) if (peer !== member) send(peer.ws, forwarded);
    });
    ws.on("close", (code) => {
      clearTimeout(authTimeout);
      if (!member || !rooms.has(member.room.id)) return;
      // Never log raw frames, client close text, names, tokens, or profile/save contents.
      const details = {
        ...(state.failureStats ?? state.snapshot()), roomId: member.room.id, seat: member.seat, code,
        reason: state.failureReason ?? (code === 1006 ? "Connection lost" : "Connection closed"),
      };
      closeRoom(member.room, `${member.seat.toUpperCase()} disconnected: ${details.reason}.`, details);
      onDisconnect(details);
    });
  });
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) ws.checkHeartbeat();
    for (const room of rooms.values())
      for (const member of room.members.values()) {
        if (!member.ws && member.expires <= Date.now()) {
          if (member.seat === "p1") {
            closeRoom(room, "Host connection timed out");
            break;
          }
          room.members.delete(member.seat);
          tickets.delete(member.token);
          publish(room);
        }
      }
  }, heartbeatMs);
  heartbeat.unref();
  return {
    server,
    listen: (port = 8788, host = "127.0.0.1") =>
      new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          resolve(server.address());
        });
      }),
    close: async () => {
      clearInterval(heartbeat);
      for (const room of rooms.values()) closeRoom(room, "Lobby service stopped");
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createOnlineServer();
  const address = await app.listen(Number(process.env.ONLINE_PORT || 8788), process.env.ONLINE_HOST || "127.0.0.1");
  console.log(
    `Online lobby service: http://${address.address}:${address.port} (build: ${process.env.ONLINE_BUILD_ID || DEFAULT_BUILD_ID})`,
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => {
      void app.close();
    });
}
