// Phone-app sign-in (Bearer session token). Two ways, both resolved by our backend:
//  - your own Google OAuth client (components/OwnGoogleButton -> POST /api/auth/google), used
//    whenever EXPO_PUBLIC_GOOGLE_* client IDs are set at build time;
//  - otherwise Emergent-managed Google sign-in (signIn below; only works with Emergent hosting).
// The backend links both to the same account as the website login when the email matches.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { apiGet, apiPost, setApiToken, setUnauthorizedHandler } from "./api";
import { queryClient } from "./queryClient";
import type { AuthUser, SessionResult } from "./types";

WebBrowser.maybeCompleteAuthSession();

const TOKEN_KEY = "tws_session_token";
const AUTH_URL = "https://auth.emergentagent.com/";

const store = {
  get: async () => (Platform.OS === "web" ? globalThis.localStorage?.getItem(TOKEN_KEY) ?? null : SecureStore.getItemAsync(TOKEN_KEY)),
  set: async (v: string) => (Platform.OS === "web" ? globalThis.localStorage?.setItem(TOKEN_KEY, v) : SecureStore.setItemAsync(TOKEN_KEY, v)),
  clear: async () => (Platform.OS === "web" ? globalThis.localStorage?.removeItem(TOKEN_KEY) : SecureStore.deleteItemAsync(TOKEN_KEY)),
};

function extractSessionId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/[?#&]session_id=([^&#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

interface AuthState {
  user: AuthUser | null | undefined; // undefined = still checking
  signingIn: boolean;
  error: string | null;
  signIn: () => Promise<void>;
  signInWithGoogleIdToken: (idToken: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef(new Set<string>());

  const clearLocal = useCallback(async () => {
    await store.clear().catch(() => undefined);
    setApiToken(null);
    queryClient.clear();
    setUser(null);
  }, []);

  const exchange = useCallback(async (sessionId: string): Promise<boolean> => {
    if (sent.current.has(sessionId)) return true; // two sources can surface the same deep link
    sent.current.add(sessionId);
    try {
      const res = await apiPost<SessionResult>("/auth/session", { session_id: sessionId });
      await store.set(res.session_token);
      setApiToken(res.session_token);
      queryClient.clear();
      setError(null);
      setUser(res.user);
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const clean = window.location.href.replace(/[#?&]session_id=[^&#]+/, "");
        window.history.replaceState(window.history.state, "", clean);
      }
      return true;
    } catch {
      setError("Sign-in didn't complete. Please try again.");
      return false;
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void clearLocal());
    let alive = true;
    (async () => {
      // 1. A session_id in the launch URL wins over any stored token.
      const initial = Platform.OS === "web" ? (typeof window !== "undefined" ? window.location.href : null) : await Linking.getInitialURL();
      const sid = extractSessionId(initial);
      if (sid && (await exchange(sid))) return;
      // 2. Existing session.
      const saved = await store.get().catch(() => null);
      if (!saved) return alive && setUser(null);
      setApiToken(saved);
      try {
        const me = await apiGet<AuthUser>("/auth/me");
        if (alive) setUser(me);
      } catch {
        await clearLocal();
      }
    })();
    // 3. Deep link delivered while the app is running (Android often does this).
    const sub = Linking.addEventListener("url", ({ url }) => {
      const s = extractSessionId(url);
      if (s) void exchange(s);
    });
    return () => {
      alive = false;
      sub.remove();
      setUnauthorizedHandler(null);
    };
  }, [clearLocal, exchange]);

  const signIn = useCallback(async () => {
    setError(null);
    const redirectUrl = Platform.OS === "web" ? `${window.location.origin}/` : Linking.createURL("");
    const authUrl = `${AUTH_URL}?redirect=${encodeURIComponent(redirectUrl)}`;
    if (Platform.OS === "web") {
      window.location.href = authUrl;
      return;
    }
    setSigningIn(true);
    let captured: string | null = null;
    const sub = Linking.addEventListener("url", ({ url }) => {
      if (extractSessionId(url)) captured = url;
    });
    try {
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
      const url = (result.type === "success" ? result.url : null) ?? captured ?? (await Linking.getInitialURL());
      const sid = extractSessionId(url);
      if (sid) await exchange(sid);
      else if (result.type !== "cancel" && result.type !== "dismiss") setError("Sign-in didn't complete. Please try again.");
    } catch {
      setError("Could not open Google sign-in. Please try again.");
    } finally {
      sub.remove();
      setSigningIn(false);
    }
  }, [exchange]);

  const signInWithGoogleIdToken = useCallback(async (idToken: string) => {
    setError(null);
    setSigningIn(true);
    try {
      const res = await apiPost<SessionResult>("/auth/google", { id_token: idToken });
      await store.set(res.session_token);
      setApiToken(res.session_token);
      queryClient.clear();
      setUser(res.user);
    } catch {
      setError("Google sign-in could not be verified. Please try again.");
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await apiPost("/auth/logout");
    } catch {
      // signing out locally is what matters
    }
    await clearLocal();
  }, [clearLocal]);

  return <Ctx.Provider value={{ user, signingIn, error, signIn, signInWithGoogleIdToken, signOut }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

/** The signed-in user's canonical id (same as on the website). */
export function useMe(): string {
  return useAuth().user?.user_id ?? "";
}

export function useDisplayName(): string {
  const u = useAuth().user;
  return (u?.name?.split(" ")[0] || u?.email?.split("@")[0] || "Traveller").slice(0, 60);
}
