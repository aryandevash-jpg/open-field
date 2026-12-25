import { AsyncLocalStorage } from "node:async_hooks";
import type { Server as HttpServer } from "node:http";
import { createAdapter } from "@socket.io/redis-adapter";
import { createClient } from "redis";
import { Server } from "socket.io";
import { env } from "../config/env.js";
import type { Prisma } from "../generated/prisma/client.js";
import { userIdFromAccessToken } from "../middleware/auth.js";
import { prisma } from "./prisma.js";
import { ACCESS_COOKIE, readCookie } from "./session.js";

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

// Work to run once the surrounding `transaction` commits: socket emits and
// emails. Outside a transaction it runs right away.
const pending = new AsyncLocalStorage<(() => void)[]>();

const emit = (event: RealtimeEvent) => {
  io?.to(event.room).emit(event.name, event.payload);
};

export const afterCommit = (fn: () => void) => {
  const store = pending.getStore();
  if (store) store.push(fn);
  else fn();
};

const queue = (event: RealtimeEvent) => afterCommit(() => emit(event));

export const pushNotification = (userId: string, notification: { type: string; title: string; reportId?: string }) =>
  queue({
    room: `user:${userId}`,
    name: "notification",
    payload: { type: notification.type, title: notification.title, ...(notification.reportId ? { reportId: notification.reportId } : {}) },
  });

export const pushReportChanged = (reportId: string) =>
  queue({ room: `report:${reportId}`, name: "report:changed", payload: { reportId } });

// Drop-in for prisma.$transaction(fn) that runs queued work (emits, emails)
// after commit and discards it on rollback.
export const transaction = async <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> => {
  const queued: (() => void)[] = [];
  const result = await pending.run(queued, () => prisma.$transaction(fn));
  queued.forEach((run) => run());
  return result;
};

// Same check as requireAuth, including the user's token version.
const userIdFromToken = async (token: unknown) => (typeof token === "string" ? userIdFromAccessToken(token) : undefined);

export const startRealtime = async (
  server: HttpServer,
  canWatchReport: (userId: string, reportId: string) => Promise<boolean>
) => {
  io = new Server(server, { cors: { origin: env.CORS_ORIGINS, credentials: true } });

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

  // Token in the handshake (API clients) or the session cookie (web app). A
  // cookie is only trusted from a listed web origin, so another site cannot
  // open a socket that rides on the user's cookie.
  io.use(async (socket, next) => {
    const cookieToken = readCookie(socket.handshake.headers.cookie, ACCESS_COOKIE);
    const fromAllowedOrigin = env.CORS_ORIGINS.includes(socket.handshake.headers.origin ?? "");
    const userId = await userIdFromToken(socket.handshake.auth.token ?? (fromAllowedOrigin ? cookieToken : undefined));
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
