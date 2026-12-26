import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, LogIn, LogOut } from "lucide-react";
import { useSave } from "@/company/api";
import { Badge, Card, Failed, Loading } from "@/company/ui";
import { clock, dueText, hours, moveMonth, showMonth, todayIndia, useMonth, worked, type Day, type PlannedStep, type RequestRow, type Status } from "@/company/work";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { cn } from "@/lib/utils";

/** The time now, for clocks that keep running on the page. */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), every); return () => clearInterval(t); }, [every]);
  return now;
}

const STATUS: Record<Status, [string, "good" | "warn" | "bad" | "plain"]> = { open: ["Waiting", "warn"], changes: ["Needs changes", "warn"], approved: ["Approved", "good"], rejected: ["Rejected", "bad"], cancelled: ["Cancelled", "plain"] };
export const StatusBadge = ({ status }: { status: Status }) => <Badge tone={STATUS[status][1]}>{STATUS[status][0]}</Badge>;

export function DayBadge({ day }: { day: Day }) {
  if (day.late_min) return <Badge tone="warn">Late {day.late_min >= 60 ? hours(day.late_min) : `${day.late_min} min`}</Badge>;
  const map = { working: ["Working", "good"], done: ["Checked out", "plain"], forgot: ["Forgot to check out", "warn"], leave: [day.text === "Half day" ? "Half day leave" : "On leave", "blue"], off: [day.text ?? "Day off", "plain"], absent: ["Not in", "bad"], not_in: ["Not in yet", "plain"], none: ["", "plain"] } as const;
  const [text, tone] = map[day.state];
  return text ? <Badge tone={tone}>{text}</Badge> : null;
}

export function MonthPick({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const button = "flex size-10 items-center justify-center rounded-lg border border-border bg-card hover:bg-muted";
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Month before" data-testid="month-before" onClick={() => onChange(moveMonth(month, -1))} className={button}><ChevronLeft className="size-5" /></button>
      <b data-testid="month" className="min-w-36 text-center">{showMonth(month)}</b>
      <button type="button" aria-label="Month after" data-testid="month-after" onClick={() => onChange(moveMonth(month, 1))} className={button}><ChevronRight className="size-5" /></button>
    </div>
  );
}

/** Check in and check out. The server sets the time. */
export function CheckCard() {
  const q = useMonth(todayIndia().slice(0, 7));
  const now = useNow();
  const day = q.data?.today;
  const go = useSave((way: "in" | "out") => apiPost(`/company/attendance/${way}`), "Saved");
  if (q.isError) return <Failed text="Could not load today's attendance." again={() => void q.refetch()} />;
  if (!day) return <Loading />;
  const on = day.state === "working";
  const line = on ? `Checked in at ${clock(day.since ?? day.first_in!)}` : day.last_out ? `Checked out at ${clock(day.last_out)}` : day.state === "leave" ? "You are on leave today" : day.state === "off" ? `Today is a day off${day.text ? `: ${day.text}` : ""}` : "You have not checked in today";
  return (
    <Card data-testid="check-card" className="p-5">
      <div className="flex items-center justify-between gap-3"><h2 className="font-heading text-base font-bold">Today</h2><DayBadge day={day} /></div>
      <b data-testid="worked-today" className="mt-3 block font-heading text-3xl font-extrabold tabular-nums">{hours(worked(day, now))}</b>
      <p className="text-sm text-muted-foreground">{line}</p>
      <Button data-testid={on ? "check-out" : "check-in"} disabled={go.isPending} variant={on ? "outline" : "default"} onClick={() => go.mutate(on ? "out" : "in")} className="mt-4 h-12 w-full text-base">
        {on ? <><LogOut className="size-5" /> Check out</> : <><LogIn className="size-5" /> {day.first_in ? "Check in again" : "Check in"}</>}
      </Button>
    </Card>
  );
}

/** Who will answer, one line for each step. */
export function StepsPlan({ steps }: { steps: PlannedStep[] }) {
  let n = 0;
  return (
    <ol data-testid="steps-plan" className="space-y-3">{steps.map((s, i) => (
      <li key={i} className={cn("flex items-start gap-3", !s.asked && "opacity-60")}>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-accent-foreground">{s.asked ? ++n : "–"}</span>
        <span className="min-w-0"><b className="block break-words">{s.people.join(", ")}</b><span className="block text-sm text-muted-foreground">{s.text}</span></span>
      </li>
    ))}</ol>
  );
}

export function RequestLine({ r, now, showPerson }: { r: RequestRow; now: number; showPerson?: boolean }) {
  const due = r.can_decide && r.due_at ? dueText(r.due_at, now) : null;
  return (
    <Link to={`/admin/approvals/${r.id}`} data-testid="request-row" className="flex items-start justify-between gap-3 px-5 py-4 hover:bg-muted">
      <span className="min-w-0">
        <b className="block break-words">{r.title}</b>
        {showPerson && <span className="block text-sm text-muted-foreground">{r.person.name}</span>}
        {r.status === "open" && !r.can_decide && <span className="block text-sm text-muted-foreground">With {r.waiting_for.join(" and ")}</span>}
      </span>
      {due ? <Badge tone={due.late ? "warn" : "plain"}>{due.text}</Badge> : <StatusBadge status={r.status} />}
    </Link>
  );
}
