"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, refreshSession } from "./api";
import type { Me } from "./types";

type AuthState = {
  user: Me | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  // Re-reads /auth/me (after a profile, email or session change).
  reload: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  // /auth/me with the access cookie; if it expired, try the refresh cookie once.
  const loadMe = useCallback(async () => {
    try {
      setUser(await api<Me>("GET", "/auth/me"));
    } catch {
      setUser((await refreshSession()) ? await api<Me>("GET", "/auth/me").catch(() => null) : null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  const login = async (email: string, password: string) => {
    await api("POST", "/auth/login", { email, password }); // sets the session cookies
    await loadMe();
  };

  const register = async (name: string, email: string, password: string) => {
    await api("POST", "/auth/register", { name, email, password });
    await login(email, password);
  };

  const logout = async () => {
    await api("POST", "/auth/logout").catch(() => undefined);
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, loading, login, register, logout, reload: loadMe }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
};

// For pages that need a signed-in user: redirects to /login otherwise.
export const useRequireUser = () => {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);
  return user;
};
