import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Link2, Share2, UserPlus } from "lucide-react";
import { AdminPage } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CARD, ROLES, useAdminMe, type AdminRole, type Invite, type Member } from "@/lib/admin";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

const linkOf = (i: Invite) => `${window.location.origin}/support/join/${i.token}`;
type NewRole = Exclude<AdminRole, "owner">;

function InviteCard({ i, onCancel, busy }: { i: Invite; onCancel: () => void; busy: boolean }) {
  const url = linkOf(i);
  const copy = () => navigator.clipboard?.writeText(url).then(() => toast.success("Link copied"), () => toast.error("Could not copy. Press and hold the link."));
  const share = () => void navigator.share({ text: `${i.name}, join the Travel With Share team. Open this link and sign in with ${i.email}: ${url}` }).catch(() => {});
  return (
    <div data-testid="invite" className="space-y-3 p-4">
      <p><b className="text-white">{i.name}</b> <span className="text-sm text-slate-300">{ROLES[i.role].title}</span><span className="block text-sm break-all text-slate-300">{i.email}</span></p>
      <p data-testid="invite-link" className="rounded-xl bg-slate-900 p-3 text-sm break-all text-sky-200 select-all">{url}</p>
      <div className="flex flex-wrap gap-2">
        <Button data-testid="invite-copy" onClick={() => void copy()} className="h-11 bg-sky-600 text-white hover:bg-sky-500"><Copy className="size-4" /> Copy link</Button>
        {"share" in navigator && <Button variant="outline" onClick={share} className="h-11 border-slate-600"><Share2 className="size-4" /> Send</Button>}
        <Button data-testid="invite-cancel" variant="outline" disabled={busy} onClick={onCancel} className="h-11 border-rose-500/60 text-rose-200">Cancel link</Button>
      </div>
      <p className="text-sm text-slate-400">Works once, until {formatDeparture(i.expires_at)}, and only for this email.</p>
    </div>
  );
}

/** The form for a new employee, and links that nobody has used yet. */
function Invites({ adding }: { adding: boolean }) {
  const qc = useQueryClient();
  const role = useAdminMe().data?.role;
  const invites = useQuery({ queryKey: ["admin", "invites"], queryFn: () => apiGet<Invite[]>("/admin/invites") });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [work, setWork] = useState<NewRole>("support");
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin"] });
  const fail = (e: unknown) => void toast.error(errorMessage(e, "Check the name and email"));
  const create = useMutation({ mutationFn: () => apiPost<Invite>("/admin/invites", { name: name.trim(), email: email.trim(), role: work }), onSuccess: () => { setName(""); setEmail(""); toast.success("Link is ready. Copy it and send it."); refresh(); }, onError: fail });
  const cancel = useMutation({ mutationFn: (token: string) => apiDelete(`/admin/invites/${token}`), onSuccess: refresh, onError: fail });
  const roles: NewRole[] = ["support", "checker", "operations", "hr", ...(role === "owner" ? (["admin"] as const) : [])];
  if (!adding && !invites.data?.length && !invites.isError) return null;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {adding && <form className={cn(CARD, "space-y-3 p-4")} onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <h2 className="font-heading text-lg font-bold text-white">Add an employee</h2>
        <Input data-testid="team-name" required minLength={2} maxLength={60} aria-label="Employee name" placeholder="Employee name" value={name} onChange={(e) => setName(e.target.value)} className="h-12 border-slate-600 bg-slate-900 text-base" />
        <Input data-testid="team-email" type="email" required aria-label="Employee email" placeholder="Employee email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 border-slate-600 bg-slate-900 text-base" />
        <div className="space-y-2">
          {roles.map((r) => (
            <button key={r} type="button" data-testid={`team-role-${r}`} aria-pressed={work === r} onClick={() => setWork(r)} className={cn("block w-full rounded-xl border-2 p-3 text-left", work === r ? "border-sky-400 bg-sky-500/10" : "border-slate-700")}>
              <b className="block text-white">{ROLES[r].title}</b><span className="block text-sm text-slate-300">{ROLES[r].text}</span>
            </button>
          ))}
        </div>
        <Button type="submit" data-testid="team-create" disabled={create.isPending || name.trim().length < 2 || !email.trim()} className="h-12 w-full bg-sky-600 text-base text-white hover:bg-sky-500"><Link2 className="size-5" /> Create login link</Button>
      </form>}
      <div className="space-y-4">
        {invites.isError && <p className="text-sm text-rose-300">Could not load the links. Refresh the page.</p>}
        {!!invites.data?.length && (
          <section className="space-y-2">
            <h2 className="font-heading text-lg font-bold text-white">Links not used yet</h2>
            <div className={cn(CARD, "divide-y divide-slate-800")}>{invites.data.map((i) => <InviteCard key={i.token} i={i} busy={cancel.isPending} onCancel={() => cancel.mutate(i.token)} />)}</div>
          </section>
        )}
      </div>
    </div>
  );
}

const TEAMS: [AdminRole, string][] = [["support", "Support"], ["checker", "Documents"], ["operations", "Rides and trucks"], ["hr", "HR"]];
const COLOR: Record<AdminRole, string> = { owner: "bg-sky-600", admin: "bg-emerald-700", support: "bg-sky-700", checker: "bg-amber-700", operations: "bg-emerald-700", hr: "bg-rose-700" };

function Person({ m, open, onOpen }: { m: Member; open: boolean; onOpen?: () => void }) {
  const body = (
    <>
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-full font-heading text-lg font-bold text-white", COLOR[m.role])}>{m.name[0]?.toUpperCase()}</span>
      <span className="min-w-0"><b className="block break-words text-white">{m.name}</b><span className="block text-sm text-slate-300">{ROLES[m.role].title}{m.lead && " lead"}</span></span>
    </>
  );
  const box = cn(CARD, "flex w-full items-center gap-3 px-4 py-3 text-left", m.role === "owner" && "border-2 border-sky-400", open && "border-sky-400");
  return onOpen ? <button type="button" data-testid="team-member" aria-expanded={open} onClick={onOpen} className={cn(box, "hover:border-slate-500")}>{body}</button> : <div data-testid="team-member" className={box}>{body}</div>;
}

const Stem = () => <span aria-hidden className="mx-auto block h-6 w-px bg-slate-500" />;

/** CEO, then admins, then each team with its lead on top. */
function People() {
  const qc = useQueryClient();
  const role = useAdminMe().data?.role;
  const q = useQuery({ queryKey: ["admin", "team"], queryFn: () => apiGet<Member[]>("/admin/team") });
  const [openId, setOpenId] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const done = (text: string) => {
    toast.success(text);
    setSure(false);
    void qc.invalidateQueries({ queryKey: ["admin"] });
  };
  const fail = (e: unknown) => void toast.error(errorMessage(e));
  const remove = useMutation({ mutationFn: (id: string) => apiDelete(`/admin/team/${encodeURIComponent(id)}`), onSuccess: () => { setOpenId(null); done("Removed from the company"); }, onError: fail });
  const lead = useMutation({ mutationFn: (m: Member) => apiPost(`/admin/team/${encodeURIComponent(m.user_id)}/lead`, { lead: !m.lead }), onSuccess: () => done("Saved"), onError: fail });
  if (q.isError) return <p className="text-sm text-rose-300">{errorMessage(q.error, "Could not load the team")}</p>;
  if (!q.data) return <div className="h-40 animate-pulse rounded-2xl bg-slate-900" />;
  const of = (r: AdminRole) => q.data.filter((m) => m.role === r);
  const canManage = (m: Member) => m.role !== "owner" && (role === "owner" || (role === "admin" && m.role !== "admin"));
  const card = (m: Member) => {
    const open = openId === m.user_id;
    return (
      <div key={m.user_id} className="w-full space-y-2">
        <Person m={m} open={open} onOpen={canManage(m) ? () => { setOpenId(open ? null : m.user_id); setSure(false); } : undefined} />
        {open && (
          <div data-testid="person-menu" className="space-y-2 rounded-2xl border border-slate-700 bg-slate-900 p-3">
            <p className="text-sm break-all text-slate-300">{m.email ?? "No email"}</p>
            {m.role !== "admin" && <Button data-testid="team-lead" variant="outline" disabled={lead.isPending} onClick={() => lead.mutate(m)} className="h-11 w-full border-slate-600">{m.lead ? "No longer lead" : "Make team lead"}</Button>}
            <Button data-testid="team-remove" variant="outline" disabled={remove.isPending} onClick={() => (sure ? remove.mutate(m.user_id) : setSure(true))} className="h-11 w-full border-rose-500/60 text-rose-200">{sure ? "Yes, remove" : "Remove"}</Button>
          </div>
        )}
      </div>
    );
  };
  return (
    <section aria-label="Company levels" data-testid="people-tree">
      <div className="mx-auto max-w-xs space-y-2">{of("owner").map(card)}</div>
      <Stem />
      {of("admin").length > 0 && <><div className="mx-auto max-w-xs space-y-2">{of("admin").map(card)}</div><Stem /></>}
      <div className="grid gap-x-3 gap-y-6 border-t border-slate-500 pt-4 sm:grid-cols-2 xl:grid-cols-4">
        {TEAMS.map(([r, title]) => (
          <div key={r} data-testid={`team-${r}`} className="space-y-2">
            <h2 className="text-center font-heading text-lg font-bold text-white">{title}</h2>
            {of(r).map(card)}
            {!of(r).length && <p className="rounded-2xl border border-dashed border-slate-700 px-4 py-5 text-center text-sm text-slate-400">Nobody yet</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

function PeoplePage() {
  const role = useAdminMe().data?.role;
  const manages = role === "owner" || role === "admin";
  const [adding, setAdding] = useState(false);
  return (
    <>
      {manages && <Button data-testid="people-add" onClick={() => setAdding(!adding)} aria-expanded={adding} className="h-12 w-full bg-sky-600 px-5 text-base text-white hover:bg-sky-500 md:w-auto"><UserPlus className="size-5" /> {adding ? "Close" : "Add an employee"}</Button>}
      {manages && <Invites adding={adding} />}
      <People />
    </>
  );
}

export function Team() {
  return <AdminPage title="Our people" roles={["admin", "hr"]} testId="team-page"><PeoplePage /></AdminPage>;
}

function LogList() {
  const q = useQuery({ queryKey: ["admin", "log"], queryFn: () => apiGet<{ id: string; actor: string; action: string; created_at: string }[]>("/admin/log") });
  return (
    <>
      {q.isError && <p className="text-sm text-rose-300">{errorMessage(q.error, "Could not load")}</p>}
      {q.data?.length === 0 && <p className={cn(CARD, "p-4 text-sm text-slate-200")}>Nothing yet.</p>}
      {q.data?.map((l) => (
        <div key={l.id} data-testid="log-row" className={cn(CARD, "p-4")}><p className="break-words text-white">{l.action}</p><p className="text-sm break-all text-slate-400">{l.actor}, {formatDeparture(l.created_at)}</p></div>
      ))}
    </>
  );
}

export function AdminLog() {
  return <AdminPage title="Who did what" roles={[]} testId="log-page"><LogList /></AdminPage>;
}
