import { AsyncLocalStorage } from "node:async_hooks";
import type { Server as HttpServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import jwt from "jsonwebtoken";
import { createClient } from "redis";
import { Server } from "socket.io";
import { env } from "../config/env.js";
import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";

// Live updates over Socket.IO. Each signed-in socket joins `user:<id>`; a
// report page joins `report:<id>` after an access check. The Redis adapter
// relays emits between backend processes, so any server can reach any socket.
//
// Events carry ids only: the client refetches over REST, which re-applies
// the normal authorization rules. A missed event (disconnect) costs nothing
// beyond staleness, and the web app still refetches on navigation.
//
// Emits must happen only after the database change commits, so code inside a
// transaction queues them (see `transaction` below) and they are flushed after
// commit. Without a live server (tests, scripts) emitting is a no-op.

type RealtimeEvent = { room: string; name: "notification" | "report:changed"; payload: Record<string, string> };

let io: Server | undefined;
let redisClients: { quit: () => Promise<unknown> }[] = [];

const pending = new AsyncLocalStorage<RealtimeEvent[]>();

const emit = (event: RealtimeEvent) => {
  io?.to(event.room).emit(event.name, event.payload);
};

const queue = (event: RealtimeEvent) => {
  const store = pending.getStore();
  if (store) store.push(event);
  else emit(event);
};

export const pushNotification = (userId: string, notification: { type: string; title: string; reportId?: string }) =>
  queue({
    room: `user:${userId}`,
    name: "notification",
    payload: { type: notification.type, title: notification.title, ...(notification.reportId ? { reportId: notification.reportId } : {}) },
  });

export const pushReportChanged = (reportId: string) =>
  queue({ room: `report:${reportId}`, name: "report:changed", payload: { reportId } });

// Drop-in for prisma.$transaction(fn) that delivers queued events after commit
// and discards them on rollback.
export const transaction = async <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> => {
  const events: RealtimeEvent[] = [];
  const result = await pending.run(events, () => prisma.$transaction(fn));
  events.forEach(emit);
  return result;
};

const userIdFromToken = (token: unknown) => {
  if (typeof token !== "string") return undefined;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    return typeof payload === "object" && typeof payload.userId === "string" ? payload.userId : undefined;
  } catch {
    return undefined;
  }
};

export const startRealtime = async (
  server: HttpServer,
  canWatchReport: (userId: string, reportId: string) => Promise<boolean>
) => {
  io = new Server(server, { cors: { origin: env.CORS_ORIGINS } });

  if (env.REDIS_URL) {
    const pub = createClient({ url: env.REDIS_URL });
    const sub = pub.duplicate();
    pub.on("error", (error: unknown) => console.error("Redis error", error));
    sub.on("error", (error: unknown) => console.error("Redis error", error));
    await Promise.all([pub.connect(), sub.connect()]);
    redisClients = [pub, sub];
    io.adapter(createAdapter(pub, sub));
    console.log("Realtime: Socket.IO with Redis adapter");
  } else {
    console.warn("Realtime: REDIS_URL not set, events reach only this process");
  }

  io.use((socket, next) => {
    const userId = userIdFromToken(socket.handshake.auth.token);
    if (!userId) return next(new Error("UNAUTHORIZED"));
    socket.data.userId = userId;
    next();
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(`user:${userId}`);

    socket.on("report:watch", async (reportId: unknown, ack?: (ok: boolean) => void) => {
      const ok = typeof reportId === "string" && (await canWatchReport(userId, reportId).catch(() => false));
      if (ok) await socket.join(`report:${reportId}`);
      ack?.(ok);
    });
    socket.on("report:unwatch", (reportId: unknown) => {
      if (typeof reportId === "string") void socket.leave(`report:${reportId}`);
    });
  });
};

// Closes sockets, the HTTP server they are attached to, and Redis connections.
export const stopRealtime = async () => {
  await io?.close();
  io = undefined;
  await Promise.all(redisClients.map((client) => client.quit()));
  redisClients = [];
};
