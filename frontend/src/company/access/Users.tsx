import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Ban, Copy, Plus, RotateCcw, Search, Trash2, Undo2 } from "lucide-react";
import AccessPage from "@/company/access/AccessPage";
import Matrix from "@/company/access/Matrix";
import { MenuPreview } from "@/company/access/Roles";
import { SCOPES, useAccessUser, useAccessUsers, useCatalog, useDepartments, useOverrides, useSave, type AccessDetail, type Catalog, type Override } from "@/company/api";
import { Avatar, Badge, Card, CardHead, Confirm, Empty, Failed, FIELD, Field, Loading, Modal } from "@/company/ui";
import LogList from "@/company/LogList";
import { Button } from "@/components/ui/button";
import { apiDelete, apiPost, apiPut } from "@/lib/api";
import { errorMessage, formatDeparture, toLocalInputValue } from "@/lib/format";
import { cn } from "@/lib/utils";

const say = (c: Catalog | undefined, p: string) => { const [m, a] = p.split(":"); const mod = c?.modules.find((x) => x.id === m); return mod ? `${mod.name}: ${mod.actions[a]}` : p; };

export function Users() {
  const q = useAccessUsers();
  const [text, setText] = useState("");
  const word = text.trim().toLowerCase();
  const rows = q.data?.filter((u) => !word || [u.name, u.code, u.email, u.role_name].some((v) => v?.toLowerCase().includes(word))) ?? [];
  return (
    <AccessPage>
      {q.isError ? <Failed again={() => void q.refetch()} /> : !q.data ? <Loading /> : (
        <Card>
          <div className="relative p-4"><Search className="absolute top-7.5 left-7 size-4 text-muted-foreground" /><input aria-label="Search people" placeholder="Name, number, email or role" value={text} onChange={(e) => setText(e.target.value)} className={cn(FIELD, "pl-9")} /></div>
          {!rows.length ? <Empty title="Nobody found" /> : (
            <div className="overflow-x-auto border-t border-border"><table className="w-full text-sm">
              <thead className="bg-muted text-left text-muted-foreground"><tr>{["Name", "Number", "Role", "Special access", "Last seen", "Status"].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">{rows.map((u) => (
                <tr key={u.user_id} data-testid="access-row" className="hover:bg-muted/60">
                  <td className="px-4 py-3"><Link to={`/admin/access/users/${encodeURIComponent(u.user_id)}`} className="flex min-w-52 items-center gap-3 rounded-lg"><Avatar name={u.name} /><span className="min-w-0"><b className="block text-base">{u.name}</b><span className="block break-all text-muted-foreground">{u.email ?? "No email"}</span></span></Link></td>
                  <td className="px-4 whitespace-nowrap">{u.code}</td><td className="px-4 whitespace-nowrap">{u.role_name}</td><td className="px-4">{u.special ? <Badge tone="blue">{u.special}</Badge> : "None"}</td><td className="px-4 whitespace-nowrap">{u.last_seen_at ? formatDeparture(u.last_seen_at) : "Not yet"}</td><td className="px-4"><Badge tone={u.paused ? "warn" : "good"}>{u.paused ? "Paused" : "Active"}</Badge></td>
                </tr>))}</tbody></table></div>
          )}
        </Card>
      )}
    </AccessPage>
  );
}

function RuleForm({ user, catalog, onClose }: { user: AccessDetail; catalog: Catalog; onClose: () => void }) {
  const [effect, setEffect] = useState<"allow" | "deny">("allow");
  const [permission, setPermission] = useState("");
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const save = useSave(() => apiPost(`/company/access/users/${encodeURIComponent(user.user_id)}/overrides`, { permission, effect, reason: reason.trim(), expires_at: until ? new Date(until).toISOString() : null }), effect === "allow" ? "Access given" : "Access blocked", onClose);
  const soon = (days: number) => setUntil(toLocalInputValue(new Date(Date.now() + days * 86_400_000)));
  const has = new Set(user.permissions);
  return (
    <Modal open onClose={onClose} title={`Special access for ${user.name}`} text="This is added on top of their role." footer={<><Button variant="outline" onClick={onClose} className="h-10 px-4">Go back</Button><Button type="submit" form="rule" data-testid="rule-save" disabled={save.isPending} className="h-10 px-5">Save</Button></>}>
      <form id="rule" className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div role="radiogroup" aria-label="Allow or block" className="grid grid-cols-2 gap-2">{([["allow", "Allow"], ["deny", "Block"]] as const).map(([v, t]) => <button key={v} type="button" role="radio" aria-checked={effect === v} data-testid={`rule-${v}`} onClick={() => { setEffect(v); setPermission(""); }} className={cn("min-h-11 rounded-lg border-2 font-semibold", effect === v ? "border-primary bg-accent text-accent-foreground" : "border-border")}>{t}</button>)}</div>
        <Field label="What"><select data-testid="rule-permission" required value={permission} onChange={(e) => setPermission(e.target.value)} className={FIELD}><option value="">Choose</option>{catalog.modules.map((m) => { const left = Object.entries(m.actions).filter(([a]) => has.has(`${m.id}:${a}`) !== (effect === "allow")); return left.length > 0 && <optgroup key={m.id} label={m.name}>{left.map(([a, t]) => <option key={a} value={`${m.id}:${a}`}>{t}</option>)}</optgroup>; })}</select></Field>
        <Field label="Ends" help="Leave empty to keep it until you remove it"><input type="datetime-local" data-testid="rule-until" value={until} min={toLocalInputValue(new Date())} onChange={(e) => setUntil(e.target.value)} className={FIELD} /></Field>
        <div className="flex flex-wrap gap-2">{[[1, "1 day"], [7, "1 week"], [30, "30 days"]].map(([d, t]) => <button key={t} type="button" data-testid={`rule-${d}d`} onClick={() => soon(d as number)} className="min-h-9 rounded-full border border-border px-3 text-sm font-semibold hover:border-primary">{t}</button>)}</div>
        <Field label="Reason"><input data-testid="rule-reason" required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD} /></Field>
      </form>
    </Modal>
  );
}

function RuleRow({ o, catalog, who }: { o: Override; catalog?: Catalog; who?: boolean }) {
  const remove = useSave(() => apiDelete(`/company/access/overrides/${o.id}`), "Removed");
  return (
    <li data-testid="rule-row" className="flex items-start gap-3 px-5 py-3">
      <Badge tone={o.effect === "allow" ? "good" : "bad"}>{o.effect === "allow" ? "Allowed" : "Blocked"}</Badge>
      <div className="min-w-0 flex-1">{who && <Link to={`/admin/access/users/${encodeURIComponent(o.user_id)}`} className="font-semibold text-primary hover:underline">{o.name}</Link>}<p className="font-semibold break-words">{say(catalog, o.permission)}</p><p className="text-sm break-words text-muted-foreground">{o.reason}. {o.expires_at ? `Ends ${formatDeparture(o.expires_at)}` : "No end date"}. By {o.given_by}</p></div>
      <button type="button" aria-label={`Remove: ${say(catalog, o.permission)}`} data-testid="rule-remove" disabled={remove.isPending} onClick={() => remove.mutate()} className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-(--bad)"><Trash2 className="size-4" /></button>
    </li>
  );
}

function OtherDepartments({ u }: { u: AccessDetail }) {
  const all = useDepartments().data ?? [];
  const [picked, setPicked] = useState(u.extra_departments);
  const save = useSave(() => apiPut(`/company/access/users/${encodeURIComponent(u.user_id)}/departments`, { department_ids: picked }), "Saved");
  const same = [...picked].sort().join() === [...u.extra_departments].sort().join();
  if (u.scope === "company") return null;
  return (
    <Card><CardHead title="Other departments" text="Employee records they may also see. Works only with permission to see employees." />
      <div className="space-y-1 px-5 pb-4">{all.map((d) => <label key={d.id} className="flex min-h-10 items-center gap-3"><input type="checkbox" checked={picked.includes(d.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, d.id] : picked.filter((x) => x !== d.id))} className="size-5 accent-(--primary)" />{d.name}</label>)}<Button data-testid="extra-save" disabled={same || save.isPending} onClick={() => save.mutate()} className="mt-2 h-10 px-4">Save</Button></div>
    </Card>
  );
}

function Detail({ u, catalog }: { u: AccessDetail; catalog: Catalog }) {
  const [open, setOpen] = useState<"rule" | "pause" | "reset" | null>(null);
  const [reason, setReason] = useState("");
  const path = `/company/access/users/${encodeURIComponent(u.user_id)}`;
  const done = () => { setOpen(null); setReason(""); };
  const pause = useSave(() => apiPost(`${path}/pause`, { reason: reason.trim() }), "Account paused", done);
  const resume = useSave(() => apiPost(`${path}/resume`), "Account is open again");
  const reset = useSave(() => apiPost(`${path}/reset`), "Back to what the role gives", done);
  const ceo = u.role === "owner";
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[2fr_1fr]">
      <div className="space-y-4">
        <Card>
          <div className="flex flex-wrap items-center gap-4 p-5"><Avatar name={u.name} className="size-14 text-lg" /><div className="min-w-0 flex-1"><b data-testid="access-name" className="block font-heading text-xl break-words">{u.name}</b><span className="text-muted-foreground">{u.role_name}, sees {SCOPES[u.scope].toLowerCase()}</span></div><Badge tone={u.paused ? "warn" : "good"}>{u.paused ? "Paused" : "Active"}</Badge></div>
          {ceo ? <p className="border-t border-border p-5 text-muted-foreground">The CEO can do everything. This cannot be changed here.</p> : (
            <div className="flex flex-wrap gap-2 border-t border-border p-5">
              <Button data-testid="rule-add" onClick={() => setOpen("rule")} className="h-10 px-4"><Plus className="size-4" /> Special access</Button>
              <Button variant="outline" nativeButton={false} render={<Link to={`/admin/people/${encodeURIComponent(u.user_id)}`} />} className="h-10 px-4">Change role</Button>
              {(u.special > 0 || u.extra_departments.length > 0) && <Button variant="outline" data-testid="access-reset" onClick={() => setOpen("reset")} className="h-10 px-4"><RotateCcw className="size-4" /> Reset access</Button>}
              {u.paused ? <Button variant="outline" data-testid="access-resume" disabled={resume.isPending} onClick={() => resume.mutate()} className="h-10 px-4"><Undo2 className="size-4" /> Open account again</Button> : <Button variant="outline" data-testid="access-pause" onClick={() => setOpen("pause")} className="h-10 px-4 text-(--bad)"><Ban className="size-4" /> Pause account</Button>}
            </div>
          )}
        </Card>
        {!ceo && <Card><CardHead title="Special access" text="Only for this person, on top of the role" /><ul className="divide-y divide-border border-t border-border">{u.overrides.map((o) => <RuleRow key={o.id} o={o} catalog={catalog} />)}{!u.overrides.length && <li className="px-5 py-6 text-center text-muted-foreground">None. They have exactly what the role gives.</li>}</ul></Card>}
        <Card><CardHead title="What they can do now" text={u.paused ? "Nothing while the account is paused" : "Role and special access together. This is only a preview."} /><div className="border-t border-border"><Matrix catalog={catalog} value={new Set(u.permissions)} /></div></Card>
      </div>
      <div className="space-y-4">
        <Card><CardHead title="Their menu" text="What they see. You are not signed in as them." /><div className="px-5 pb-5">{u.paused ? <p className="text-muted-foreground">Nothing while paused.</p> : <MenuPreview permissions={u.permissions} role={u.role} />}</div></Card>
        {!ceo && <OtherDepartments key={u.extra_departments.join()} u={u} />}
      </div>
      <div className="xl:col-span-2"><h2 className="mb-2 font-heading text-base font-bold">Access history</h2><LogList path={`/company/access/history?user_id=${encodeURIComponent(u.user_id)}`} /></div>
      {open === "rule" && <RuleForm user={u} catalog={catalog} onClose={done} />}
      <Confirm open={open === "pause"} title={`Pause ${u.name}?`} text="They cannot open the portal from this moment. Their record stays, and you can open it again." yes="Yes, pause" danger busy={pause.isPending || reason.trim().length < 3} onYes={() => pause.mutate()} onClose={done}><Field label="Reason, the person will read it"><input data-testid="pause-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD} /></Field></Confirm>
      <Confirm open={open === "reset"} title={`Reset access for ${u.name}?`} text="All special access and other departments are removed. Only the role stays." yes="Yes, reset" danger busy={reset.isPending} onYes={() => reset.mutate()} onClose={done} />
    </div>
  );
}

export function UserAccess() {
  const { id = "" } = useParams();
  const q = useAccessUser(id), catalog = useCatalog();
  return <AccessPage>{q.isError || catalog.isError ? <Failed text={errorMessage(q.error, "Could not load this person.")} again={() => { void q.refetch(); void catalog.refetch(); }} /> : q.data && catalog.data ? <Detail key={id} u={q.data} catalog={catalog.data} /> : <Loading />}</AccessPage>;
}

export function Special() {
  const q = useOverrides(), catalog = useCatalog().data;
  return (
    <AccessPage>
      {q.isError ? <Failed again={() => void q.refetch()} /> : !q.data ? <Loading /> : (
        <Card><CardHead title="People with special access" text="Temporary access ends by itself and then leaves this list. To add one, open the person first." />
          {q.data.length ? <ul className="divide-y divide-border border-t border-border">{q.data.map((o) => <RuleRow key={o.id} o={o} catalog={catalog} who />)}</ul> : <Empty title="Nobody has special access" text="Everyone has exactly what their role gives." />}</Card>
      )}
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><Copy className="size-4" /> If many people need the same thing, change their role instead.</p>
    </AccessPage>
  );
}

export function AccessHistory() {
  return <AccessPage><LogList path="/company/access/history" /></AccessPage>;
}
