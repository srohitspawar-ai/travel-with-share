import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/RideCard";
import { useNow, type NowItem } from "@/lib/useNow";
import { cn } from "@/lib/utils";

function Row({ item: i }: { item: NowItem }) {
  return (
    <Link to={i.to} data-testid={`now-${i.id}`} className={cn("flex min-h-16 items-center gap-3 rounded-2xl border p-4 transition-colors", i.answer ? "border-amber-500 bg-amber-500/10 hover:bg-amber-500/20" : "border-slate-800 bg-[#111827] hover:border-slate-600")}>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-white">{i.title}</span>
        <span className={cn("block text-sm", i.answer ? "font-semibold text-amber-300" : "text-slate-300")}>{i.text}</span>
      </span>
      <ChevronRight className="size-6 shrink-0 text-slate-400" />
    </Link>
  );
}

/** Requests, rides, parcels and truck trips going on: one tap opens each, whatever menu it lives in. */
export default function Now() {
  const { items, loading, failed } = useNow();
  const groups: [string, NowItem[]][] = [["Waiting for your answer", items.filter((i) => i.answer)], ["Active", items.filter((i) => !i.answer)]];
  return (
    <div className="space-y-5" data-testid="now-page">
      <h1 className="font-heading text-2xl font-extrabold text-white">Going on now</h1>
      {failed && <p className="text-sm text-rose-300">Could not load everything. Check your internet.</p>}
      {loading && !items.length && <div className="h-40 animate-pulse rounded-2xl bg-slate-900" />}
      {!loading && !failed && !items.length && <EmptyState testId="now-empty" title="Nothing going on now" body="Your active rides, parcels and requests show here." cta={{ to: "/find", label: "Find a ride" }} />}
      {groups.map(([title, list]) => !!list.length && (
        <section key={title} className="space-y-2">
          <h2 className="font-heading text-base font-bold text-white">{title}</h2>
          {list.map((i) => <Row key={i.id} item={i} />)}
        </section>
      ))}
    </div>
  );
}
