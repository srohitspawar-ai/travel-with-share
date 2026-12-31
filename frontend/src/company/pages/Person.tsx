import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Pencil, UserMinus } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { useDepartments, useEmployee, useEmployees, useRoleChoices, useSave, type EmployeeDetail, type LogRow } from "@/company/api";
import { Avatar, Badge, Card, CardHead, Confirm, Failed, FIELD, Field, Loading } from "@/company/ui";
import { Button } from "@/components/ui/button";
import { useAdminMe } from "@/company/admin";
import { apiDelete, apiGet, apiPut } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";

function EditForm({ p, onDone }: { p: EmployeeDetail; onDone: () => void }) {
  const departments = useDepartments().data ?? [];
  const people = useEmployees().data ?? [];
  const choices = useRoleChoices().data ?? [];
  const [f, setF] = useState({ name: p.name, role: p.role, title: p.title ?? "", department_id: p.department_id ?? "", team_id: p.team_id ?? "", manager_id: p.manager?.user_id ?? "", joined_on: p.joined_on ?? "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value, ...(k === "department_id" ? { team_id: "" } : {}) });
  const save = useSave(() => apiPut(`/company/employees/${encodeURIComponent(p.user_id)}`, { ...f, name: f.name.trim(), department_id: f.department_id || null, team_id: f.team_id || null, manager_id: f.manager_id || null, joined_on: f.joined_on || null }), "Saved", onDone);
  const boss = p.role === "owner";
  const teams = departments.find((d) => d.id === f.department_id)?.teams ?? [];
  // Their present role stays on the list even when this person may not give it to others.
  const roles = boss ? [{ id: p.role, name: p.role_name }] : choices.some((r) => r.id === p.role) ? choices : [{ id: p.role, name: p.role_name }, ...choices];
  return (
    <form data-testid="person-form" className="grid gap-4 border-t border-border p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Field label="Name"><input data-testid="person-name" required minLength={2} maxLength={60} value={f.name} onChange={set("name")} className={FIELD} /></Field>
      <Field label="Job title"><input data-testid="person-title" maxLength={60} value={f.title} onChange={set("title")} className={FIELD} /></Field>
      <Field label="Role" help="The role decides what they can open"><select data-testid="person-role" disabled={boss} value={f.role} onChange={set("role")} className={FIELD}>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="Reports to"><select data-testid="person-manager" disabled={boss} value={f.manager_id} onChange={set("manager_id")} className={FIELD}><option value="">Nobody</option>{people.filter((x) => x.user_id !== p.user_id).map((x) => <option key={x.user_id} value={x.user_id}>{x.name}, {x.role_name}</option>)}</select></Field>
      <Field label="Department"><select data-testid="person-department" value={f.department_id} onChange={set("department_id")} className={FIELD}><option value="">None</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
      <Field label="Team"><select data-testid="person-team" value={f.team_id} onChange={set("team_id")} disabled={!teams.length} className={FIELD}><option value="">{teams.length ? "None" : "No teams here"}</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      <Field label="Joining date"><input type="date" value={f.joined_on} onChange={set("joined_on")} className={FIELD} /></Field>
      <div className="flex items-end gap-2 sm:justify-end"><Button type="button" variant="outline" onClick={onDone} className="h-11 px-4">Go back</Button><Button type="submit" data-testid="person-save" disabled={save.isPending} className="h-11 px-5">Save</Button></div>
    </form>
  );
}

function History({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["admin", "history", id], queryFn: () => apiGet<LogRow[]>(`/company/employees/${encodeURIComponent(id)}/history`) });
  return (
    <Card><CardHead title="History" text="Changes to this person's record and access" />
      <ul className="divide-y divide-border border-t border-border">{q.data?.map((l) => <li key={l.id} className="px-5 py-3"><p className="break-words">{l.action}</p><p className="text-sm break-all text-muted-foreground">{l.actor}, {formatDeparture(l.created_at)}</p></li>)}
        {q.data?.length === 0 && <li className="px-5 py-6 text-center text-muted-foreground">No changes yet.</li>}{q.isError && <li className="px-5 py-6 text-center text-muted-foreground">Could not load the history.</li>}</ul>
    </Card>
  );
}

function Detail({ id }: { id: string }) {
  const navigate = useNavigate();
  const access = useAdminMe().data;
  const may = access?.permissions ?? [];
  const departments = useDepartments(may.includes("departments:view")).data ?? [];
  const q = useEmployee(id);
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const remove = useSave(() => apiDelete(`/admin/team/${encodeURIComponent(id)}`), "Removed from the company", () => navigate("/admin/people"));
  const p = q.data;
  if (q.isError) return <Failed text={errorMessage(q.error, "Could not load this person.")} again={() => void q.refetch()} />;
  if (!p) return <Loading />;
  const d = departments.find((x) => x.id === p.department_id);
  const rows: [string, string][] = [["Employee number", p.code], ["Email", p.email ?? "None"], ["Role", p.role_name], ["Job title", p.title ?? "Not set"], ["Department", d?.name ?? "None"], ["Team", d?.teams.find((t) => t.id === p.team_id)?.name ?? "None"], ["Reports to", p.manager?.name ?? "Nobody"], ["Joined", p.joined_on ? new Date(`${p.joined_on}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "Not set"]];
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr]">
      <Card>
        <div className="flex flex-wrap items-center gap-4 p-5">
          <Avatar name={p.name} className="size-14 text-lg" /><div className="min-w-0 flex-1"><b data-testid="person-heading" className="block font-heading text-xl break-words">{p.name}</b><span className="text-muted-foreground">{p.title || p.role_name}</span></div>
          <Badge tone={p.paused ? "warn" : "good"}>{p.paused ? "Paused" : "Active"}</Badge>
        </div>
        {editing ? <EditForm p={p} onDone={() => setEditing(false)} /> : (
          <>
            <dl className="grid gap-x-8 gap-y-4 border-t border-border p-5 sm:grid-cols-2">{rows.map(([k, v]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>)}</dl>
            <div className="flex flex-wrap gap-2 border-t border-border p-5">
              {p.can_change && <Button data-testid="person-edit" onClick={() => setEditing(true)} className="h-10 px-4"><Pencil className="size-4" /> Change record</Button>}
              {access?.role === "owner" && p.role !== "owner" && <Button variant="outline" nativeButton={false} render={<Link to={`/admin/access/users/${encodeURIComponent(p.user_id)}`} data-testid="person-access" />} className="h-10 px-4"><KeyRound className="size-4" /> Access</Button>}
              {p.can_change && p.role !== "owner" && may.includes("employees:delete") && <Button data-testid="person-remove" variant="outline" onClick={() => setLeaving(true)} className="h-10 px-4 text-(--bad)"><UserMinus className="size-4" /> Remove</Button>}
              {!p.can_change && access?.role !== "owner" && <p className="text-sm text-muted-foreground">You can look at this record but not change it.</p>}
            </div>
          </>
        )}
      </Card>
      <div className="space-y-4">
        <Card><CardHead title="People under them" /><ul className="divide-y divide-border border-t border-border">{p.reports.map((r) => <li key={r.user_id}><Link to={`/admin/people/${encodeURIComponent(r.user_id)}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted"><Avatar name={r.name} className="size-8 text-xs" />{r.name}</Link></li>)}{!p.reports.length && <li className="px-5 py-6 text-center text-muted-foreground">Nobody.</li>}</ul></Card>
        {(may.includes("audit:view") || may.includes("employees:edit")) && <History id={id} />}
      </div>
      <Confirm open={leaving} title={`Remove ${p.name}?`} text="They lose the portal at once. Their record is kept, and the people under them move to their manager." yes="Yes, remove" danger busy={remove.isPending} onYes={() => remove.mutate()} onClose={() => setLeaving(false)} />
    </div>
  );
}

export default function PersonPage() {
  const { id = "" } = useParams();
  return <AdminPage title="Employee record" needs="employees:view" crumbs={[{ to: "/admin/people", label: "Employees" }]} testId="person-page"><Detail key={id} id={id} /></AdminPage>;
}
