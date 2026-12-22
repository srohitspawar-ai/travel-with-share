import { Link, NavLink, Navigate, Outlet } from "react-router-dom";
import { Show, SignInButton, UserButton } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { Calculator, Compass, GitFork, Inbox, Radio, Route as RouteIcon } from "lucide-react";
import { apiGet } from "@/lib/api";
import NotificationBell from "@/components/NotificationBell";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/format";
import type { Connection } from "@/lib/types";

const TABS = [
  { to: "/", label: "Explore", icon: Compass, id: "explore" },
  { to: "/broadcast", label: "Broadcast", icon: Radio, id: "broadcast" },
  { to: "/matches", label: "Matches", icon: GitFork, id: "matches" },
  { to: "/requests", label: "Requests", icon: Inbox, id: "requests" },
  { to: "/calculator", label: "Fare Split", icon: Calculator, id: "calculator" },
];

function RequestsDot() {
  const { data, isError } = useQuery({
    queryKey: ["connections", "all"],
    queryFn: () => apiGet<Connection[]>("/connections?box=all"),
    refetchInterval: 30_000,
  });
  if (isError || !data) return null;
  // Items needing *my* action are counted via the cache in pages; here: any pending incoming / accepted.
  const n = data.filter((c) => c.status === "pending" || c.status === "accepted").length;
  if (!n) return null;
  return (
    <span data-testid="nav-requests-badge" className="absolute -top-1 right-2 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[10px] font-semibold leading-4 text-white">
      {n}
    </span>
  );
}

export function BrandMark() {
  return (
    <Link to="/" data-testid="brand-home-link" className="flex items-center gap-2">
      <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-emerald-500 text-white">
        <RouteIcon className="size-4" />
      </span>
      <span className="font-heading text-sm font-extrabold tracking-wide text-white">{APP_NAME}</span>
    </Link>
  );
}

export default function AppShell() {
  return (
    <div className="min-h-svh bg-[#090D14] text-slate-50">
      <header className="sticky top-0 z-[1000] border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <BrandMark />
          <div className="flex items-center gap-3">
            <Show when="signed-in">
              <Link to="/my-rides" data-testid="header-my-rides-link" className="rounded-md px-2 py-1 text-sm text-slate-300 transition-colors hover:text-white">
                My rides
              </Link>
              <NotificationBell />
              <UserButton />
            </Show>
            <Show when="signed-out">
              <SignInButton>
                <button data-testid="header-sign-in-button" className="rounded-lg bg-sky-500 px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-sky-400">
                  Sign in
                </button>
              </SignInButton>
            </Show>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-4 pb-28">
        <Outlet />
      </main>

      <Show when="signed-in">
        <nav className="fixed inset-x-0 bottom-0 z-[1000] border-t border-slate-800/90 bg-slate-950/90 pb-[env(safe-area-inset-bottom)] shadow-2xl backdrop-blur-2xl">
          <div className="mx-auto grid max-w-3xl grid-cols-5">
            {TABS.map(({ to, label, icon: Icon, id }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                data-testid={`nav-tab-${id}`}
                className={({ isActive }) =>
                  cn(
                    "relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors",
                    isActive ? "text-sky-400" : "text-slate-500 hover:text-slate-300",
                  )
                }
              >
                <Icon className="size-5" />
                {label}
                {id === "requests" && <RequestsDot />}
              </NavLink>
            ))}
          </div>
        </nav>
      </Show>
    </div>
  );
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Show when="signed-in">{children}</Show>
      <Show when="signed-out">
        <Navigate to="/sign-in" replace />
      </Show>
    </>
  );
}
