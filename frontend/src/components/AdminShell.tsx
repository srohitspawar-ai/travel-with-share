import { Suspense, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Show, SignIn, UserButton, useClerk, useUser } from "@clerk/react";
import { ArrowLeft, Car, FileCheck2, Flag, History, LayoutDashboard, LifeBuoy, ShieldCheck, Users, UsersRound, type LucideIcon } from "lucide-react";
import NotificationBell from "@/components/NotificationBell";
import { Button } from "@/components/ui/button";
import { HELPERS, LOOKERS, ROLES, may, useAdminMe, type AdminMe, type AdminRole } from "@/lib/admin";
import { cn } from "@/lib/utils";

export const SECTIONS: { to: string; id: string; title: string; text: string; icon: LucideIcon; roles: AdminRole[]; count?: (me: AdminMe) => number; color?: string }[] = [
  { to: "/admin/customers", id: "customers", title: "Customers", text: "Everyone who uses the app", icon: Users, roles: LOOKERS },
  { to: "/admin/trips", id: "trips", title: "Rides and parcels", text: "What is on the road", icon: Car, roles: ["admin", "operations"] },
  { to: "/admin/help", id: "help", title: "Help messages", text: "Customers asking for help", icon: LifeBuoy, roles: HELPERS, count: (m) => m.help, color: "bg-sky-500 text-white" },
  { to: "/admin/reports", id: "reports", title: "Reports", text: "Problems about a person", icon: Flag, roles: HELPERS, count: (m) => m.reports, color: "bg-rose-600 text-white" },
  { to: "/admin/documents", id: "documents", title: "Check documents", text: "Truck and tempo owners", icon: FileCheck2, roles: ["admin", "checker"], count: (m) => m.documents, color: "bg-amber-500 text-slate-950" },
  { to: "/admin/team", id: "team", title: "Our people", text: "Teams and employees", icon: UsersRound, roles: ["admin", "hr"] },
  { to: "/admin/log", id: "log", title: "Who did what", text: "Every admin action is saved", icon: History, roles: [] },
];

function Login({ title }: { title: string }) {
  const { pathname } = useLocation();
  return (
    <div data-testid="admin-login" className="flex min-h-svh flex-col items-center justify-center gap-6 bg-[#090D14] px-4 py-10">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-sky-600 text-white"><ShieldCheck className="size-8" /></span>
        <h1 className="font-heading text-2xl font-extrabold text-white">{title}</h1>
        <p className="text-sm text-slate-300">Travel With Share. Only for our team.</p>
      </div>
      <SignIn routing="hash" withSignUp forceRedirectUrl={pathname} signUpForceRedirectUrl={pathname} />
      <Link to="/" className="text-sm text-slate-300 underline">I am a customer, open the app</Link>
    </div>
  );
}

function Refused() {
  const { signOut } = useClerk();
  const email = useUser().user?.primaryEmailAddress?.emailAddress;
  return (
    <div data-testid="admin-refused" className="mx-auto mt-10 max-w-md space-y-4 rounded-2xl border border-slate-800 bg-[#111827] p-6 text-center">
      <h1 className="font-heading text-xl font-bold text-white">You are not on the team</h1>
      <p className="text-sm text-slate-200">You are signed in as <b className="break-all">{email ?? "this account"}</b>. Ask your admin for a link, or sign in with another email.</p>
      <Button data-testid="admin-sign-out" onClick={() => void signOut({ redirectUrl: "/admin" })} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500">Sign in with another email</Button>
      <Link to="/" className="block text-sm text-slate-300 underline">Open the app</Link>
    </div>
  );
}

function Portal() {
  const me = useAdminMe();
  const role = me.data?.role;
  const mine = SECTIONS.filter((s) => may(role, s.roles));
  // The join page is opened by people who are not on the team yet.
  const joining = useLocation().pathname.startsWith("/support/join/");
  return (
    <div className="min-h-svh bg-[#090D14] text-slate-50" data-testid="admin-shell">
      <header className="sticky top-0 z-[1000] border-b border-slate-800 bg-slate-950">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Link to="/admin" className="flex items-center gap-2"><ShieldCheck className="size-7 text-sky-400" /><span className="font-heading font-extrabold text-white">Company portal</span></Link>
          <div className="flex items-center gap-3">
            {role && <span data-testid="admin-role" className="rounded-full border border-slate-600 px-3 py-1 text-sm text-slate-200">{ROLES[role].title}</span>}
            {role && <NotificationBell />}
            <UserButton />
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl gap-6 px-4 pt-5 pb-16">
        {role && (
          <nav aria-label="Admin menu" className="sticky top-20 hidden w-56 shrink-0 space-y-1 self-start lg:block">
            {[{ to: "/admin", id: "home", title: role === "owner" ? "Company" : "Home", icon: LayoutDashboard, count: undefined }, ...mine].map(({ to, id, title, icon: Icon, count }) => (
              <NavLink key={id} to={to} end={to === "/admin"} data-testid={`side-${id}`} className={({ isActive }) => cn("flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium", isActive ? "bg-sky-600 text-white" : "text-slate-300 hover:bg-slate-900 hover:text-white")}>
                <Icon className="size-5" /><span className="flex-1">{title}</span>
                {!!count && !!me.data && count(me.data) > 0 && <span className="rounded-full bg-rose-600 px-2 text-sm font-semibold text-white">{count(me.data)}</span>}
              </NavLink>
            ))}
          </nav>
        )}
        <main className="min-w-0 flex-1">
          <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-900" />}>
            {joining || role ? <Outlet /> : me.isLoading ? <div className="h-64 animate-pulse rounded-2xl bg-slate-900" /> : me.isError ? <p data-testid="admin-offline" className="text-slate-200">Could not load. Check your internet and refresh the page.</p> : <Refused />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

/** The team's own website inside the app: own address, own login, own menu. */
export default function AdminShell() {
  const support = useLocation().pathname.startsWith("/support");
  return (
    <>
      <Show when="signed-out"><Login title={support ? "Support login" : "Admin login"} /></Show>
      <Show when="signed-in"><Portal /></Show>
    </>
  );
}

/** Heading and access check shared by every page of the portal. */
export function AdminPage({ title, roles, back = { to: "/admin", label: "Admin" }, testId, children }: { title: string; roles: AdminRole[]; back?: { to: string; label: string }; testId: string; children: ReactNode }) {
  const role = useAdminMe().data?.role;
  return (
    <div className="space-y-4" data-testid={testId}>
      <Link to={back.to} className={cn("inline-flex min-h-10 items-center gap-1 text-sm text-slate-300 hover:text-white", back.to === "/admin" && "lg:hidden")}><ArrowLeft className="size-4" /> {back.label}</Link>
      <h1 className="font-heading text-2xl font-extrabold text-white">{title}</h1>
      {may(role, roles) ? children : <p data-testid="admin-not-yours" className="rounded-2xl border border-slate-800 bg-[#111827] p-4 text-sm text-slate-200">This page is not part of your work. Ask your admin.</p>}
    </div>
  );
}
