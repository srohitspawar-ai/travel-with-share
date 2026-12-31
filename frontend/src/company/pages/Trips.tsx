import { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AdminPage } from "@/company/Shell";
import { Button } from "@/components/ui/button";
import { CARD, type TripRow } from "@/company/admin";
import { apiGet } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS: Record<string, string> = { active: "Open", full: "Full", completed: "Finished", cancelled: "Cancelled", requested: "Asked", accepted: "Accepted", picked: "On the way", delivered: "Delivered", declined: "Refused" };
const PAGE = 30;

function Pick<T extends string | boolean>({ value, options, onPick, id }: { value: T; options: [T, string][]; onPick: (v: T) => void; id: string }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 md:w-72">
      {options.map(([v, label]) => <button key={label} type="button" data-testid={`${id}-${label.toLowerCase().replace(/ /g, "-")}`} aria-pressed={value === v} onClick={() => onPick(v)} className={cn("min-h-11 rounded-lg font-semibold", value === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{label}</button>)}
    </div>
  );
}

function List() {
  const [kind, setKind] = useState<"rides" | "parcels">("rides");
  const [past, setPast] = useState(false);
  const [page, setPage] = useState(0);
  const q = useQuery({ queryKey: ["admin", "trips", kind, past, page], queryFn: () => apiGet<{ total: number; items: TripRow[] }>(`/admin/${kind}?past=${past}&page=${page}`), refetchInterval: 60_000, placeholderData: keepPreviousData });
  const total = q.data?.total ?? 0;
  return (
    <>
      <div className="flex flex-col gap-2 md:flex-row">
        <Pick id="trips" value={kind} options={[["rides", "Rides"], ["parcels", "Parcels"]]} onPick={(v) => { setKind(v); setPage(0); }} />
        <Pick id="trips" value={past} options={[[false, "Going on"], [true, "Past"]]} onPick={(v) => { setPast(v); setPage(0); }} />
      </div>
      {q.isError && <p className="text-sm text-(--bad)">{errorMessage(q.error, "Could not load")}</p>}
      {q.data && <p data-testid="trips-total" className="text-sm text-muted-foreground">{total === 0 ? "None now." : `${total} in all`}</p>}
      {total > 0 && (
        <div className={cn(CARD, "divide-y divide-border")}>
          {q.data!.items.map((t) => (
            <Link key={t.id} to={`/admin/customers/${encodeURIComponent(t.user_id)}`} data-testid="trip-row" className="flex items-start justify-between gap-4 px-4 py-3 hover:bg-muted">
              <span className="min-w-0">
                <b className="block break-words text-foreground">{t.from_place} to {t.to_place}</b>
                <span className="block text-sm break-words text-muted-foreground">{t.what ? `${t.what}. ${t.who} sends, ${t.other} carries` : `${t.who}, ${t.seats} seats taken`}</span>
                <span className="block text-sm text-muted-foreground">{formatDeparture(t.departure_at)}</span>
              </span>
              <span className={cn("shrink-0 rounded-full px-3 py-1 text-sm font-semibold", ["cancelled", "declined"].includes(t.status) ? "bg-muted text-muted-foreground" : "bg-accent text-accent-foreground")}>{STATUS[t.status] ?? t.status}</span>
            </Link>
          ))}
        </div>
      )}
      {total > PAGE && (
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)} className="h-11 border-border">Back</Button>
          <span className="text-sm text-muted-foreground">Page {page + 1} of {Math.ceil(total / PAGE)}</span>
          <Button variant="outline" data-testid="trips-next" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)} className="h-11 border-border">Next</Button>
        </div>
      )}
      <p className="text-sm text-muted-foreground">Only towns are shown, never a house address.</p>
    </>
  );
}

export default function Trips() {
  return <AdminPage title="Rides and parcels" needs="rides:view" testId="trips-page"><List /></AdminPage>;
}
