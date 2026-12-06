"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { refreshSession } from "./api";
import { useAuth } from "./auth";

// One Socket.IO connection per signed-in tab, straight to the backend (the
// Next.js /api rewrite does not carry WebSockets). It authenticates with the
// session cookie (localhost cookies are shared across ports). Events only carry ids; pages
// refetch over REST when told something changed.
const REALTIME_URL = process.env.NEXT_PUBLIC_REALTIME_URL ?? "http://localhost:5050";

const SocketContext = createContext<Socket | null>(null);

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    if (!user) return;
    const next = io(REALTIME_URL, { withCredentials: true, transports: ["websocket"] });
    // An expired access cookie: refresh it and connect again.
    next.on("connect_error", (error) => {
      if (error.message === "UNAUTHORIZED") void refreshSession().then((ok) => ok && next.connect());
    });
    setSocket(next);
    return () => {
      next.disconnect();
      setSocket(null);
    };
  }, [user]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

// Calls `handler` for every `event`, and on reconnect (anything may have been
// missed while disconnected). The latest handler is used without resubscribing.
export function useRealtime(event: "notification" | "report:changed", handler: () => void) {
  const socket = useContext(SocketContext);
  const latest = useRef(handler);
  latest.current = handler;

  useEffect(() => {
    if (!socket) return;
    const call = () => latest.current();
    socket.on(event, call);
    socket.io.on("reconnect", call);
    return () => {
      socket.off(event, call);
      socket.io.off("reconnect", call);
    };
  }, [socket, event]);
}

// Joins the report's room while mounted (the server checks access) and calls
// `onChange` whenever someone changes the report.
export function useWatchReport(reportId: string | null, onChange: () => void) {
  const socket = useContext(SocketContext);

  useEffect(() => {
    if (!socket || !reportId) return;
    const watch = () => socket.emit("report:watch", reportId);
    if (socket.connected) watch();
    socket.on("connect", watch); // rooms are per connection: rejoin after reconnecting
    return () => {
      socket.off("connect", watch);
      socket.emit("report:unwatch", reportId);
    };
  }, [socket, reportId]);

  useRealtime("report:changed", onChange);
}
