import { useEffect, useLayoutEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ClerkProvider, useAuth } from "@clerk/react";
import { dark } from "@clerk/ui/themes";
import { apiGet } from "@/lib/api";
import { useScreenColour } from "@/lib/screenColour";
import { beginSession, configureAuthSession } from "@/lib/session";

// Brand Clerk once: sign-in, sign-up and the user menu all pick this up.
const shape = { colorPrimary: "#0EA5E9", borderRadius: "0.75rem", fontFamily: "'DM Sans Variable', sans-serif" };
const appearances = {
  dark: { theme: dark, captcha: { theme: "dark" as const }, variables: { ...shape, colorBackground: "#111827", colorInput: "#1E293B" } },
  bright: { captcha: { theme: "light" as const }, variables: { ...shape, colorPrimary: "#0284C7", colorBackground: "#FFFFFF", colorInput: "#F8FAFC" } },
};

interface ClerkConfig {
  enabled: boolean;
  publishable_key: string;
  proxy_url: string;
}

// Registers getToken/signOut with lib/session and clears the query cache when the
// session switches, so one account's data never renders for another.
function AuthBridge({ children }: { children: React.ReactNode }) {
  const { isLoaded, sessionId, getToken, signOut } = useAuth();
  const [readySession, setReadySession] = useState<typeof sessionId>();
  useLayoutEffect(() => {
    if (!isLoaded) return;
    configureAuthSession({ getToken: () => getToken(), signOut: (redirectUrl) => signOut({ redirectUrl }) });
    if (readySession === sessionId) return;
    if (readySession !== undefined) beginSession();
    setReadySession(sessionId);
  }, [isLoaded, sessionId, readySession, getToken, signOut]);
  return isLoaded && sessionId !== undefined && readySession === sessionId ? children : null;
}

// Starts Clerk from the backend's runtime config, so live keys need no rebuild.
export default function ClerkAuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const appearance = appearances[useScreenColour()];
  const [config, setConfig] = useState<ClerkConfig | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async (attempt = 0) => {
      try {
        const cfg = await apiGet<ClerkConfig>("/clerk/config");
        if (cfg.enabled) {
          if (!cancelled) setConfig(cfg);
          return;
        }
      } catch {
        // backend restarting — retry below
      }
      if (cancelled) return;
      if (attempt >= 20) {
        setUnavailable(true);
        return;
      }
      setTimeout(() => load(attempt + 1), 1500);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (unavailable)
    return (
      <p data-testid="auth-unavailable" className="p-6 text-sm text-slate-300">
        Sign-in is unavailable right now. Refresh the page to try again.
      </p>
    );
  if (!config)
    return (
      <div className="flex min-h-svh items-center justify-center bg-page">
        <div className="size-8 animate-spin rounded-full border-2 border-sky-500 border-t-transparent" />
      </div>
    );
  return (
    <ClerkProvider
      publishableKey={config.publishable_key}
      proxyUrl={config.proxy_url || undefined}
      appearance={appearance}
      routerPush={(to: string) => navigate(to)}
      routerReplace={(to: string) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      afterSignOutUrl="/"
    >
      <AuthBridge>{children}</AuthBridge>
    </ClerkProvider>
  );
}
