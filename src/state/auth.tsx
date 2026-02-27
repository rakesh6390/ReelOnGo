import React, { createContext, useContext, useMemo, useState } from "react";
import axios from "axios";

export type AuthUser = {
  _id: string;
  name: string;
  email: string;
  avatar?: string;
  about?: string;
  isOnline?: boolean;
  lastSeen?: string | null;
  createdAt?: string;
};

type AuthState = {
  user: AuthUser | null;
  token: string | null;
  setAuth: (next: { user: AuthUser; token?: string | null } | null) => void;
  logout: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

function storageGet(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const raw = storageGet("auth.user");
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  });
  const [token, setToken] = useState<string | null>(() => storageGet("auth.token"));

  const value = useMemo<AuthState>(
    () => ({
      user,
      token,
      setAuth: (next) => {
        if (!next) {
          setUser(null);
          setToken(null);
          storageSet("auth.user", null);
          storageSet("auth.token", null);
          return;
        }
        setUser(next.user);
        setToken(next.token ?? null);
        storageSet("auth.user", JSON.stringify(next.user));
        storageSet("auth.token", next.token ?? null);
      },
      logout: () => {
        setUser(null);
        setToken(null);
        storageSet("auth.user", null);
        storageSet("auth.token", null);
      }
    }),
    [user, token]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

export const apiBaseUrl = import.meta.env.VITE_API_URL || "http://localhost:5000";

export function createApi(token: string | null) {
  const instance = axios.create({
    baseURL: apiBaseUrl,
    withCredentials: true
  });
  instance.interceptors.request.use((config) => {
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  });
  return instance;
}

