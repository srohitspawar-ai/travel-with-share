import { useState } from "react";
import { CalendarPlus, Plus, Trash2 } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { useSave } from "@/company/api";
import { Avatar, Card, CardHead, Empty, Failed, FIELD, Loading, Tabs } from "@/company/ui";
import Ask from "@/company/work/Ask";
import { MonthPick, RequestLine, StatusBadge, useNow } from "@/company/work/parts";
import { days, showDay, todayIndia, useLeave, useOffice, useRequests, useTeamLeave, type Office } from "@/company/work";
import { Button } from "@/components/ui/button";
import { useAdminMe } from "@/company/admin";
import { apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

function Tabbed({ needs, actions, children }: { needs?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const may = useAdminMe().data?.permissions ?? [];
  const tabs = [{ to: "/admin/leave", label: "My leave", end: true }, ...(may.includes("leave:view") ? [{ to: "/admin/leave/team", label: "Who is away" }] : []), ...(may.includes("leave:manage") ? [{ to: "/admin/leave/days", label: "Leave days" }] : [])];
  return <AdminPage title="Leave" needs={needs} testId="leave-page" actions={actions}>{tabs.length > 1 && <Tabs label="Leave" items={tabs} />}{children}</AdminPage>;
}

export function MyLeave() {
  const [asking, setAsking] = useState(false);
  const thisYear = todayIndia().slice(0, 4), nextYear = String(Number(thisYear) + 1);
  const [year, setYear] = useState(thisYear);
  const left = useLeave(year), mine = useRequests("mine");
  const now = useNow();
  const list = mine.data?.filter((r) => r.kind === "leave") ?? [];
  return (
    <Tabbed actions={<Button data-testid="leave-ask" onClick={() => setAsking(true)} className="h-10 px-4"><CalendarPlus className="size-4" /> Ask for leave</Button>}>
      {left.isError || mine.isError ? <Failed again={() => { void left.refetch(); void mine.refetch(); }} /> : !left.data || !mine.data ? <Loading /> : (
        <>
          <div role="group" aria-label="Year" className="flex gap-2">{[thisYear, nextYear].map((y) => <button key={y} type="button" data-testid={`year-${y}`} aria-pressed={y === year} onClick={() => setYear(y)} className={cn("min-h-10 rounded-lg border px-4 text-sm font-semibold", y === year ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:bg-muted")}>{y}</button>)}</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{left.data.map((t) => (
            <Card key={t.id} data-testid={`left-${t.id}`} className="p-4"><p className="text-sm text-muted-foreground">{t.name}</p>
              <b className="block font-heading text-2xl font-extrabold">{t.left === null ? `${days(t.used)} taken` : `${days(t.left)} left`}</b>
              <p className="text-sm text-muted-foreground">{t.left === null ? "Not paid, no limit" : `${days(t.used)} taken of ${t.days}`}{t.waiting > 0 && `, ${days(t.waiting)} waiting`}</p></Card>))}</div>
          <Card><CardHead title="My requests" />{list.length ? <div className="divide-y divide-border border-t border-border">{list.map((r) => <RequestLine key={r.id} r={r} now={now} />)}</div> : <Empty title="No leave asked yet" text="Use the button above when you need days off." />}</Card>
        </>
      )}
      <Ask kind="leave" open={asking} onClose={() => setAsking(false)} />
    </Tabbed>
  );
}

export function TeamLeave() {
  const [month, setMonth] = useState(() => todayIndia().slice(0, 7));
  const q = useTeamLeave(month);
  return (
    <Tabbed needs="leave:view">
      <MonthPick month={month} onChange={setMonth} />
      {q.isError ? <Failed text={errorMessage(q.error, "Could not load this.")} again={() => void q.refetch()} /> : !q.data ? <Loading /> : (
        <Card>{q.data.length ? <ul className="divide-y divide-border">{q.data.map((r) => <li key={r.person.user_id + r.start} data-testid="away-row" className="flex flex-wrap items-center gap-3 px-5 py-3"><Avatar name={r.person.name} /><span className="min-w-0 flex-1"><b className="block break-words">{r.person.name}</b><span className="block text-sm text-muted-foreground">{showDay(r.start)}{r.end !== r.start && ` to ${showDay(r.end)}`}, {days(r.days)}</span></span><StatusBadge status={r.status} /></li>)}</ul> : <Empty title="Nobody is away in this month" />}</Card>
      )}
    </Tabbed>
  );
}

function Types({ o }: { o: Office }) {
  const [list, setList] = useState(o.leave_types);
  const save = useSave(() => apiPut("/company/leave/types", { types: list.map((t) => ({ ...t, name: t.name.trim() })) }), "Leave days saved");
  const set = (i: number, more: Partial<Office["leave_types"][number]>) => setList(list.map((t, n) => (n === i ? { ...t, ...more } : t)));
  return (
    <Card><CardHead title="Leave for each person in one year" text="Changes count for everyone at once" />
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3 px-5 pb-5">
        {list.map((t, i) => (
          <div key={t.id ?? `new${i}`} data-testid="leave-type" className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
            <input aria-label="Name" required minLength={2} maxLength={60} value={t.name} onChange={(e) => set(i, { name: e.target.value })} className={`${FIELD} min-w-40 flex-1 basis-48`} />
            <input aria-label="Days" type="number" min={0} max={365} step={0.5} disabled={t.days === null} required={t.days !== null} value={t.days ?? ""} placeholder="No limit" onChange={(e) => set(i, { days: Number(e.target.value) })} className={`${FIELD} w-28!`} />
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={t.days === null} onChange={(e) => set(i, { days: e.target.checked ? null : 0 })} className="size-5 accent-(--primary)" /> Not paid, no limit</label>
            <button type="button" aria-label={`Remove ${t.name || "this kind"}`} disabled={list.length === 1} onClick={() => setList(list.filter((_, n) => n !== i))} className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted disabled:opacity-40"><Trash2 className="size-4" /></button>
          </div>
        ))}
        <div className="flex flex-wrap gap-3"><Button type="button" variant="outline" data-testid="type-add" disabled={list.length >= 12} onClick={() => setList([...list, { id: null, name: "", days: 5 }])} className="h-10 px-4"><Plus className="size-4" /> Add a kind</Button><Button type="submit" data-testid="types-save" disabled={save.isPending} className="h-10 px-5">Save</Button></div>
      </form>
    </Card>
  );
}

export function LeaveDays() {
  const q = useOffice();
  return <Tabbed needs="leave:manage">{q.isError ? <Failed again={() => void q.refetch()} /> : q.data ? <Types key={JSON.stringify(q.data.leave_types)} o={q.data} /> : <Loading />}</Tabbed>;
}
