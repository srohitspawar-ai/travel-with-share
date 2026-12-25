import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, MessageSquare, Phone, Search, Undo2 } from "lucide-react";
import { AdminPage } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CARD, HELPERS, LOOKERS, ROLES, may, useAdminMe, type Customer, type CustomerRow, type PhoneNumber } from "@/lib/admin";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Not known");
const Status = ({ stopped }: { stopped: boolean }) => <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", stopped ? "bg-rose-600 text-white" : "bg-emerald-700 text-white")}>{stopped ? "Stopped" : "Active"}</span>;
const PAGE = 30;

function List() {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "reported" | "stopped">("all");
  const [page, setPage] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim());
      setPage(0);
    }, 400);
    return () => clearTimeout(t);
  }, [text]);
  const list = useQuery({ queryKey: ["admin", "customers", q, show, page], queryFn: () => apiGet<{ total: number; items: CustomerRow[] }>(`/admin/customers?q=${encodeURIComponent(q)}&show=${show}&page=${page}`), placeholderData: keepPreviousData });
  const total = list.data?.total ?? 0;
  return (
    <>
      <div className="relative">
        <Search className="absolute top-3.5 left-4 size-5 text-slate-400" />
        <Input data-testid="customer-search" aria-label="Search by name, phone or email" placeholder="Name, phone or email" value={text} onChange={(e) => setText(e.target.value)} maxLength={80} className="h-12 border-slate-600 bg-slate-900 pl-12 text-base" />
      </div>
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-900 p-1 md:max-w-md">
        {([["all", "All"], ["reported", "Reported"], ["stopped", "Stopped"]] as const).map(([v, label]) => (
          <button key={v} type="button" data-testid={`customers-${v}`} aria-pressed={show === v} onClick={() => { setShow(v); setPage(0); }} className={cn("min-h-11 rounded-lg font-semibold", show === v ? "bg-sky-600 text-white" : "text-slate-300")}>{label}</button>
        ))}
      </div>
      {list.isError && <p className="text-sm text-rose-300">{errorMessage(list.error, "Could not load customers")}</p>}
      {list.data && <p data-testid="customers-total" className="text-sm text-slate-300">{total} {total === 1 ? "person" : "people"}</p>}
      {total > 0 && (
        <div className={cn(CARD, "divide-y divide-slate-800")}>
          <div className="hidden grid-cols-[1fr_1.4fr_8rem_6rem_6.5rem] gap-4 px-4 py-3 text-sm text-slate-400 md:grid"><span>Name</span><span>Email</span><span>Joined</span><span>Reports</span><span>Account</span></div>
          {list.data!.items.map((c) => (
            <Link key={c.user_id} to={`/admin/customers/${encodeURIComponent(c.user_id)}`} data-testid="customer-row" className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-900 md:grid-cols-[1fr_1.4fr_8rem_6rem_6.5rem]">
              <b className="min-w-0 break-words text-white">{c.name}</b>
              <span className="order-3 col-span-2 min-w-0 text-sm break-all text-slate-300 md:order-none md:col-span-1">{c.email ?? "No email"}</span>
              <span className="hidden text-sm text-slate-300 md:block">{day(c.joined_at)}</span>
              <span className={cn("order-4 text-sm md:order-none", c.reports ? "font-semibold text-amber-300" : "hidden text-slate-400 md:block")}>{c.reports}<span className="md:hidden"> {c.reports === 1 ? "report" : "reports"}</span></span>
              <span className="order-2 md:order-none"><Status stopped={c.stopped} /></span>
            </Link>
          ))}
        </div>
      )}
      {total > PAGE && (
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" data-testid="customers-back" disabled={page === 0} onClick={() => setPage(page - 1)} className="h-11 border-slate-600">Back</Button>
          <span className="text-sm text-slate-300">Page {page + 1} of {Math.ceil(total / PAGE)}</span>
          <Button variant="outline" data-testid="customers-next" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)} className="h-11 border-slate-600">Next</Button>
        </div>
      )}
    </>
  );
}

const Line = ({ k, v }: { k: string; v: string }) => <p className="flex justify-between gap-4 text-sm"><span className="shrink-0 text-slate-400">{k}</span><span className="min-w-0 text-right font-semibold break-words text-white">{v}</span></p>;
const PROBLEM = { about: "Report about them", sent: "Report they sent", help: "Asked for help" };
const DOCS = { pending: "Waiting for check", approved: "Checked", rejected: "Refused" };

function Detail({ id }: { id: string }) {
  const qc = useQueryClient();
  const base = `/admin/customers/${encodeURIComponent(id)}`;
  const q = useQuery({ queryKey: ["admin", "customer", id], queryFn: () => apiGet<Customer>(base) });
  const [action, setAction] = useState<"message" | "stop" | null>(null);
  const [note, setNote] = useState("");
  const fail = (e: unknown) => void toast.error(errorMessage(e));
  const act = useMutation({
    mutationFn: (a: "message" | "stop" | "open") => apiPost(`${base}/${a}`, a === "open" ? undefined : { note: note.trim() }),
    onSuccess: (_d, a) => {
      toast.success({ message: "Message sent", stop: "Account is stopped", open: "Account is open again" }[a]);
      setAction(null);
      setNote("");
      void qc.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: fail,
  });
  const phones = useMutation({ mutationFn: () => apiPost<PhoneNumber[]>(`${base}/phones`), onError: fail });
  const acts = may(useAdminMe().data?.role, HELPERS);
  const c = q.data;
  if (q.isError) return <p className="text-sm text-rose-300">{errorMessage(q.error, "Could not load this customer")}</p>;
  if (!c) return <div className="h-40 animate-pulse rounded-2xl bg-slate-900" />;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <section className={cn(CARD, "space-y-3 p-4")}>
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><b data-testid="customer-name" className="block text-lg break-words text-white">{c.name}</b><span className="text-sm break-all text-slate-300">{c.email ?? "No email"}</span></div><Status stopped={c.stopped} /></div>
          {c.stop_reason && <p className="text-sm text-rose-200">Reason: {c.stop_reason}</p>}
          {c.role && <Line k="Team" v={ROLES[c.role].title} />}
          <Line k="Joined" v={day(c.joined_at)} />
          <Line k="Rides published" v={String(c.rides)} />
          <Line k="Parcels sent" v={String(c.parcels_sent)} />
          <Line k="Parcels carried" v={String(c.parcels_carried)} />
          <Line k="Rating" v={c.rating ? `${c.rating} from ${c.rating_count} ${c.rating_count === 1 ? "person" : "people"}` : "None yet"} />
          <Line k="Reports about them" v={String(c.reports)} />
          {c.documents && <Line k="Truck documents" v={DOCS[c.documents]} />}
          {c.has_phone && !phones.data && <Button data-testid="customer-phones" variant="outline" disabled={phones.isPending} onClick={() => phones.mutate()} className="h-12 w-full border-slate-600 text-base"><Phone className="size-5" /> Show phone number</Button>}
          {phones.data?.map((p) => <a key={p.name} href={`tel:${p.phone}`} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-600 px-4 text-white"><Phone className="size-5 text-sky-400" /><span className="flex-1">{p.name}</span><b>{p.phone}</b></a>)}
        </section>
        {action ? (
          <section data-testid="customer-action" className={cn(CARD, "space-y-3 p-4")}>
            <h2 className="font-heading text-lg font-bold text-white">{action === "stop" ? "Stop this account" : "Send a message"}</h2>
            {action === "stop" && <p className="text-sm text-amber-200">They cannot publish, join, send or chat. Their open rides and parcels are cancelled. A parcel already in their truck can still be delivered.</p>}
            <Textarea data-testid="customer-note" aria-label="What the person will read" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={action === "stop" ? "Write the reason. The person will read it." : "Write your message"} className="min-h-24 border-slate-600 bg-slate-900 text-base" />
            <Button data-testid="customer-save" disabled={act.isPending || note.trim().length < 3} onClick={() => act.mutate(action)} className={cn("h-12 w-full text-base text-white", action === "stop" ? "bg-rose-600 hover:bg-rose-500" : "bg-sky-600 hover:bg-sky-500")}>{action === "stop" ? "Yes, stop this account" : "Send"}</Button>
            <Button variant="outline" onClick={() => setAction(null)} className="h-12 w-full border-slate-600 text-base">Go back</Button>
          </section>
        ) : acts && (
          <div className="space-y-2">
            <Button data-testid="customer-message" onClick={() => setAction("message")} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500"><MessageSquare className="size-5" /> Send a message</Button>
            {c.stopped ? <Button data-testid="customer-open" variant="outline" disabled={act.isPending} onClick={() => act.mutate("open")} className="h-12 w-full border-slate-600 text-base"><Undo2 className="size-5" /> Open this account again</Button>
              : !c.role && <Button data-testid="customer-stop" variant="outline" onClick={() => setAction("stop")} className="h-12 w-full border-rose-500 text-base text-rose-200"><Ban className="size-5" /> Stop this account</Button>}
          </div>
        )}
      </div>
      <div className="space-y-4">
        {acts && <section className={cn(CARD, "space-y-3 p-4")}>
          <h2 className="font-heading text-lg font-bold text-white">Problems</h2>
          {!c.problems.length && <p className="text-sm text-slate-300">No problems.</p>}
          {c.problems.map((p) => (
            <Link key={p.id} to={p.kind === "help" ? `/admin/help${p.closed ? "?closed=1" : ""}` : `/admin/reports/${p.id}`} data-testid="customer-problem" className="block rounded-xl border border-slate-700 p-3 hover:border-slate-500">
              <span className={cn("block text-sm font-semibold", p.closed ? "text-slate-400" : "text-amber-300")}>{PROBLEM[p.kind]}, {p.closed ? "closed" : "open"}</span>
              <span className="line-clamp-3 break-words text-white">{p.text}</span>
              <span className="text-sm text-slate-400">{formatDeparture(p.created_at)}</span>
            </Link>
          ))}
        </section>}
        <section className={cn(CARD, "space-y-3 p-4")}>
          <h2 className="font-heading text-lg font-bold text-white">Going on now</h2>
          {!c.going.length && <p className="text-sm text-slate-300">Nothing now.</p>}
          {c.going.map((g, i) => <p key={i} className="text-sm break-words text-white"><b>{g.kind === "ride" ? "Ride" : "Parcel"}:</b> {g.text}<span className="block text-slate-400">{formatDeparture(g.departure_at)}</span></p>)}
        </section>
        <p className="text-sm text-slate-400">Private chats are not shown here.</p>
      </div>
    </div>
  );
}

export default function Customers() {
  const { id } = useParams();
  return <AdminPage title={id ? "Customer" : "Customers"} roles={LOOKERS} back={id ? { to: "/admin/customers", label: "Customers" } : undefined} testId="customers-page">{id ? <Detail key={id} id={id} /> : <List />}</AdminPage>;
}
