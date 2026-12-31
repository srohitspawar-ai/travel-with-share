import "@/company/theme.css";
import { Suspense, useLayoutEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Show, SignIn, UserButton, useClerk, useUser } from "@clerk/react";
import { LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Route as Logo, Sun, X } from "lucide-react";
import NotificationBell from "@/components/NotificationBell";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useAdminMe, type AdminMe } from "@/company/admin";
import { useMe } from "@/company/api";
import { allowed, PAGES, pagesFor } from "@/company/nav";
import Search from "@/company/Search";
import { Avatar, Card, Failed, Loading, PageHead } from "@/company/ui";
import { cn } from "@/lib/utils";

/** Remembered on this device only. Private windows may refuse storage; the choice then lasts for the visit. */
function useRemembered(key: string, start: string) {
  const [value, setValue] = useState(() => { try { return localStorage.getItem(key) ?? start; } catch { return start; } });
  return [value, (v: string) => { setValue(v); try { localStorage.setItem(key, v); } catch { /* kept for this visit */ } }] as const;
}

/** Puts the portal's colours on the page, and gives the customer app its own back when you leave. */
function usePortalTheme() {
  const [theme, setTheme] = useRemembered("portal-theme", "light");
  useLayoutEffect(() => {
    const root = document.documentElement;
    const before = root.classList.contains("dark");
    root.classList.add("portal");
    root.classList.toggle("dark", theme === "dark");
    return () => { root.classList.remove("portal"); root.classList.toggle("dark", before); };
  }, [theme]);
  return [theme, () => setTheme(theme === "dark" ? "light" : "dark")] as const;
}

function Brand({ small }: { small?: boolean }) {
  return (
    <Link to="/admin" aria-label="Travel With Share, dashboard" className="flex items-center gap-2.5 rounded-lg text-white">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#17365d]"><Logo className="size-5" /></span>
      {!small && <span className="font-heading leading-tight font-extrabold">Travel With Share</span>}
    </Link>
  );
}

function Rail({ me, small, onGo }: { me: AdminMe; small?: boolean; onGo?: () => void }) {
  const mine = useMe().data;
  const pages = pagesFor(me.permissions, me.role);
  const groups = [...new Set(pages.map((p) => p.group))];
  return (
    <div className="rail flex h-full flex-col bg-(--rail) text-(--rail-text)">
      <div className={cn("flex h-16 shrink-0 items-center px-4", small && "justify-center px-2")}><Brand small={small} /></div>
      <nav aria-label="Main menu" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-2">
        {groups.map((g) => (
          <div key={g} className="space-y-0.5">
            {small ? <div className="mx-2 border-t border-(--rail-line)" /> : <p className="px-3 pb-1 text-sm font-semibold opacity-80">{g}</p>}
            {pages.filter((p) => p.group === g).map(({ to, id, title, icon: Icon, count }) => {
              const n = count?.(me) ?? 0;
              return (
                <NavLink key={id} to={to} end={to === "/admin"} onClick={onGo} title={small ? title : undefined} aria-label={n ? `${title}, ${n} waiting` : title} data-testid={`menu-${id}`}
                  className={({ isActive }) => cn("relative flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium transition-colors", small && "justify-center px-0", isActive ? "bg-(--rail-active) text-white" : "hover:bg-white/10 hover:text-white")}>
                  <Icon className="size-5 shrink-0" />{!small && <span className="flex-1">{title}</span>}
                  {n > 0 && <span className={cn("rounded-full bg-white px-2 text-sm font-bold text-[#17365d]", small && "absolute top-0.5 right-0.5 px-1.5 text-xs")}>{n}</span>}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>
      {mine && (
        <div className={cn("flex shrink-0 items-center gap-3 border-t border-(--rail-line) p-4", small && "justify-center p-2")}>
          <Avatar name={mine.name} className="bg-white/15 text-white" />
          {!small && <span className="min-w-0"><b className="block truncate text-white">{mine.name}</b><span className="block truncate text-sm">{mine.title ? `${mine.title}, ${mine.role_name}` : mine.role_name}</span></span>}
        </div>
      )}
    </div>
  );
}

function Notice({ testId, title, text, children }: { testId: string; title: string; text: ReactNode; children?: ReactNode }) {
  return <Card data-testid={testId} className="mx-auto mt-10 max-w-md space-y-4 p-6 text-center"><h1 className="font-heading text-xl font-bold">{title}</h1><p className="text-muted-foreground">{text}</p>{children}</Card>;
}

function Refused() {
  const { signOut } = useClerk();
  const email = useUser().user?.primaryEmailAddress?.emailAddress;
  return (
    <Notice testId="admin-refused" title="You are not on the team" text={<>You are signed in as <b className="break-all text-foreground">{email ?? "this account"}</b>. Ask your admin for a link, or sign in with another email.</>}>
      <Button data-testid="admin-sign-out" onClick={() => void signOut({ redirectUrl: "/admin" })} className="h-11 w-full text-base">Sign in with another email</Button>
      <Link to="/" className="block text-sm text-muted-foreground underline">Open the customer app</Link>
    </Notice>
  );
}

function Portal({ theme, onTheme }: { theme: string; onTheme: () => void }) {
  const me = useAdminMe();
  const [rail, setRail] = useRemembered("portal-menu", "open");
  const [drawer, setDrawer] = useState(false);
  const small = rail === "closed";
  // The join page is opened by people who are not on the team yet.
  const joining = useLocation().pathname.startsWith("/support/join/");
  const role = me.data?.role;
  const icon = "flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground";
  return (
    <div className="flex min-h-svh bg-background text-foreground" data-testid="admin-shell">
      {role && <aside className={cn("sticky top-0 hidden h-svh shrink-0 lg:block", small ? "w-19" : "w-64")}><Rail me={me.data!} small={small} /></aside>}
      {role && (
        <Sheet open={drawer} onOpenChange={setDrawer}>
          <SheetContent side="left" showCloseButton={false} className="w-72 border-0 bg-(--rail) p-0">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <button type="button" aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute top-3 right-3 z-10 flex size-10 items-center justify-center rounded-lg text-white hover:bg-white/10"><X className="size-5" /></button>
            <Rail me={me.data!} onGo={() => setDrawer(false)} />
          </SheetContent>
        </Sheet>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-border bg-card px-3 sm:px-5">
          {role ? (
            <>
              <button type="button" aria-label="Open menu" data-testid="menu-open" onClick={() => setDrawer(true)} className={cn(icon, "lg:hidden")}><Menu className="size-5" /></button>
              <button type="button" aria-label={small ? "Make menu wide" : "Make menu small"} data-testid="menu-size" onClick={() => setRail(small ? "open" : "closed")} className={cn(icon, "hidden lg:flex")}>{small ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}</button>
              <Search permissions={me.data!.permissions} role={role} />
            </>
          ) : <span className="font-heading font-extrabold">Travel With Share</span>}
          <div className="ml-auto flex items-center gap-1">
            <button type="button" data-testid="theme-switch" aria-label={theme === "dark" ? "Use light colours" : "Use dark colours"} onClick={onTheme} className={icon}>{theme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}</button>
            {role && <NotificationBell />}
            <span className="ml-1 flex size-8 items-center"><UserButton /></span>
          </div>
        </header>
        <main className={cn("mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6", role && "pb-28 lg:pb-6")}>
          <Suspense fallback={<Loading />}>
            {joining || role ? <Outlet />
              : me.isLoading ? <Loading />
              : me.isError ? <Failed again={() => void me.refetch()} />
              : me.data?.paused ? <Notice testId="admin-paused" title="Your work account is paused" text="Talk to your manager. You can still use the customer app."><Link to="/" className="text-primary underline">Open the customer app</Link></Notice>
              : <Refused />}
          </Suspense>
        </main>
        {role && (
          <nav aria-label="Quick menu" data-testid="bottom-menu" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
            {["home", "attendance", "tasks", "approvals"].map((id) => PAGES.find((p) => p.id === id)!).map(({ id, to, title, icon: Icon, count }) => {
              const n = count?.(me.data!) ?? 0;
              return <NavLink key={id} to={to} end={to === "/admin"} aria-label={n ? `${title}, ${n} waiting` : title} className={({ isActive }) => cn("relative flex min-h-15 flex-col items-center justify-center gap-0.5 text-xs font-semibold", isActive ? "text-primary" : "text-muted-foreground")}><Icon className="size-5" />{id === "home" ? "Home" : title}{n > 0 && <span className="absolute top-1.5 left-1/2 ml-1.5 min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs font-bold text-white">{n}</span>}</NavLink>;
            })}
            <button type="button" data-testid="bottom-more" onClick={() => setDrawer(true)} className="flex min-h-15 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-muted-foreground"><Menu className="size-5" />Menu</button>
          </nav>
        )}
      </div>
    </div>
  );
}

function Login({ title }: { title: string }) {
  const { pathname } = useLocation();
  return (
    <div data-testid="admin-login" className="grid min-h-svh bg-background text-foreground lg:grid-cols-[2fr_3fr]">
      <div className="flex flex-col justify-between gap-10 bg-(--rail) p-6 text-white lg:p-10"><Brand /><p className="max-w-sm font-heading text-2xl leading-snug font-bold lg:text-3xl">One place for our team, our customers and every ride.</p><span className="hidden lg:block" /></div>
      <div className="flex flex-col items-center justify-center gap-5 px-4 py-10">
        <h1 className="font-heading text-2xl font-extrabold">{title}</h1>
        <SignIn routing="hash" withSignUp forceRedirectUrl={pathname} signUpForceRedirectUrl={pathname} />
        <Link to="/" className="flex items-center gap-1.5 text-sm text-muted-foreground underline"><LogOut className="size-4" /> I am a customer, open the app</Link>
      </div>
    </div>
  );
}

/** The team's own website inside the app: own address, own login, own menu, own colours. */
export default function CompanyShell() {
  const [theme, flip] = usePortalTheme();
  const support = useLocation().pathname.startsWith("/support");
  return (
    <>
      <Show when="signed-out"><Login title={support ? "Employee login" : "Company login"} /></Show>
      <Show when="signed-in"><Portal theme={theme} onTheme={flip} /></Show>
    </>
  );
}

/** Heading and access check shared by the pages of the portal. */
export function AdminPage({ title, text, needs, crumbs, testId, actions, children }: { title: string; text?: string; needs?: string; crumbs?: { to: string; label: string }[]; testId: string; actions?: ReactNode; children: ReactNode }) {
  const me = useAdminMe().data;
  const ok = !!me && allowed(needs, me.permissions, me.role);
  return (
    <div className="space-y-5" data-testid={testId}>
      <PageHead title={title} text={text} crumbs={crumbs}>{ok && actions}</PageHead>
      {ok ? children : <Card data-testid="admin-not-yours" className="p-5">This page is not part of your work. Ask your admin.</Card>}
    </div>
  );
}
