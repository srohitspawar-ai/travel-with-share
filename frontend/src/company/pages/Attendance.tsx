import { useState } from "react";
import { Download, Pencil, Trash2 } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { download, useSave } from "@/company/api";
import { Avatar, Card, CardHead, Empty, Failed, FIELD, Field, Loading, Tabs } from "@/company/ui";
import Ask from "@/company/work/Ask";
import { CheckCard, DayBadge, MonthPick, useNow } from "@/company/work/parts";
import { clock, hours, showDay, todayIndia, useMonth, useOffice, useTeamDay, worked, type Day, type Office } from "@/company/work";
import { Button } from "@/components/ui/button";
import { useAdminMe } from "@/company/admin";
import { apiDelete, apiPost, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const times = (d: Day) => (d.first_in ? `${clock(d.first_in)} to ${d.last_out ? clock(d.last_out) : d.state === "working" ? "now" : "not known"}` : "");

function Small({ items }: { items: [string, string | number][] }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{items.map(([t, n]) => <Card key={t} className="p-4"><p className="text-sm text-muted-foreground">{t}</p><b className="block font-heading text-2xl font-extrabold">{n}</b></Card>)}</div>;
}

function Tabbed({ needs, actions, children }: { needs?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  const may = useAdminMe().data?.permissions ?? [];
  const tabs = [{ to: "/admin/attendance", label: "My days", end: true }, ...(may.includes("attendance:view") ? [{ to: "/admin/attendance/team", label: "My team" }] : []), { to: "/admin/attendance/office", label: "Holidays and office time" }];
  return <AdminPage title="Attendance" needs={needs} testId="attendance-page" actions={actions}><Tabs label="Attendance" items={tabs} />{children}</AdminPage>;
}

export function MyDays() {
  const [month, setMonth] = useState(() => todayIndia().slice(0, 7));
  const [fix, setFix] = useState<string | null>(null);
  const q = useMonth(month);
  const now = useNow();
  const ceo = useAdminMe().data?.role === "owner";
  const list = q.data?.days.filter((d) => d.state !== "none" && d.day <= todayIndia()).reverse() ?? [];
  return (
    <Tabbed>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-4"><CheckCard /><Button variant="outline" data-testid="fix-open" onClick={() => setFix(todayIndia())} className="h-11 w-full"><Pencil className="size-4" /> Correct a day</Button></div>
        <div className="space-y-4">
          <MonthPick month={month} onChange={setMonth} />
          {q.isError ? <Failed again={() => void q.refetch()} /> : !q.data ? <Loading /> : (
            <>
              <Small items={[["Days worked", q.data.worked], ["Time worked", hours(q.data.minutes)], ["Late", q.data.late], ["On leave", q.data.leave]]} />
              <Card>{list.length ? <ul className="divide-y divide-border">{list.map((d) => (
                <li key={d.day} data-testid={`day-${d.day}`} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                  <b className="min-w-28 flex-1 sm:flex-none">{showDay(d.day)}</b>
                  <span className="order-last w-full text-sm text-muted-foreground empty:hidden sm:order-none sm:w-auto sm:flex-1 sm:empty:block">{times(d)}{d.first_in && `, ${hours(worked(d, now))}`}{d.corrected && ", corrected"}</span>
                  <DayBadge day={d} />
                  {!ceo && (d.state === "forgot" || d.state === "absent") && <button type="button" data-testid="fix-day" onClick={() => setFix(d.day)} className="min-h-10 px-2 text-sm font-semibold text-primary hover:underline">Correct</button>}
                </li>))}</ul> : <Empty title="Nothing in this month" text="Your days show here after you check in." />}</Card>
            </>
          )}
        </div>
      </div>
      <Ask kind="correction" day={fix ?? undefined} open={!!fix} onClose={() => setFix(null)} />
    </Tabbed>
  );
}

export function TeamDays() {
  const [day, setDay] = useState(todayIndia);
  const q = useTeamDay(day);
  const now = useNow();
  const may = useAdminMe().data?.permissions ?? [];
  const rows = q.data ?? [], count = (f: (d: Day) => boolean) => rows.filter((r) => f(r.today)).length;
  const isToday = day === todayIndia();
  return (
    <Tabbed needs="attendance:view" actions={may.includes("attendance:export") && <Button variant="outline" data-testid="attendance-download" onClick={() => void download(`/company/attendance.csv?month=${day.slice(0, 7)}`, `attendance-${day.slice(0, 7)}.csv`)} className="h-10 px-4"><Download className="size-4" /> Download month</Button>}>
      <div className="max-w-56"><Field label="Day"><input type="date" data-testid="team-day" max={todayIndia()} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className={FIELD} /></Field></div>
      {q.isError ? <Failed text={errorMessage(q.error, "Could not load the team.")} again={() => void q.refetch()} /> : !q.data ? <Loading /> : (
        <>
          <Small items={[[isToday ? "Working now" : "Worked", count((d) => (isToday ? d.state === "working" : !!d.first_in))], ["Late", count((d) => !!d.late_min)], ["On leave", count((d) => d.state === "leave")], [isToday ? "Not in yet" : "Not in", count((d) => d.state === "not_in" || d.state === "absent")]]} />
          <Card>{rows.length ? <ul className="divide-y divide-border">{rows.map(({ person, role_name, today: d }) => (
            <li key={person.user_id} data-testid="team-row" className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Avatar name={person.name} /><span className="min-w-0 flex-1"><b className="block break-words">{person.name}</b><span className="block text-sm text-muted-foreground">{role_name}</span></span>
              <span className="order-last w-full pl-13 text-sm text-muted-foreground sm:order-none sm:w-auto sm:pl-0">{times(d)}{d.first_in && `, ${hours(worked(d, now))}`}</span>
              <DayBadge day={d} />
            </li>))}</ul> : <Empty title="Nobody here yet" text="People you may see show here." />}</Card>
        </>
      )}
    </Tabbed>
  );
}

function TimeForm({ o }: { o: Office }) {
  const [f, setF] = useState({ start: o.start, end: o.end, grace_min: o.grace_min, days_off: o.days_off });
  const save = useSave(() => apiPut("/company/office", f), "Office time saved");
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4 px-5 pb-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Starts"><input type="time" required data-testid="office-start" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className={FIELD} /></Field>
        <Field label="Ends"><input type="time" required value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} className={FIELD} /></Field>
        <Field label="Late after, in minutes"><input type="number" required min={0} max={120} value={f.grace_min} onChange={(e) => setF({ ...f, grace_min: Number(e.target.value) })} className={FIELD} /></Field>
      </div>
      <fieldset><legend className="mb-1 text-sm font-semibold">Days off every week</legend><div className="flex flex-wrap gap-2">{WEEK.map((w, i) => { const on = f.days_off.includes(i); return <button key={w} type="button" aria-pressed={on} onClick={() => setF({ ...f, days_off: on ? f.days_off.filter((x) => x !== i) : [...f.days_off, i] })} className={cn("min-h-10 rounded-lg border px-3 text-sm font-semibold", on ? "border-primary bg-accent text-accent-foreground" : "border-border hover:bg-muted")}>{w}</button>; })}</div></fieldset>
      <Button type="submit" data-testid="office-save" disabled={save.isPending} className="h-10 px-5">Save</Button>
    </form>
  );
}

export function OfficePage() {
  const q = useOffice();
  const manage = useAdminMe().data?.permissions.includes("attendance:manage");
  const [h, setH] = useState({ day: "", name: "" });
  const add = useSave(() => apiPost("/company/holidays", { day: h.day, name: h.name.trim() }), "Holiday added", () => setH({ day: "", name: "" }));
  const remove = useSave((day: string) => apiDelete(`/company/holidays/${day}`), "Holiday removed");
  const o = q.data;
  const list = [...(o?.holidays ?? [])].sort((a, b) => a.day.localeCompare(b.day));
  return (
    <Tabbed>
      {q.isError ? <Failed again={() => void q.refetch()} /> : !o ? <Loading /> : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <Card><CardHead title="Office time" />{manage ? <TimeForm key={JSON.stringify(o)} o={o} /> : <p className="px-5 pb-5">{o.start} to {o.end}. Days off: {o.days_off.map((d) => WEEK[d]).join(", ") || "none"}.</p>}</Card>
          <Card><CardHead title="Holidays" text="These days do not count as leave" />
            {manage && <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="flex flex-wrap items-end gap-3 px-5 pb-4"><div className="w-40"><Field label="Day"><input type="date" required data-testid="holiday-day" value={h.day} onChange={(e) => setH({ ...h, day: e.target.value })} className={FIELD} /></Field></div><div className="min-w-40 flex-1"><Field label="Name"><input required minLength={2} maxLength={60} data-testid="holiday-name" value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} placeholder="For example: Diwali" className={FIELD} /></Field></div><Button type="submit" data-testid="holiday-add" disabled={add.isPending} className="h-11 px-5">Add</Button></form>}
            {list.length ? <ul className="divide-y divide-border border-t border-border">{list.map((x) => <li key={x.day} data-testid="holiday" className="flex min-h-13 items-center gap-3 px-5"><b className="flex-1 break-words">{x.name}</b><span className="text-sm text-muted-foreground">{showDay(x.day, true)}</span>{manage && <button type="button" aria-label={`Remove ${x.name}`} disabled={remove.isPending} onClick={() => remove.mutate(x.day)} className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"><Trash2 className="size-4" /></button>}</li>)}</ul> : <Empty title="No holidays yet" />}
          </Card>
        </div>
      )}
    </Tabbed>
  );
}
