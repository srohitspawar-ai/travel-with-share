import { Suspense, useEffect } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Show, SignInButton, UserButton, useUser } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { House, Truck, Inbox, Moon, Radio, Route as RouteIcon, Search, Sun, UserRound } from "lucide-react";
import { apiGet, apiPut } from "@/lib/api";
import { useMyId } from "@/lib/useMyId";
import NotificationBell from "@/components/NotificationBell";
import TruckTracker from "@/components/goods/TruckTracker";
import { cn } from "@/lib/utils";
import { setScreenColour, useScreenColour } from "@/lib/screenColour";
import type { ParcelSummary } from "@/lib/goods";
import { LIVE, parcelAsksMe, rideAsksMe } from "@/lib/useNow";

const TABS = [
  { to: "/", label: "Home", icon: House, id: "home" },
  { to: "/find", label: "Find a ride", icon: Search, id: "find" },
  { to: "/broadcast", label: "Publish", icon: Radio, id: "broadcast" },
  { to: "/requests", label: "Requests", icon: Inbox, id: "requests" },
  { to: "/goods", label: "Goods", icon: Truck, id: "goods" },
];

/** How many people wait for my answer behind this tab. */
function Dot({ n, id }: { n: number; id: string }) {
  if (!n) return null;
  return (
    <span data-testid={`nav-${id}-badge`} className="absolute -top-1.5 left-3 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[10px] font-semibold leading-4 text-white">
      {n}
    </span>
  );
}

function RequestsDot() {
  const me = useMyId();
  const { data } = useQuery({ ...LIVE, refetchInterval: 30_000 });
  return <Dot id="requests" n={data?.filter((c) => rideAsksMe(c, me)).length ?? 0} />;
}

function GoodsDot() {
  const { data } = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: 30_000 });
  return <Dot id="goods" n={data?.filter(parcelAsksMe).length ?? 0} />;
}

export function BrandMark() {
  return (
    <Link to="/" data-testid="brand-home-link" className="flex items-center gap-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-emerald-500 text-white">
        <RouteIcon className="size-4" />
      </span>
      <span className="w-min font-heading text-[12.5px] leading-[15px] font-extrabold text-white sm:w-auto sm:text-sm sm:tracking-wide"><span className="whitespace-nowrap">TRAVEL</span> <span className="whitespace-nowrap">WITH SHARE</span></span>
    </Link>
  );
}

/** Shows what one tap gives: a sun while the screen is dark, a moon while it is bright. */
function ColourButton() {
  const bright = useScreenColour() === "bright";
  const Icon = bright ? Moon : Sun;
  const name = bright ? "Make the screen dark" : "Make the screen bright";
  return (
    <button type="button" data-testid="screen-colour" aria-label={name} title={name} onClick={() => setScreenColour(bright ? "dark" : "bright")} className="flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white">
      <Icon className="size-5" />
    </button>
  );
}

/** Lets a confirmed ride partner see your sign-in photo. */
function SavePhoto() {
  const { user } = useUser();
  const url = user?.hasImage ? user.imageUrl : null;
  useEffect(() => {
    if (url) apiPut("/me/photo", { url }).catch(() => {});
  }, [url]);
  return null;
}

export default function AppShell() {
  const navigate = useNavigate();
  // From the Goods pages, "My rides" opens straight on goods.
  const onGoods = useLocation().pathname.startsWith("/goods");
  return (
    <div className="min-h-svh bg-page text-slate-50">
      <header className="sticky top-0 z-[1000] border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
          <BrandMark />
          <div className="flex shrink-0 items-center gap-0.5 min-[350px]:gap-1.5 sm:gap-3">
            <Show when="signed-in">
              <SavePhoto />
              <Link to={onGoods ? "/my-rides?type=goods" : "/my-rides"} data-testid="header-my-rides-link" className="rounded-md px-1 py-1 text-sm whitespace-nowrap text-slate-300 sm:px-2 transition-colors hover:text-white">
                My rides
              </Link>
              <NotificationBell />
              <ColourButton />
              <UserButton>
                <UserButton.MenuItems>
                  <UserButton.Action label="My rides" labelIcon={<RouteIcon className="size-4" />} onClick={() => navigate("/my-rides")} />
                  <UserButton.Action label="My profile" labelIcon={<UserRound className="size-4" />} onClick={() => navigate("/profile")} />
                </UserButton.MenuItems>
              </UserButton>
            </Show>
            <Show when="signed-out">
              <ColourButton />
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
        <Show when="signed-in">
          <TruckTracker />
        </Show>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-900" />}>
          <Outlet />
        </Suspense>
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
                    "relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors",
                    isActive ? "text-sky-400" : "text-slate-300 hover:text-white",
                  )
                }
              >
                <span className="relative">
                  <Icon className="size-6" />
                  {id === "requests" && <RequestsDot />}
                  {id === "goods" && <GoodsDot />}
                </span>
                {label}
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
