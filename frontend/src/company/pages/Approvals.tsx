import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Plane, Plus, Settings2 } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { useSave } from "@/company/api";
import { Badge, Card, CardHead, Confirm, Empty, Failed, FIELD, Field, Loading, Modal, Tabs } from "@/company/ui";
import Ask from "@/company/work/Ask";
import { RequestLine, StatusBadge, useNow } from "@/company/work/parts";
import { dueText, showDay, todayIndia, useAway, useColleagues, useRequest, useRequests, type RequestDetail, type RequestRow } from "@/company/work";
import { Button } from "@/components/ui/button";
import { useAdminMe } from "@/company/admin";
import { apiDelete, apiPost, apiPut } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

type Action = "approve" | "reject" | "changes";
const ASK: Record<Exclude<Action, "approve">, { title: string; label: string; yes: string }> = {
  reject: { title: "Reject this request?", label: "Reason, they will read it", yes: "Yes, reject" },
  changes: { title: "Ask for changes", label: "What should they change?", yes: "Send back" },
};

/** Approve in one tap. Saying no, or asking for changes, needs a reason. */
function Answer({ r }: { r: RequestRow }) {
  const [ask, setAsk] = useState<Exclude<Action, "approve"> | null>(null);
  const [note, setNote] = useState("");
  const send = useSave((action: Action) => apiPost(`/company/requests/${r.id}/decide`, { action, note: action === "approve" ? "" : note.trim(), round: r.round }), "Answer saved", () => { setAsk(null); setNote(""); });
  return (
    <>
      <div className="grid grid-cols-2 gap-3"><Button data-testid="approve" disabled={send.isPending} onClick={() => send.mutate("approve")} className="h-11">Approve</Button><Button data-testid="reject" variant="outline" disabled={send.isPending} onClick={() => setAsk("reject")} className="h-11 text-(--bad)">Reject</Button></div>
      <button type="button" data-testid="changes" onClick={() => setAsk("changes")} className="min-h-10 w-full text-sm font-semibold text-primary hover:underline">Ask for changes</button>
      <Confirm open={!!ask} title={ask ? ASK[ask].title : ""} yes={ask ? ASK[ask].yes : ""} danger={ask === "reject"} busy={send.isPending || note.trim().length < 3} onYes={() => ask && send.mutate(ask)} onClose={() => setAsk(null)}>
        <Field label={ask ? ASK[ask].label : ""}><textarea data-testid="answer-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={cn(FIELD, "h-auto py-2.5")} /></Field>
      </Confirm>
    </>
  );
}

function AwayCard() {
  const q = useAway(), people = useColleagues().data ?? [];
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ to: "", first: todayIndia(), last: todayIndia() });
  const save = useSave(() => apiPut("/company/away", f), "Saved", () => setOpen(false));
  const stop = useSave(() => apiDelete("/company/away"), "You answer again yourself");
  const a = q.data;
  return (
    <Card className="flex flex-wrap items-center gap-3 px-5 py-3"><Plane className="size-5 shrink-0 text-muted-foreground" />
      {a ? <><p data-testid="away-now" className="min-w-0 flex-1"><b>{a.to.name}</b> answers for you, {showDay(a.first)} to {showDay(a.last)}</p><Button variant="outline" data-testid="away-stop" onClick={() => stop.mutate()} className="h-10 px-4">Stop</Button></>
        : <><p className="min-w-0 flex-1 text-muted-foreground">Going away? Choose who answers for you.</p><Button variant="outline" data-testid="away-open" onClick={() => setOpen(true)} className="h-10 px-4">Choose</Button></>}
      <Modal open={open} onClose={() => setOpen(false)} title="Who answers while you are away?" text="They can answer only what waits for you, and never their own requests." footer={<><Button variant="outline" onClick={() => setOpen(false)} className="h-10 px-4">Go back</Button><Button type="submit" form="away" data-testid="away-save" disabled={!f.to || save.isPending} className="h-10 px-5">Save</Button></>}>
        <form id="away" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
          <Field label="Person"><select data-testid="away-to" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={FIELD}><option value="">Choose a person</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}</select></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="From"><input type="date" required value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} className={FIELD} /></Field><Field label="To"><input type="date" required min={f.first} value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} className={FIELD} /></Field></div>
        </form>
      </Modal>
    </Card>
  );
}

const EMPTY = { waiting: ["Nothing is waiting for you", "New requests show here."], mine: ["You have not sent anything", "Ask for leave, or use New request."], done: ["You have not answered anything yet", ""], all: ["No requests yet", ""] };

export function Approvals() {
  const wanted = useParams().tab ?? "waiting";
  const tab = (wanted in EMPTY ? wanted : "waiting") as keyof typeof EMPTY;
  const me = useAdminMe().data;
  const may = me?.permissions ?? [];
  const [asking, setAsking] = useState(false);
  const q = useRequests(tab);
  const now = useNow();
  const tabs = [{ to: "/admin/approvals", label: `Waiting for me${me?.approvals ? ` (${me.approvals})` : ""}`, end: true }, { to: "/admin/approvals/list/mine", label: "Sent by me" }, { to: "/admin/approvals/list/done", label: "Answered" }, ...(may.includes("approvals:view") ? [{ to: "/admin/approvals/list/all", label: "Everyone" }] : [])];
  return (
    <AdminPage title="Approvals" testId="approvals-page" actions={<>{may.includes("approvals:manage") && <Link to="/admin/approvals/steps" data-testid="steps-open" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold hover:bg-muted"><Settings2 className="size-4" /> Approval steps</Link>}<Button data-testid="other-ask" onClick={() => setAsking(true)} className="h-10 px-4"><Plus className="size-4" /> New request</Button></>}>
      <Tabs label="Approvals" items={tabs} />
      {tab === "waiting" && <AwayCard />}
      {q.isError ? <Failed text={errorMessage(q.error, "Could not load requests.")} again={() => void q.refetch()} /> : !q.data ? <Loading />
        : !q.data.length ? <Card><Empty title={EMPTY[tab][0]} text={EMPTY[tab][1]} /></Card>
        : tab === "waiting" ? (
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">{q.data.map((r) => { const due = r.due_at ? dueText(r.due_at, now) : null; return (
            <Card key={r.id} data-testid="waiting-card" className="space-y-3 p-5"><div className="flex items-start justify-between gap-3"><Link to={`/admin/approvals/${r.id}`} className="font-bold break-words hover:underline">{r.title}</Link>{due && <Badge tone={due.late ? "warn" : "plain"}>{due.text}</Badge>}</div><p className="text-sm text-muted-foreground">{r.person.name}</p>{r.text && <p className="line-clamp-3 break-words">{r.text}</p>}<Answer r={r} /></Card>); })}</div>)
        : <Card><div className="divide-y divide-border">{q.data.map((r) => <RequestLine key={r.id} r={r} now={now} showPerson={tab !== "mine"} />)}</div></Card>}
      <Ask kind="other" open={asking} onClose={() => setAsking(false)} />
    </AdminPage>
  );
}

function Details({ r }: { r: RequestDetail }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState<"cancel" | "give" | "again" | null>(null);
  const [to, setTo] = useState("");
  const people = useColleagues(open === "give").data ?? [];
  const now = useNow();
  const path = `/company/requests/${r.id}`;
  const close = () => setOpen(null);
  const comment = useSave(() => apiPost(`${path}/comment`, { text: text.trim() }), "Message sent", () => setText(""));
  const cancel = useSave(() => apiPost(`${path}/cancel`), "Request cancelled", close);
  const give = useSave(() => apiPost(`${path}/give`, { user_id: to }), "Given to them", close);
  const due = r.due_at ? dueText(r.due_at, now) : null;
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-4">
        <Card className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><h2 data-testid="request-title" className="font-heading text-lg font-bold break-words">{r.title}</h2><StatusBadge status={r.status} /></div>
          <p className="text-muted-foreground">{r.person.name}, sent {formatDeparture(r.created_at)}</p>
          {r.text && <p className="break-words whitespace-pre-wrap">{r.text}</p>}
          {r.status === "open" && <div className="rounded-lg bg-muted p-4"><p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold">Step {r.step} of {r.steps_total}{due && <Badge tone={due.late ? "warn" : "plain"}>{due.text}</Badge>}</p><ul className="space-y-1">{r.slots.map((s, i) => <li key={i}><b>{s.done_by ? `${s.done_by} said yes` : `Waiting for ${s.names.join(" or ")}`}</b> <span className="text-sm text-muted-foreground">{s.label}</span></li>)}</ul></div>}
          {r.can_decide && <><Answer r={r} /><button type="button" data-testid="give-open" onClick={() => setOpen("give")} className="min-h-10 w-full text-sm font-semibold text-muted-foreground hover:underline">Give it to someone else</button></>}
          {r.mine && r.status === "changes" && <Button data-testid="again-open" onClick={() => setOpen("again")} className="h-11 w-full">Change and send again</Button>}
          {r.can_cancel && <Button variant="outline" data-testid="cancel-open" onClick={() => setOpen("cancel")} className="h-11 w-full text-(--bad)">Cancel this request</Button>}
        </Card>
        <Card className="p-5"><form onSubmit={(e) => { e.preventDefault(); comment.mutate(); }} className="flex flex-wrap gap-3"><input aria-label="Write a message" placeholder="Write a message about this request" data-testid="comment" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} className={cn(FIELD, "min-w-48 flex-1")} /><Button type="submit" data-testid="comment-send" disabled={text.trim().length < 3 || comment.isPending} className="h-11 px-5">Send</Button></form></Card>
      </div>
      <Card><CardHead title="History" /><ol className="divide-y divide-border border-t border-border">{[...r.history].reverse().map((e, i) => <li key={i} data-testid="event" className="px-5 py-3"><p className="break-words"><b>{e.who}</b> {e.action.charAt(0).toLowerCase() + e.action.slice(1)}</p>{e.note && <p className="break-words">{e.note}</p>}<p className="text-sm text-muted-foreground">{formatDeparture(e.at)}</p></li>)}</ol></Card>
      <Confirm open={open === "cancel"} title="Cancel this request?" yes="Yes, cancel" danger busy={cancel.isPending} onYes={() => cancel.mutate()} onClose={close} />
      <Confirm open={open === "give"} title="Who should answer instead of you?" yes="Give it to them" busy={!to || give.isPending} onYes={() => give.mutate()} onClose={close}><select aria-label="Person" data-testid="give-to" value={to} onChange={(e) => setTo(e.target.value)} className={FIELD}><option value="">Choose a person</option>{people.filter((p) => p.user_id !== r.person.user_id).map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}</select></Confirm>
      <Ask kind={r.kind} again={r} open={open === "again"} onClose={close} />
    </div>
  );
}

export function RequestPage() {
  const q = useRequest(useParams().id!);
  return <AdminPage title="Request" testId="request-page" crumbs={[{ to: "/admin/approvals", label: "Approvals" }]}>{q.isError ? <Failed text={errorMessage(q.error, "Could not load this request.")} again={() => void q.refetch()} /> : q.data ? <Details r={q.data} /> : <Loading />}</AdminPage>;
}
