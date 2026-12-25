import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Link2, Share2 } from "lucide-react";
import { AdminPage } from "@/components/AdminShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CARD, ROLES, useAdminMe, type Invite, type Member } from "@/lib/admin";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { cn } from "@/lib/utils";

const linkOf = (i: Invite) => `${window.location.origin}/support/join/${i.token}`;
type NewRole = "admin" | "support" | "checker";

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

function TeamList() {
  const qc = useQueryClient();
  const role = useAdminMe().data?.role;
  const team = useQuery({ queryKey: ["admin", "team"], queryFn: () => apiGet<Member[]>("/admin/team") });
  const invites = useQuery({ queryKey: ["admin", "invites"], queryFn: () => apiGet<Invite[]>("/admin/invites") });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [work, setWork] = useState<NewRole>("support");
  const [removing, setRemoving] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin"] });
  const fail = (e: unknown) => void toast.error(errorMessage(e, "Check the name and email"));
  const create = useMutation({ mutationFn: () => apiPost<Invite>("/admin/invites", { name: name.trim(), email: email.trim(), role: work }), onSuccess: () => { setName(""); setEmail(""); toast.success("Link is ready. Copy it and send it."); refresh(); }, onError: fail });
  const cancel = useMutation({ mutationFn: (token: string) => apiDelete(`/admin/invites/${token}`), onSuccess: refresh, onError: fail });
  const remove = useMutation({ mutationFn: (id: string) => apiDelete(`/admin/team/${encodeURIComponent(id)}`), onSuccess: () => { setRemoving(null); toast.success("Removed from the team"); refresh(); }, onError: fail });
  const roles: NewRole[] = role === "owner" ? ["support", "checker", "admin"] : ["support", "checker"];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <form className={cn(CARD, "space-y-3 p-4")} onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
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
      </form>
      <div className="space-y-4">
        {(team.isError || invites.isError) && <p className="text-sm text-rose-300">Could not load the team. Refresh the page.</p>}
        {!!invites.data?.length && (
          <section className="space-y-2">
            <h2 className="font-heading text-lg font-bold text-white">Links not used yet</h2>
            <div className={cn(CARD, "divide-y divide-slate-800")}>{invites.data.map((i) => <InviteCard key={i.token} i={i} busy={cancel.isPending} onCancel={() => cancel.mutate(i.token)} />)}</div>
          </section>
        )}
        <h2 className="font-heading text-lg font-bold text-white">Team</h2>
        <section className={cn(CARD, "divide-y divide-slate-800")}>
          {team.data?.map((m) => (
            <div key={m.user_id} data-testid="team-member" className="flex min-h-16 items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1"><b className="block text-white">{m.name}</b>{m.email && <span className="block text-sm break-all text-slate-300">{m.email}</span>}<span className="block text-sm text-slate-400">{ROLES[m.role].title}</span></span>
              {m.role !== "owner" && (role === "owner" || m.role !== "admin") && <Button data-testid="team-remove" variant="outline" disabled={remove.isPending} onClick={() => (removing === m.user_id ? remove.mutate(m.user_id) : setRemoving(m.user_id))} className="h-11 border-rose-500/60 text-rose-200">{removing === m.user_id ? "Yes, remove" : "Remove"}</Button>}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

export function Team() {
  return <AdminPage title="My team" roles={["admin"]} testId="team-page"><TeamList /></AdminPage>;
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
