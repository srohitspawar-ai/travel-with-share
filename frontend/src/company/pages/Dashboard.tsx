import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Car, CheckCheck, ChevronRight, Flag, KeyRound, LifeBuoy, Package, Truck, UserPlus, Users, UsersRound, type LucideIcon } from "lucide-react";
import { CheckCard, RequestLine, useNow } from "@/company/work/parts";
import { count, useTasks } from "@/company/projects";
import { days, todayIndia, useLeave, useRequests } from "@/company/work";
import { SCOPES, useMe, useNumbers, type LogRow, type Me } from "@/company/api";
import { pagesFor } from "@/company/nav";
import { Avatar, Badge, Bars, Card, CardHead, Columns, Failed, Loading, PageHead, Stat } from "@/company/ui";
import { useAdminMe, type AdminMe, type Company } from "@/company/admin";
import { apiGet } from "@/lib/api";
import { formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

const month = (key: string) => new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" });
const has = (me: AdminMe, p: string) => me.permissions.includes(p);

function CompanyNumbers() {
  const q = useQuery({ queryKey: ["admin", "company-numbers"], queryFn: () => apiGet<Company>("/admin/company"), refetchInterval: 60_000 });
  const c = q.data;
  if (q.isError) return <Failed text="Could not load the company numbers." again={() => void q.refetch()} />;
  if (!c) return <Loading />;
  const done = [["Help messages answered", c.help_done], ["Reports closed", c.reports_done], ["Truck documents checked", c.documents_done]] as const;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat to="/admin/customers" testId="tile-customers" icon={Users} title="Customers" n={c.customers} text={`${c.new_customers} new this week`} />
        <Stat to="/admin/trips" testId="tile-rides" icon={Car} title="Rides today" n={c.rides_today} text={`${c.rides_on_road} on the road now`} />
        <Stat to="/admin/trips" testId="tile-parcels" icon={Package} title="Parcels today" n={c.parcels_today} text={`${c.parcels_on_road} on the way`} />
        <Stat to="/admin/documents" testId="tile-trucks" icon={Truck} title="Truck owners" n={c.trucks} text={`${c.trucks_waiting} waiting for check`} />
      </div>
      <Card>
        <CardHead title="Work done in the last 7 days" />
        <div className="grid divide-y divide-border border-t border-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">{done.map(([t, n]) => <p key={t} className="flex items-center justify-between gap-3 px-5 py-4 sm:block"><b className="font-heading text-2xl">{n}</b><span className="block text-sm text-muted-foreground">{t}</span></p>)}</div>
      </Card>
    </>
  );
}

function PeopleNumbers({ me }: { me: Me }) {
  const q = useNumbers(true);
  const n = q.data;
  if (q.isError) return <Failed text="Could not load employee numbers." again={() => void q.refetch()} />;
  if (!n) return <Loading />;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat to="/admin/people" testId="tile-employees" icon={UsersRound} title={me.scope === "company" ? "Employees" : "People you can see"} n={n.employees} text={SCOPES[me.scope]} />
        <Stat icon={UserPlus} title="Joined this month" n={n.new_this_month} text="By joining date" />
        <Stat icon={KeyRound} title="Paused accounts" n={n.paused} text="Cannot open the portal" tone={n.paused ? "text-(--warn)" : undefined} />
        {me.permissions.includes("employees:create") && <Stat to="/admin/people" icon={UserPlus} title="Links not used" n={n.open_invites} text="Waiting for people to join" />}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><CardHead title="People in each department" /><div className="px-5 pb-5"><Bars label="People in each department" rows={n.by_department.map((d) => ({ name: d.name, value: d.people }))} /></div></Card>
        <Card><CardHead title="New employees" text="Last 6 months, by joining date" /><div className="px-5 pb-10"><Columns label="New employees by month" rows={n.joined_by_month.map((m) => ({ name: month(m.month), value: m.people }))} /></div></Card>
      </div>
    </>
  );
}

function MyTasks() {
  const list = useTasks("mine").data?.filter((t) => t.status !== "done");
  const now = list?.filter((t) => t.due && t.due <= todayIndia()).length ?? 0;
  return (
    <Card data-testid="my-tasks" className="p-5"><h2 className="font-heading text-base font-bold">My tasks</h2><b className="mt-3 block font-heading text-3xl font-extrabold">{list ? list.length : "…"}</b>
      <p className={cn("text-sm", now ? "font-semibold text-(--warn)" : "text-muted-foreground")}>{now ? `${count(now, "is", "are")} for today` : "Nothing for today"}</p>
      <Link to="/admin/tasks" className="mt-4 flex h-12 items-center justify-center rounded-lg border border-border font-semibold hover:bg-muted">See my tasks</Link></Card>
  );
}

/** An employee's day: check in, tasks, days of leave left, and what they asked for. */
function MyDay() {
  const left = useLeave().data, mine = useRequests("mine").data;
  const now = useNow();
  const paid = left?.filter((t) => t.left !== null) ?? [];
  return (
    <div data-testid="my-day" className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
      <CheckCard />
      <MyTasks />
      <Card className="p-5"><h2 className="font-heading text-base font-bold">Leave left this year</h2><b className="mt-3 block font-heading text-3xl font-extrabold">{left ? days(paid.reduce((n, t) => n + (t.left ?? 0), 0)) : "…"}</b><p className="text-sm text-muted-foreground">{paid.map((t) => `${t.name} ${t.left}`).join(", ")}</p><Link to="/admin/leave" className="mt-4 flex h-12 items-center justify-center rounded-lg border border-border font-semibold hover:bg-muted">Ask for leave</Link></Card>
      <Card><CardHead title="My requests"><Link to="/admin/approvals/list/mine" className="text-sm font-semibold text-primary">See all</Link></CardHead><div className="divide-y divide-border border-t border-border">{mine?.slice(0, 3).map((r) => <RequestLine key={r.id} r={r} now={now} />)}{mine?.length === 0 && <p className="px-5 py-6 text-center text-muted-foreground">Nothing sent yet.</p>}</div></Card>
    </div>
  );
}

function Waiting({ me }: { me: AdminMe }) {
  const rows: [string | null, string, string, LucideIcon, number][] = [
    [null, "/admin/approvals", "Requests waiting for you", CheckCheck, me.approvals],
    ["support:view", "/admin/help", "Customers waiting for help", LifeBuoy, me.help],
    ["support:view", "/admin/reports", "Reports to decide", Flag, me.reports],
    ["truck_documents:view", "/admin/documents", "Truck documents to check", BadgeCheck, me.documents],
  ];
  const mine = rows.filter(([p]) => !p || has(me, p));
  return (
    <Card><CardHead title="Waiting for an answer" />
      <ul className="divide-y divide-border border-t border-border">{mine.map(([, to, text, Icon, n]) => <li key={to}><Link to={to} data-testid={`wait-${to.split("/").pop()}`} className="flex min-h-13 items-center gap-3 px-5 hover:bg-muted"><Icon className={cn("size-5 shrink-0", n ? "text-(--warn)" : "text-muted-foreground")} /><span className="flex-1">{text}</span><b className="tabular-nums">{n}</b><ChevronRight className="size-4 text-muted-foreground" /></Link></li>)}</ul>
    </Card>
  );
}

function Activity() {
  const q = useQuery({ queryKey: ["admin", "log"], queryFn: () => apiGet<LogRow[]>("/admin/log") });
  return (
    <Card><CardHead title="Latest activity"><Link to="/admin/log" className="text-sm font-semibold text-primary">See all</Link></CardHead>
      <ul className="divide-y divide-border border-t border-border">
        {q.data?.slice(0, 6).map((l) => <li key={l.id} className="px-5 py-3"><p className="line-clamp-2 break-words">{l.action}</p><p className="truncate text-sm text-muted-foreground">{l.actor}, {formatDeparture(l.created_at)}</p></li>)}
        {q.data?.length === 0 && <li className="px-5 py-6 text-center text-muted-foreground">Nothing yet.</li>}
      </ul>
    </Card>
  );
}

function MyCard({ me }: { me: Me }) {
  const rows = [["Employee number", me.code], ["Department", me.department], ["Team", me.team], ["Reports to", me.manager?.name], ["Joined", me.joined_on && new Date(`${me.joined_on}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })], ["People under you", me.team_size ? String(me.team_size) : null]].filter((r): r is [string, string] => !!r[1]);
  return (
    <Card data-testid="my-card" className="p-5">
      <div className="flex items-center gap-3"><Avatar name={me.name} className="size-12 text-base" /><div className="min-w-0"><b className="block truncate font-heading text-lg">{me.name}</b><Badge tone="blue">{me.title || me.role_name}</Badge></div></div>
      <dl className="mt-4 space-y-2 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}</dl>
    </Card>
  );
}

/** One page, built from what this person may see. An employee without extra access sees only their own record. */
export default function Dashboard() {
  const access = useAdminMe().data;
  const q = useMe();
  if (q.isError) return <Failed again={() => void q.refetch()} />;
  if (!access || !q.data) return <Loading />;
  const me = q.data;
  const links = pagesFor(access.permissions, access.role).filter((p) => p.id !== "home");
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="space-y-5" data-testid="admin-page">
      <PageHead title={me.name === "No name yet" ? "Welcome" : `Welcome, ${me.name.split(" ")[0]}`} text={today}>{me.name === "No name yet" && access.role === "owner" && <Link to={`/admin/people/${encodeURIComponent(me.user_id)}`} data-testid="add-name" className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 font-semibold text-primary-foreground">Add your name</Link>}</PageHead>
      {access.role !== "owner" && <MyDay />}
      {has(access, "dashboard:view") && <CompanyNumbers />}
      {has(access, "employees:view") && <PeopleNumbers me={me} />}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <MyCard me={me} />
        <Waiting me={access} />
        {has(access, "audit:view") ? <Activity /> : links.length > 0 && (
          <Card><CardHead title="Your pages" /><ul className="divide-y divide-border border-t border-border">{links.map(({ to, id, title, icon: Icon }) => <li key={id}><Link to={to} className="flex min-h-13 items-center gap-3 px-5 hover:bg-muted"><Icon className="size-5 text-primary" /><span className="flex-1">{title}</span><ChevronRight className="size-4 text-muted-foreground" /></Link></li>)}</ul></Card>
        )}
      </div>
    </div>
  );
}
