import express from "express";
import http from "http";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { verifyToken } from "@clerk/backend";
import User from "../models/user.model.js";
import { approvedIds, canMessage } from "../models/relationship.model.js";

const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const io = new Server(server, { maxHttpBufferSize: 16384, cors: { origin: allowedOrigins, credentials: true } });

export function connectionsChanged(...members) {
  for (const member of members) {
    io.to(String(member)).emit("connections:changed", { eventId: randomUUID() });
  }
}

export function identityChanged(owner) {
  io.to(String(owner)).emit("connections:identity-changed", { eventId: randomUUID() });
}

io.use(async (socket, next) => {
  try {
    const { sub, sid, exp } = await verifyToken(socket.handshake.auth.token, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    if (!sub || !sid || !Number.isFinite(exp) || exp * 1000 <= Date.now()) return next(new Error("Unauthorized"));
    const user = await User.findOne({ clerkId: sub }).select("_id");
    if (!user) return next(new Error("Unauthorized"));
    socket.data.expiresAt = exp * 1000;
    socket.data.userId = String(user._id);
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});

io.engine.on("connection_error", ({ code }) => console.warn(JSON.stringify({ event: "socket_connection_error", code })));

// Each user joins only their authenticated room. Discard in-flight reads
// when a relationship changes or the user's last tab disconnects.
const pending = new Map();
const online = id => io.sockets.adapter.rooms.has(id);

async function refresh(id, notifyPeers = false) {
  if (!online(id) && !notifyPeers) return;
  const token = { notify: notifyPeers || pending.get(id)?.notify };
  pending.set(id, token);
  try {
    const peers = (await approvedIds(id)).map(String);
    if (pending.get(id) !== token) return;
    if (online(id)) io.to(id).emit("getOnlineUsers", peers.filter(online));
    if (token.notify) {
      for (const peer of peers) if (online(peer)) void refresh(peer);
    }
  } catch {
    if (pending.get(id) === token) io.to(id).emit("getOnlineUsers", []);
  } finally {
    if (pending.get(id) === token) pending.delete(id);
  }
}

const revisions = new Map();
export function refreshPair(first, second) {
  for (const id of [String(first), String(second)]) {
    if (online(id)) {
      revisions.set(id, Symbol());
      void refresh(id);
    } else {
      pending.delete(id);
    }
  }
}

io.on("connection", socket => {
  const id = socket.data.userId;
  const firstTab = !online(id);
  socket.join(id);
  const expiry = setTimeout(() => socket.conn.close(), socket.data.expiresAt - Date.now());
  let nextTypingAt = 0;
  socket.on("typing", async event => {
    const peer = event?.receiverId;
    if (typeof peer !== "string" || !/^[a-f0-9]{24}$/.test(peer) || peer === id) return;
    if (typeof event.active !== "boolean" || Date.now() < nextTypingAt) return;
    nextTypingAt = Date.now() + 100;
    const revision = revisions.get(id);
    try {
      if (!await canMessage(id, peer)) return;
      if (!socket.connected || Date.now() >= socket.data.expiresAt || revision !== revisions.get(id)) return;
      io.to(peer).volatile.emit("typing", { senderId: id, active: event.active });
    } catch {
      // A failed authorization read suppresses this ephemeral event.
    }
  });
  void refresh(id, firstTab);
  socket.on("disconnect", () => {
    clearTimeout(expiry);
    if (!online(id)) {
      revisions.delete(id);
      void refresh(id, true);
    }
  });
});

export { app, server, io };
