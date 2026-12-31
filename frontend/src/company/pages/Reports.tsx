import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, CheckCircle2, ChevronRight, MessageSquareWarning, Phone } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DECISIONS, REPORT_KIND, useAdminMe, type ReportDetail, type ReportRow } from "@/company/admin";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

const CARD = "rounded-xl border border-border bg-card p-4";

function List() {
  const [closed, setClosed] = useState(false);
  const q = useQuery({ queryKey: ["admin", "reports", closed], queryFn: () => apiGet<ReportRow[]>(`/admin/reports?closed=${closed}`), refetchInterval: 60_000 });
  return (
    <>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {([[false, "New"], [true, "Closed"]] as const).map(([v, label]) => (
          <button key={label} type="button" data-testid={`reports-${label.toLowerCase()}`} aria-pressed={closed === v} onClick={() => setClosed(v)} className={cn("min-h-11 rounded-lg font-semibold", closed === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{label}</button>
        ))}
      </div>
      {q.isError && <p className="text-sm text-(--bad)">{errorMessage(q.error, "Could not load reports")}</p>}
      {q.data?.length === 0 && <p data-testid="reports-empty" className={cn(CARD, "text-sm text-muted-foreground")}>{closed ? "Nothing closed yet." : "No new reports. Good."}</p>}
      {q.data?.map((r) => (
        <Link key={r.id} to={`/admin/reports/${r.id}`} data-testid="report-row" className={cn(CARD, "flex items-center gap-3 hover:border-primary", !closed && "border-rose-500/60")}>
          <span className="min-w-0 flex-1">
            <b className="block text-foreground">{r.reported_name}</b>
            <span className="line-clamp-2 text-sm text-muted-foreground">{r.reason}</span>
            <span className="block text-sm text-muted-foreground">{formatDeparture(r.created_at)}{r.decision && `, ${DECISIONS[r.decision].toLowerCase()}`}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
        </Link>
      ))}
    </>
  );
}

const Line = ({ k, v }: { k: string; v: string }) => (
  <p className="flex justify-between gap-4 text-sm"><span className="shrink-0 text-muted-foreground">{k}</span><span className="min-w-0 text-right font-semibold break-words text-foreground">{v}</span></p>
);

const ASK = {
  close: { label: "No problem, close", confirm: "Close this report", help: "Note for your team. You can leave it empty." },
  warn: { label: "Send a warning", confirm: "Send the warning", help: "Write the warning. The person will read it." },
  stop: { label: "Stop this account", confirm: "Yes, stop this account", help: "Write the reason. The person will read it." },
};
type Action = keyof typeof ASK;

function Detail({ id }: { id: string }) {
  const acts = !!useAdminMe().data?.permissions.includes("support:manage");
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "report", id], queryFn: () => apiGet<ReportDetail>(`/admin/reports/${id}`) });
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin"] });
  const fail = (e: unknown) => {
    toast.error(errorMessage(e));
    refresh();
  };
  const decide = useMutation({
    mutationFn: (a: Action) => apiPost(`/admin/reports/${id}`, { action: a, note: note.trim() }),
    onSuccess: () => {
      setAction(null);
      toast.success("Saved");
      refresh();
    },
    onError: fail,
  });
  const phones = useMutation({ mutationFn: () => apiPost<{ name: string; phone: string }[]>(`/admin/reports/${id}/phones`), onError: fail });
  const r = q.data;
  if (q.isError) return <p className="text-sm text-(--bad)">{errorMessage(q.error, "Could not load this report")}</p>;
  if (!r) return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  return (
    <>
      <section className="space-y-1 rounded-xl border border-rose-500 bg-rose-500/10 p-4">
        <p className="text-sm font-semibold text-(--bad)">{REPORT_KIND[r.kind]}, {formatDeparture(r.created_at)}</p>
        <p data-testid="report-reason" className="text-lg break-words whitespace-pre-wrap text-foreground">{r.reason}</p>
      </section>
      <section className={cn(CARD, "space-y-3")}>
        <Line k="Reported person" v={r.reported_name} />
        <Line k="Reported by" v={r.reporter_name} />
        {r.trip && <Line k={r.kind === "parcel" ? "Parcel" : "Ride"} v={r.trip} />}
        {r.departure_at && <Line k="Left" v={formatDeparture(r.departure_at)} />}
        <Line k="Other reports" v={String(r.other_reports)} />
        <Line k="Rating" v={r.rating ? `${r.rating} from ${r.rating_count} ${r.rating_count === 1 ? "person" : "people"}` : "None yet"} />
        <Line k="Account" v={r.stopped ? "Stopped" : r.on_team ? "On your admin team" : "Active"} />
        <Link to={`/admin/customers/${encodeURIComponent(r.reported_id)}`} data-testid="report-customer" className="block text-sm font-semibold text-primary underline">See everything about {r.reported_name}</Link>
      </section>
      {acts && r.has_phones && !phones.data && <Button data-testid="report-phones" variant="outline" disabled={phones.isPending} onClick={() => phones.mutate()} className="h-12 w-full border-border text-base"><Phone className="size-5" /> Show phone numbers</Button>}
      {phones.data?.map((p) => <a key={p.name} href={`tel:${p.phone}`} className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-4 text-foreground"><Phone className="size-5 text-primary" /><span className="flex-1">{p.name}</span><b>{p.phone}</b></a>)}

      {r.decision ? (
        <section data-testid="report-decided" className={cn(CARD, "space-y-3")}>
          <Line k="Decision" v={DECISIONS[r.decision]} />
          {r.note && <Line k="Reason" v={r.note} />}
          {r.decided_by && <Line k="By" v={r.decided_by} />}
        </section>
      ) : action ? (
        <section data-testid="report-confirm" className={cn(CARD, "space-y-3")}>
          <h2 className="font-heading text-lg font-bold text-foreground">{ASK[action].label}</h2>
          {action === "stop" && <p className="text-sm text-(--warn)">They cannot publish, join, send or chat. Their open rides and parcels are cancelled. A parcel already in their truck can still be delivered.</p>}
          <Textarea data-testid="report-note" aria-label={ASK[action].help} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={ASK[action].help} className="min-h-24 border-border bg-muted text-base" />
          <Button data-testid="report-save" disabled={decide.isPending || (action !== "close" && note.trim().length < 3)} onClick={() => decide.mutate(action)} className={cn("h-12 w-full text-base text-foreground", action === "stop" ? "bg-rose-600 hover:bg-rose-500" : " text-white")}>{ASK[action].confirm}</Button>
          <Button variant="outline" onClick={() => setAction(null)} className="h-12 w-full border-border text-base">Go back</Button>
        </section>
      ) : acts && (
        <section className="space-y-2">
          <h2 className="font-heading text-lg font-bold text-foreground">What do you decide?</h2>
          <Button data-testid="report-close" onClick={() => setAction("close")} className="h-12 w-full bg-emerald-600 text-base text-white hover:bg-emerald-500"><CheckCircle2 className="size-5" /> {ASK.close.label}</Button>
          <Button data-testid="report-warn" onClick={() => setAction("warn")} className="h-12 w-full bg-amber-500 text-base text-slate-950 hover:bg-amber-400"><MessageSquareWarning className="size-5" /> {ASK.warn.label}</Button>
          <Button data-testid="report-stop" disabled={r.on_team || r.stopped} onClick={() => setAction("stop")} className="h-12 w-full bg-rose-600 text-base text-white hover:bg-rose-500"><Ban className="size-5" /> {r.stopped ? "Account is stopped already" : ASK.stop.label}</Button>
        </section>
      )}
      <p className="text-sm text-muted-foreground">Private chats are not shown here.</p>
    </>
  );
}

export default function Reports() {
  const { id } = useParams();
  return <AdminPage title={id ? "Report" : "Reports"} needs="support:view" crumbs={id ? [{ to: "/admin/reports", label: "Reports" }] : undefined} testId="reports-page">{id ? <Detail key={id} id={id} /> : <List />}</AdminPage>;
}
