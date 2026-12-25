import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Car, ChevronRight, FileCheck2, Flag, LifeBuoy, Package, Truck, Users, type LucideIcon } from "lucide-react";
import { SECTIONS } from "@/components/AdminShell";
import { CARD, may, useAdminMe, type AdminMe, type Company } from "@/lib/admin";
import { apiGet } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

function Tile({ to, id, icon: Icon, title, n, text }: { to: string; id: string; icon: LucideIcon; title: string; n: number; text: string }) {
  return (
    <Link to={to} data-testid={`tile-${id}`} className={cn(CARD, "space-y-1 p-4 transition-colors hover:border-slate-600")}>
      <Icon className="size-6 text-sky-400" />
      <span className="block text-sm text-slate-300">{title}</span>
      <b className="block font-heading text-3xl text-white">{n}</b>
      <span className="block text-sm text-slate-400">{text}</span>
    </Link>
  );
}

/** The whole company on one page. */
function CompanyToday() {
  const q = useQuery({ queryKey: ["admin", "company"], queryFn: () => apiGet<Company>("/admin/company"), refetchInterval: 60_000 });
  const c = q.data;
  const late: [string, string, LucideIcon, string, number][] = c ? [
    ["/admin/reports", "reports", Flag, "Reports waiting more than 1 day", c.late_reports],
    ["/admin/help", "help", LifeBuoy, "Customers waiting for help", c.help_waiting],
    ["/admin/documents", "documents", FileCheck2, "Truck documents to check", c.trucks_waiting],
  ] : [];
  return (
    <div className="space-y-5" data-testid="admin-page">
      <div><h1 className="font-heading text-2xl font-extrabold text-white">Company today</h1><p className="text-slate-300">Only the CEO sees this page.</p></div>
      {q.isError && <p className="text-sm text-rose-300">{errorMessage(q.error, "Could not load the numbers")}</p>}
      {q.isLoading && <div className="h-40 animate-pulse rounded-2xl bg-slate-900" />}
      {c && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile to="/admin/customers" id="customers" icon={Users} title="Customers" n={c.customers} text={`${c.new_customers} new this week`} />
            <Tile to="/admin/trips" id="rides" icon={Car} title="Rides today" n={c.rides_today} text={`${c.rides_on_road} on the road now`} />
            <Tile to="/admin/trips" id="parcels" icon={Package} title="Parcels today" n={c.parcels_today} text={`${c.parcels_on_road} on the way`} />
            <Tile to="/admin/documents" id="trucks" icon={Truck} title="Truck owners" n={c.trucks} text={`${c.trucks_waiting} waiting for check`} />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <section className={cn(CARD, "p-4")}>
              <h2 className="mb-2 font-heading text-lg font-bold text-white">Needs attention</h2>
              {late.map(([to, id, Icon, text, n]) => (
                <Link key={id} to={to} data-testid={`late-${id}`} className="flex min-h-12 items-center gap-3 border-t border-slate-800 text-white hover:text-sky-200">
                  <Icon className={cn("size-5 shrink-0", n ? "text-amber-300" : "text-slate-400")} /><span className="flex-1">{text}</span><b className={n ? "text-amber-300" : "text-slate-400"}>{n}</b><ChevronRight className="size-4 text-slate-400" />
                </Link>
              ))}
            </section>
            <section className={cn(CARD, "p-4")}>
              <h2 className="mb-2 font-heading text-lg font-bold text-white">Work done in the last 7 days</h2>
              {([["Help messages answered", c.help_done], ["Reports closed", c.reports_done], ["Truck documents checked", c.documents_done]] as const).map(([t, n]) => <p key={t} className="flex min-h-12 items-center justify-between gap-3 border-t border-slate-800 text-white"><span>{t}</span><b>{n}</b></p>)}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default function AdminHome() {
  const me = useAdminMe().data;
  if (!me) return null;
  return me.role === "owner" ? <><CompanyToday /><div className="mt-5 lg:hidden"><Work me={me} /></div></> : <div data-testid="admin-page"><Work me={me} /></div>;
}

function Work({ me }: { me: AdminMe }) {
  const mine = SECTIONS.filter((s) => may(me.role, s.roles));
  const work = mine.filter((s) => s.count);
  const other = mine.filter((s) => !s.count);
  return (
    <div className="space-y-4">
      <h2 className="font-heading text-2xl font-extrabold text-white">{work.length ? "Needs your answer" : "Your work"}</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {work.map(({ to, id, title, text, icon: Icon, count, color }) => (
          <Link key={id} to={to} data-testid={`admin-${id}`} className="flex min-h-20 items-center gap-4 rounded-2xl border border-slate-700 bg-[#111827] p-4 transition-colors hover:border-slate-500 md:flex-col md:items-start">
            <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", color)}><Icon className="size-6" /></span>
            <span className="min-w-0 flex-1"><b className="block text-lg text-white">{title}</b><span className="block text-sm text-slate-300">{text}</span></span>
            <b data-testid={`count-${id}`} className="font-heading text-3xl text-white">{count!(me)}</b>
          </Link>
        ))}
      </div>
      {other.length > 0 && (
        <nav aria-label="Other work" className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-[#111827]">
          {other.map(({ to, id, icon: Icon, title, text }) => (
            <Link key={id} to={to} data-testid={`admin-${id}`} className="flex min-h-16 items-center gap-4 px-4 py-3">
              <Icon className="size-6 shrink-0 text-sky-400" />
              <span className="min-w-0 flex-1"><b className="block text-white">{title}</b><span className="block text-sm text-slate-300">{id === "customers" ? `${me.customers} ${me.customers === 1 ? "person" : "people"}` : text}</span></span>
              <ChevronRight className="size-5 shrink-0 text-slate-400" />
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
