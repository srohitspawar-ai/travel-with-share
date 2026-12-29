// The same login as the website (Clerk). The public key comes from our server, like on the website, so the app
// has no keys in it and follows when the website's login changes.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ClerkProvider, useAuth as useClerkAuth, useSSO, useUser } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import * as WebBrowser from "expo-web-browser";
import { apiGet, ApiError, setTokenGetter, SITE } from "./api";
import { errorMessage } from "./format";
import { forgetPush } from "./push";
import { queryClient } from "./queryClient";
import type { AuthUser } from "./types";

WebBrowser.maybeCompleteAuthSession();

export type Way = "google" | "apple";
interface AuthState {
  user: AuthUser | null | undefined; // undefined = still checking
  signingIn: boolean;
  error: string | null;
  /** The app could not start: no internet, or our server does not answer. */
  offline: boolean;
  retry: () => void;
  signIn: (way: Way) => Promise<void>;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthState | null>(null);

/** The login comes back to the app here. This exact address must be allowed in the Clerk dashboard (mobile/README.md). */
const RETURN_TO = "travelwithshare://sso-callback";
const CONFIG_KEY = "login-config";
interface Config { publishable_key: string; proxy_url: string }
const none = async () => undefined;

function Bridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn, getToken, signOut: clerkOut } = useClerkAuth();
  const { user: account } = useUser();
  const { startSSOFlow } = useSSO();
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [tries, setTries] = useState(0);
  const name = account?.firstName || account?.fullName || null;
  const email = account?.primaryEmailAddress?.emailAddress ?? null;

  const signOut = useCallback(async () => {
    await forgetPush();
    queryClient.clear();
    setUser(null);
    await clerkOut().catch(() => undefined);
    setTokenGetter(null);
    queryClient.clear();
  }, [clerkOut]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setTokenGetter(null);
      queryClient.clear();
      setUser(null);
      return;
    }
    let alive = true;
    setTokenGetter(() => getToken());
    setOffline(false);
    apiGet<AuthUser>("/auth/me").then(
      (me) => alive && setUser({ ...me, name: name ?? me.name, email: email ?? me.email }),
      (e) => {
        if (!alive) return;
        // Refused: the account was stopped or deleted. Anything else is the network, so keep the login.
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          setError(errorMessage(e));
          void signOut();
        } else setOffline(true);
      },
    );
    return () => { alive = false; };
  }, [isLoaded, isSignedIn, getToken, signOut, name, email, tries]);

  const signIn = useCallback(async (way: Way) => {
    setError(null);
    setSigningIn(true);
    try {
      const { createdSessionId, setActive, authSessionResult } = await startSSOFlow({ strategy: `oauth_${way}`, redirectUrl: RETURN_TO });
      if (createdSessionId) {
        queryClient.clear();
        await setActive?.({ session: createdSessionId });
      } else if (authSessionResult?.type !== "cancel" && authSessionResult?.type !== "dismiss") setError("Sign-in did not finish. Please try again.");
    } catch (e) {
      const said = (e as { errors?: { longMessage?: string; message?: string }[] }).errors?.[0];
      setError(said?.longMessage || said?.message || "Could not open sign-in. Check your internet and try again.");
    } finally {
      setSigningIn(false);
    }
  }, [startSSOFlow]);

  const value = useMemo<AuthState>(() => ({ user, signingIn, error, offline, retry: () => setTries((n) => n + 1), signIn, signOut }), [user, signingIn, error, offline, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [offline, setOffline] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const saved = await AsyncStorage.getItem(CONFIG_KEY).then((t) => (t ? (JSON.parse(t) as Config) : null)).catch(() => null);
      if (alive && saved) setConfig(saved); // start at once; a change is used the next time
      // The free server may need a minute to wake up.
      for (let i = 0; alive && i < 8; i++) {
        try {
          const c = await apiGet<Config & { enabled: boolean }>("/clerk/config");
          if (!c.enabled) throw new Error("not ready");
          const fresh = { publishable_key: c.publishable_key, proxy_url: c.proxy_url };
          await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(fresh)).catch(() => undefined);
          if (alive && !saved) setConfig(fresh);
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 2_500));
        }
      }
      if (alive && !saved) setOffline(true);
    })();
    return () => { alive = false; };
  }, [tries]);

  const waiting = useMemo<AuthState>(() => ({ user: undefined, signingIn: false, error: null, offline, retry: () => { setOffline(false); setTries((n) => n + 1); }, signIn: none, signOut: none }), [offline]);
  if (!config) return <Ctx.Provider value={waiting}>{children}</Ctx.Provider>;
  return (
    <ClerkProvider publishableKey={config.publishable_key} proxyUrl={config.proxy_url ? `${SITE}${config.proxy_url}` : undefined} tokenCache={tokenCache}>
      <Bridge>{children}</Bridge>
    </ClerkProvider>
  );
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}

/** The signed-in user's id (same as on the website). */
export function useMe(): string {
  return useAuth().user?.user_id ?? "";
}

export function useDisplayName(): string {
  const u = useAuth().user;
  return (u?.name?.split(" ")[0] || u?.email?.split("@")[0] || "Traveller").slice(0, 60);
}
