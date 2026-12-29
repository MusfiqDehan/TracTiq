"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  apiRequest,
  clearTokens,
  getStoredTokens,
  storeTokens,
} from "@/lib/api-client";
import type {
  AuthPublicConfig,
  AuthTokenBundle,
  SeededUserSummary,
  UserProfile,
} from "@/lib/types";

export interface RegisterCompanyPayload {
  name: string;
  email: string;
  password: string;
  company_name: string;
  timezone: string;
  initial_team_name?: string;
}

export interface RegisterInvitePayload {
  code: string;
  name: string;
  email: string;
  password: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  accessToken: string | null;
  seededUsers: SeededUserSummary[];
  authConfig: AuthPublicConfig | null;
  demoModeEnabled: boolean;
  loading: boolean;
  switchUser: (userId: string) => Promise<UserProfile>;
  loginWithPassword: (email: string, password: string) => Promise<UserProfile>;
  registerCompany: (payload: RegisterCompanyPayload) => Promise<UserProfile>;
  registerWithInvite: (payload: RegisterInvitePayload) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  applyLiveFeatures: (features: Record<string, boolean>) => void;
  hasFeature: (featureKey: string) => boolean;
}

const PUBLIC_PATHS = new Set(["/", "/login", "/register", "/contact"]);

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [seededUsers, setSeededUsers] = useState<SeededUserSummary[]>([]);
  const [authConfig, setAuthConfig] = useState<AuthPublicConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const commitSession = useCallback(
    (bundle: AuthTokenBundle): UserProfile => {
      storeTokens(bundle);
      setAccessToken(bundle.access_token);
      setUser(bundle.user);
      queryClient.clear();
      return bundle.user;
    },
    [queryClient]
  );

  const switchUser = useCallback(
    async (userId: string): Promise<UserProfile> => {
      const res = await apiRequest<AuthTokenBundle>("/api/auth/switch", {
        method: "POST",
        body: { user_id: userId },
        skipAuth: true,
      });
      return commitSession(res.data);
    },
    [commitSession]
  );

  const loginWithPassword = useCallback(
    async (email: string, password: string): Promise<UserProfile> => {
      const res = await apiRequest<AuthTokenBundle>("/api/auth/login", {
        method: "POST",
        body: { email, password },
        skipAuth: true,
      });
      return commitSession(res.data);
    },
    [commitSession]
  );

  const registerCompany = useCallback(
    async (payload: RegisterCompanyPayload): Promise<UserProfile> => {
      const res = await apiRequest<AuthTokenBundle>("/api/auth/register", {
        method: "POST",
        body: payload,
        skipAuth: true,
      });
      return commitSession(res.data);
    },
    [commitSession]
  );

  const registerWithInvite = useCallback(
    async (payload: RegisterInvitePayload): Promise<UserProfile> => {
      const res = await apiRequest<AuthTokenBundle>("/api/auth/register-invite", {
        method: "POST",
        body: payload,
        skipAuth: true,
      });
      return commitSession(res.data);
    },
    [commitSession]
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST", skipAuth: true });
    } catch {
      // ignore network errors on stateless logout
    }
    clearTokens();
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    const { accessToken: token } = getStoredTokens();
    if (!token) return null;
    try {
      const meRes = await apiRequest<UserProfile>("/api/auth/me");
      setAccessToken(getStoredTokens().accessToken);
      setUser(meRes.data);
      return meRes.data;
    } catch {
      return null;
    }
  }, []);

  const applyLiveFeatures = useCallback((features: Record<string, boolean>) => {
    setUser((prev) => (prev ? { ...prev, features: { ...prev.features, ...features } } : prev));
  }, []);

  const hasFeature = useCallback(
    (featureKey: string): boolean => {
      if (!user?.features) return true;
      return user.features[featureKey] !== false;
    },
    [user]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [cfgRes, usersRes] = await Promise.allSettled([
          apiRequest<AuthPublicConfig>("/api/auth/config", { skipAuth: true }),
          apiRequest<SeededUserSummary[]>("/api/auth/users", { skipAuth: true }),
        ]);
        if (!active) return;

        const cfg = cfgRes.status === "fulfilled" ? cfgRes.value.data : null;
        const demoUsers = usersRes.status === "fulfilled" ? usersRes.value.data : [];
        if (cfg) setAuthConfig(cfg);
        setSeededUsers(demoUsers);

        const pathname =
          typeof window !== "undefined" ? window.location.pathname : "/";
        const urlParams =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search)
            : null;
        const asUser = urlParams?.get("as");
        const stored = getStoredTokens();

        if (asUser && demoUsers.some((u) => u.id === asUser)) {
          await switchUser(asUser);
          return;
        }

        if (stored.accessToken) {
          try {
            const meRes = await apiRequest<UserProfile>("/api/auth/me");
            if (!active) return;
            setAccessToken(getStoredTokens().accessToken);
            setUser(meRes.data);
            return;
          } catch {
            clearTokens();
          }
        }

        // Preserve dev/E2E auto-session ONLY on internal workspace routes when demo mode is active
        const isPublic = PUBLIC_PATHS.has(pathname);
        if (!isPublic && (cfg?.demo_mode_enabled ?? true) && demoUsers.some((u) => u.id === "u1")) {
          await switchUser("u1");
        }
      } catch {
        // backend unavailable during static/unit render
      } finally {
        if (active) setLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [switchUser]);

  const demoModeEnabled = authConfig?.demo_mode_enabled ?? seededUsers.length > 0;

  const value = useMemo(
    () => ({
      user,
      accessToken,
      seededUsers,
      authConfig,
      demoModeEnabled,
      loading,
      switchUser,
      loginWithPassword,
      registerCompany,
      registerWithInvite,
      logout,
      refreshProfile,
      applyLiveFeatures,
      hasFeature,
    }),
    [
      user,
      accessToken,
      seededUsers,
      authConfig,
      demoModeEnabled,
      loading,
      switchUser,
      loginWithPassword,
      registerCompany,
      registerWithInvite,
      logout,
      refreshProfile,
      applyLiveFeatures,
      hasFeature,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
