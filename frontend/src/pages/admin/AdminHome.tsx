import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { SECTIONS } from "@/components/AdminShell";
import { may, useAdminMe } from "@/lib/admin";
import { cn } from "@/lib/utils";

export default function AdminHome() {
  const me = useAdminMe().data;
  if (!me) return null;
  const mine = SECTIONS.filter((s) => may(me.role, s.roles));
  const work = mine.filter((s) => s.count);
  const other = mine.filter((s) => !s.count);
  return (
    <div className="space-y-4" data-testid="admin-page">
      <h1 className="font-heading text-2xl font-extrabold text-white">Needs your answer</h1>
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
