import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Star, Trash2 } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { useSave } from "@/company/api";
import { Card, Confirm, Empty, Failed, Loading } from "@/company/ui";
import { useAdminMe } from "@/company/admin";
import { apiDelete, apiGet } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";

interface Row { id: string; place_id: string; place: string; stars: number; user_id: string; person: string; given_at: string }

/** The newest stars people gave to hotels and dhabas. Fake ones are removed here. */
export default function HotelStars() {
  const may = useAdminMe().data?.permissions ?? [];
  const [row, setRow] = useState<Row | null>(null);
  const q = useQuery({ queryKey: ["admin", "stars"], queryFn: () => apiGet<Row[]>("/admin/stars") });
  const remove = useSave((id: string) => apiDelete(`/admin/stars/${id}`), "Stars removed", () => setRow(null));
  return (
    <AdminPage title="Hotel stars" text="The newest 100, from Help on the road" needs="support:view" testId="stars-page">
      {q.isError ? <Failed text={errorMessage(q.error, "Could not load the stars.")} again={() => void q.refetch()} /> : !q.data ? <Loading /> : (
        <Card>{q.data.length ? <ul className="divide-y divide-border">{q.data.map((r) => (
          <li key={r.id} data-testid="stars-row" className="flex items-center gap-3 px-5 py-3">
            <span className="min-w-0 flex-1"><a href={`https://www.openstreetmap.org/${r.place_id}`} target="_blank" rel="noreferrer" className="font-bold break-words hover:underline">{r.place}</a><span className="block text-sm break-words text-muted-foreground">{may.includes("customers:view") ? <Link to={`/admin/customers/${encodeURIComponent(r.user_id)}`} className="text-primary hover:underline">{r.person}</Link> : r.person}, {formatDeparture(r.given_at)}</span></span>
            <b className="flex items-center gap-1"><Star aria-hidden className="size-5 fill-amber-400 text-amber-500" />{r.stars}</b>
            {may.includes("support:manage") && <button type="button" aria-label={`Remove the stars of ${r.person} for ${r.place}`} data-testid="stars-remove" onClick={() => setRow(r)} className="flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="size-5" /></button>}
          </li>))}</ul> : <Empty title="No stars yet" text="They show here when people give stars to a hotel." />}</Card>
      )}
      <Confirm open={!!row} title="Remove these stars?" text={row ? `${row.stars} from ${row.person} for ${row.place}. This cannot be undone.` : ""} yes="Yes, remove" danger busy={remove.isPending} onYes={() => row && remove.mutate(row.id)} onClose={() => setRow(null)} />
    </AdminPage>
  );
}
