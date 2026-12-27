import express from "express";
import http from "http";
import { Server } from "socket.io";
import { verifyToken } from "@clerk/backend";
import User from "../models/user.model.js";

const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const io = new Server(server, { maxHttpBufferSize: 16384, cors: { origin: allowedOrigins, credentials: true } });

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

const online = new Set();
io.on("connection", (socket) => {
  const id = socket.data.userId;
  socket.join(id);
  // Closing the transport lets the client reconnect with a fresh Clerk token.
  const expiry = setTimeout(() => socket.conn.close(), socket.data.expiresAt - Date.now());
  let nextTypingAt = 0;
  socket.on("typing", (event) => {
    const peer = event?.receiverId;
    if (typeof peer !== "string" || !online.has(peer) || peer === id) return;
    if (typeof event.active !== "boolean") return;
    if (Date.now() < nextTypingAt) return;
    nextTypingAt = Date.now() + 100;
    io.to(peer).volatile.emit("typing", { senderId: id, active: event.active });
  });
  online.add(id);
  io.emit("getOnlineUsers", [...online]);
  socket.on("disconnect", () => {
    clearTimeout(expiry);
    if (!io.sockets.adapter.rooms.has(id)) online.delete(id);
    io.emit("getOnlineUsers", [...online]);
  });
});

export { app, server, io };
