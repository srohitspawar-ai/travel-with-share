import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Copy, Download, Link2, Search, Share2, UserPlus } from "lucide-react";
import PersonAccess from "@/company/access/PersonAccess";
import { AdminPage } from "@/company/Shell";
import { useDepartments, useEmployees, useRoleChoices, useSave, type Employee } from "@/company/api";
import { Avatar, Badge, Card, CardHead, Empty, Failed, FIELD, Field, Loading, Modal } from "@/company/ui";
import { Button } from "@/components/ui/button";
import { useAdminMe, type Invite } from "@/lib/admin";
import { apiDelete, apiGet, apiPost, apiText } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

const linkOf = (i: Invite) => `${window.location.origin}/support/join/${i.token}`;

function InviteForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const roles = useRoleChoices(open);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("employee");
  const [chosen, setChosen] = useState<Set<string> | null>(null);  // null: exactly what the role gives
  const ceo = useAdminMe().data?.role === "owner";
  const create = useSave(() => apiPost<Invite>("/admin/invites", { name: name.trim(), email: email.trim(), role, ...(chosen && { permissions: [...chosen] }) }), "Link is ready. Copy it and send it.", () => { setName(""); setEmail(""); setChosen(null); onClose(); });
  return (
    <Modal open={open} onClose={onClose} title="Add an employee" text="We make a private link. They open it and sign in with this email." footer={
      <><Button variant="outline" onClick={onClose} className="h-10 px-4">Go back</Button><Button form="invite" type="submit" data-testid="team-create" disabled={create.isPending} className="h-10 px-4"><Link2 className="size-4" /> Create login link</Button></>}>
      <form id="invite" className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <Field label="Name"><input data-testid="team-name" required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={FIELD} /></Field>
        <Field label="Email"><input data-testid="team-email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} /></Field>
        <Field label="Role"><select data-testid="team-role" value={role} onChange={(e) => { setRole(e.target.value); setChosen(null); }} className={FIELD}>{roles.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        {ceo && open && <PersonAccess role={role} value={chosen} onChange={setChosen} />}
      </form>
    </Modal>
  );
}

function Invites() {
  const q = useQuery({ queryKey: ["admin", "invites"], queryFn: () => apiGet<Invite[]>("/admin/invites") });
  const cancel = useSave((token: string) => apiDelete(`/admin/invites/${token}`), "Link cancelled");
  if (!q.data?.length) return null;
  return (
    <Card><CardHead title="Links not used yet" text="Each works once, for 7 days, and only for its email." />
      <ul className="divide-y divide-border border-t border-border">{q.data.map((i) => (
        <li key={i.token} data-testid="invite" className="space-y-2 px-5 py-4 lg:flex lg:items-center lg:gap-4 lg:space-y-0">
          <p className="min-w-0 lg:w-64"><b>{i.name}</b> <Badge>{i.role_name}</Badge><span className="block text-sm wrap-anywhere text-muted-foreground">{i.email}, until {formatDeparture(i.expires_at)}</span>{i.added?.length > 0 && <span data-testid="invite-added" className="block text-sm text-(--good)">Added: {i.added.join(", ")}</span>}{i.blocked?.length > 0 && <span data-testid="invite-blocked" className="block text-sm text-(--bad)">Blocked: {i.blocked.join(", ")}</span>}</p>
          <p data-testid="invite-link" className="min-w-0 flex-1 rounded-lg bg-muted px-3 py-2 text-sm break-all select-all">{linkOf(i)}</p>
          <div className="flex gap-2">
            <Button data-testid="invite-copy" onClick={() => void navigator.clipboard?.writeText(linkOf(i)).then(() => toast.success("Link copied"), () => toast.error("Could not copy. Press and hold the link."))} className="h-10 px-3"><Copy className="size-4" /> Copy</Button>
            {"share" in navigator && <Button variant="outline" onClick={() => void navigator.share({ text: `${i.name}, join the Travel With Share team. Open this link and sign in with ${i.email}: ${linkOf(i)}` }).catch(() => {})} className="h-10 px-3"><Share2 className="size-4" /> Send</Button>}
            <Button data-testid="invite-cancel" variant="outline" disabled={cancel.isPending} onClick={() => cancel.mutate(i.token)} className="h-10 px-3 text-(--bad)">Cancel</Button>
          </div>
        </li>))}</ul>
    </Card>
  );
}

type Sort = "code" | "name" | "role_name" | "joined_on";
const PAGE = 20;
const date = (d: string | null) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Not set");

function PeopleTable({ people }: { people: Employee[] }) {
  const departments = useDepartments(!!useAdminMe().data?.permissions.includes("departments:view")).data ?? [];
  const [text, setText] = useState("");
  const [place, setPlace] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<{ by: Sort; up: boolean }>({ by: "code", up: true });
  const [page, setPage] = useState(0);
  const names = useMemo(() => new Map(departments.map((d) => [d.id, d.name])), [departments]);
  const rows = useMemo(() => {
    const word = text.trim().toLowerCase();
    return people
      .filter((p) => (!word || [p.name, p.code, p.email, p.title, p.role_name].some((v) => v?.toLowerCase().includes(word))) && (!place || (place === "none" ? !p.department_id : p.department_id === place)) && (!status || (status === "paused") === p.paused))
      .sort((a, b) => (a[sort.by] ?? "").localeCompare(b[sort.by] ?? "", undefined, { numeric: true }) * (sort.up ? 1 : -1));
  }, [people, text, place, status, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages - 1);
  const head = (by: Sort, label: string) => (
    <th scope="col" aria-sort={sort.by === by ? (sort.up ? "ascending" : "descending") : "none"} className="px-4 py-2 text-left font-semibold"><button type="button" onClick={() => setSort({ by, up: sort.by === by ? !sort.up : true })} className="flex min-h-9 items-center gap-1 hover:text-foreground">{label}{sort.by === by && (sort.up ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />)}</button></th>
  );
  return (
    <Card>
      <div className="grid gap-2 p-4 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative"><Search className="absolute top-3.5 left-3 size-4 text-muted-foreground" /><input data-testid="people-search" aria-label="Search employees" placeholder="Name, number, email or job" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} className={cn(FIELD, "pl-9")} /></div>
        {departments.length > 0 && <select aria-label="Department" data-testid="people-department" value={place} onChange={(e) => { setPlace(e.target.value); setPage(0); }} className={cn(FIELD, "sm:w-48")}><option value="">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}<option value="none">No department</option></select>}
        <select aria-label="Status" data-testid="people-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} className={cn(FIELD, "sm:w-36")}><option value="">Any status</option><option value="active">Active</option><option value="paused">Paused</option></select>
      </div>
      {!rows.length ? <Empty title="Nobody found" text="Try another word or filter." /> : (
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted text-muted-foreground"><tr>{head("name", "Name")}{head("code", "Number")}{head("role_name", "Role")}<th scope="col" className="hidden px-4 text-left font-semibold md:table-cell">Department</th><th scope="col" className="hidden px-4 text-left font-semibold lg:table-cell">Reports to</th>{head("joined_on", "Joined")}<th scope="col" className="px-4 text-left font-semibold">Status</th></tr></thead>
            <tbody className="divide-y divide-border">{rows.slice(at * PAGE, (at + 1) * PAGE).map((p) => (
              <tr key={p.user_id} data-testid="employee-row" className="hover:bg-muted/60">
                <td className="px-4 py-3"><Link to={`/admin/people/${encodeURIComponent(p.user_id)}`} className="flex min-w-52 items-center gap-3 rounded-lg"><Avatar name={p.name} /><span className="min-w-0"><b className="block text-base text-foreground">{p.name}</b><span className="block break-all text-muted-foreground">{p.title || p.email || "No email"}</span></span></Link></td>
                <td className="px-4 whitespace-nowrap tabular-nums">{p.code}</td><td className="px-4 whitespace-nowrap">{p.role_name}</td><td className="hidden px-4 md:table-cell">{(p.department_id && names.get(p.department_id)) || "None"}</td><td className="hidden px-4 lg:table-cell">{p.manager?.name ?? "Nobody"}</td><td className="px-4 whitespace-nowrap">{date(p.joined_on)}</td><td className="px-4"><Badge tone={p.paused ? "warn" : "good"}>{p.paused ? "Paused" : "Active"}</Badge></td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground">
        <span data-testid="people-total">{rows.length} {rows.length === 1 ? "person" : "people"}</span>
        {pages > 1 && <span className="flex items-center gap-2"><Button variant="outline" disabled={at === 0} onClick={() => setPage(at - 1)} className="h-9 px-3">Back</Button>Page {at + 1} of {pages}<Button variant="outline" disabled={at + 1 >= pages} onClick={() => setPage(at + 1)} className="h-9 px-3">Next</Button></span>}
      </div>
    </Card>
  );
}

export default function People() {
  const may = useAdminMe().data?.permissions ?? [];
  const q = useEmployees();
  const [adding, setAdding] = useState(false);
  const download = async () => {
    try {
      const url = URL.createObjectURL(new Blob([await apiText("/company/employees.csv")], { type: "text/csv" }));
      Object.assign(document.createElement("a"), { href: url, download: "employees.csv" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.error(errorMessage(e, "Could not download the list"));
    }
  };
  return (
    <AdminPage title="Employees" text="People who work here" needs="employees:view" testId="people-page" actions={
      <>{may.includes("employees:export") && <Button data-testid="people-export" variant="outline" onClick={() => void download()} className="h-10 px-4"><Download className="size-4" /> Download</Button>}
        {may.includes("employees:create") && <Button data-testid="people-add" onClick={() => setAdding(true)} className="h-10 px-4"><UserPlus className="size-4" /> Add employee</Button>}</>}>
      {may.includes("employees:create") && <><InviteForm open={adding} onClose={() => setAdding(false)} /><Invites /></>}
      {q.isError ? <Failed text={errorMessage(q.error, "Could not load employees.")} again={() => void q.refetch()} /> : q.data ? <PeopleTable people={q.data} /> : <Loading />}
    </AdminPage>
  );
}
