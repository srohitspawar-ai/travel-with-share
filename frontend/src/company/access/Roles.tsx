import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Copy, Eye, Plus, RotateCcw, Trash2 } from "lucide-react";
import AccessPage from "@/company/access/AccessPage";
import Matrix, { word } from "@/company/access/Matrix";
import { LEVELS, SCOPES, useCatalog, useDepartments, useRoles, useSave, type Catalog, type Role, type RoleSave, type Scope } from "@/company/api";
import { pagesFor } from "@/company/nav";
import { Badge, Card, Confirm, Failed, FIELD, Field, Loading, Modal } from "@/company/ui";
import { Button } from "@/components/ui/button";
import { apiDelete, apiPost, apiPut } from "@/lib/api";
import { cn } from "@/lib/utils";

const NEW: RoleSave = { name: "", description: "", department_id: null, level: 8, scope: "own", permissions: [], active: true };
const label = (c: Catalog, p: string) => { const [m, a] = p.split(":"); const mod = c.modules.find((x) => x.id === m); return `${mod?.name ?? m}: ${mod?.actions[a] ?? word(a)}`; };

function Editor({ role, roles, catalog }: { role?: Role; roles: Role[]; catalog: Catalog }) {
  const navigate = useNavigate();
  const departments = useDepartments().data ?? [];
  const start: RoleSave = role ?? NEW;
  const [f, setF] = useState<RoleSave>({ name: start.name, description: start.description, department_id: start.department_id, level: start.level, scope: start.scope, permissions: start.permissions, active: start.active });
  const [ask, setAsk] = useState<"save" | "remove" | "preview" | null>(null);
  const value = useMemo(() => new Set(f.permissions), [f.permissions]);
  const old = new Set(start.permissions);
  const gave = f.permissions.filter((p) => !old.has(p)), took = start.permissions.filter((p) => !value.has(p));
  const changed = JSON.stringify({ ...f, permissions: [...f.permissions].sort() }) !== JSON.stringify({ name: start.name, description: start.description, department_id: start.department_id, level: start.level, scope: start.scope, permissions: [...start.permissions].sort(), active: start.active });
  const save = useSave(() => (role ? apiPut(`/company/access/roles/${role.id}`, { ...f, name: f.name.trim() }) : apiPost<{ id: string }>("/company/access/roles", { ...f, name: f.name.trim() })), role ? "Role saved" : "Role made", (r) => { setAsk(null); if (!role) navigate(`/admin/access/roles/${(r as { id: string }).id}`); });
  const remove = useSave(() => apiDelete(`/company/access/roles/${role!.id}`), role?.custom ? "Role deleted" : "Role is back to how it started", () => { setAsk(null); navigate("/admin/access/roles"); });
  const sensitive = [...gave, ...took].filter((p) => catalog.sensitive.includes(p));
  const submit = () => (sensitive.length || (role?.people && (gave.length || took.length || f.scope !== start.scope)) ? setAsk("save") : save.mutate());
  return (
    <Card data-testid="role-editor">
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-4">
          <h2 className="mr-auto font-heading text-lg font-bold break-words">{role ? role.name : "New role"}</h2>
          <Button type="button" variant="outline" data-testid="role-preview" onClick={() => setAsk("preview")} className="h-10 px-3"><Eye className="size-4" /> Preview</Button>
          {role && (role.custom || role.changed) && <Button type="button" variant="outline" data-testid="role-remove" onClick={() => setAsk("remove")} className="h-10 px-3 text-(--bad)">{role.custom ? <><Trash2 className="size-4" /> Delete</> : <><RotateCcw className="size-4" /> Reset</>}</Button>}
          <Button type="submit" data-testid="role-save" disabled={!changed || save.isPending || f.name.trim().length < 2} className="h-10 px-5">Save</Button>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Role name"><input data-testid="role-name" required minLength={2} maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={FIELD} /></Field>
          <Field label="What this role is for"><input maxLength={200} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={FIELD} /></Field>
          <Field label="Whose employee records they see" help="Only counts when Employees is allowed below"><select data-testid="role-scope" value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value as Scope })} className={FIELD}>{Object.entries(SCOPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Level" help="A person can only manage people on a lower level"><select value={f.level} onChange={(e) => setF({ ...f, level: Number(e.target.value) })} className={FIELD}>{LEVELS.map((l, i) => i > 0 && <option key={l} value={i}>{i}. {l}</option>)}</select></Field>
          <Field label="Department"><select value={f.department_id ?? ""} onChange={(e) => setF({ ...f, department_id: e.target.value || null })} className={FIELD}><option value="">Any department</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
          <Field label="Copy permissions from"><select data-testid="role-copy" value="" onChange={(e) => { const from = roles.find((r) => r.id === e.target.value); if (from) setF({ ...f, permissions: from.permissions, scope: from.scope }); }} className={FIELD}><option value="">Choose a role</option>{roles.filter((r) => r.id !== role?.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} className="size-5 accent-(--primary)" /> This role can be used</label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border bg-muted px-5 py-3"><h3 className="font-heading font-bold">What this role can do</h3>{(gave.length > 0 || took.length > 0) && <button type="button" data-testid="role-undo" onClick={() => setF({ ...f, permissions: start.permissions })} className="min-h-9 text-sm font-semibold text-primary hover:underline">Undo {gave.length + took.length} {gave.length + took.length === 1 ? "change" : "changes"}</button>}</div>
        <Matrix catalog={catalog} value={value} onChange={(v) => setF({ ...f, permissions: [...v] })} />
      </form>
      <Confirm open={ask === "save"} title="Save this change?" text={role?.people ? `${role.people} ${role.people === 1 ? "person has" : "people have"} this role. It changes for them at once.` : "This gives access to sensitive information."} yes="Yes, save" busy={save.isPending} onYes={() => save.mutate()} onClose={() => setAsk(null)}>
        <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">{gave.map((p) => <li key={p}><b className="text-(--good)">Can now</b> {label(catalog, p)}</li>)}{took.map((p) => <li key={p}><b className="text-(--bad)">No longer</b> {label(catalog, p)}</li>)}{f.scope !== start.scope && <li><b>Sees</b> {SCOPES[f.scope].toLowerCase()}</li>}</ul>
      </Confirm>
      <Confirm open={ask === "remove"} title={role?.custom ? `Delete ${role.name}?` : `Reset ${role?.name}?`} text={role?.custom ? "This cannot be undone." : "It goes back to the permissions it started with."} yes={role?.custom ? "Yes, delete" : "Yes, reset"} danger busy={remove.isPending} onYes={() => remove.mutate()} onClose={() => setAsk(null)} />
      <Modal open={ask === "preview"} onClose={() => setAsk(null)} title={`Menu for ${f.name.trim() || "this role"}`} text="What a person with this role would see, with the changes you have made here." footer={<Button onClick={() => setAsk(null)} className="h-10 px-4">Close</Button>}><MenuPreview permissions={f.permissions} /></Modal>
    </Card>
  );
}

export function MenuPreview({ permissions, role }: { permissions: string[]; role?: string }) {
  return <ul data-testid="menu-preview" className="space-y-1 rounded-xl bg-(--rail) p-3 text-(--rail-text)">{pagesFor(permissions, role).map(({ id, title, icon: Icon }) => <li key={id} className="flex min-h-10 items-center gap-3 px-2"><Icon className="size-5" />{title}</li>)}</ul>;
}

export default function Roles() {
  const { id } = useParams();
  const navigate = useNavigate();
  const roles = useRoles(), catalog = useCatalog();
  const [text, setText] = useState("");
  const list = roles.data?.filter((r) => r.name.toLowerCase().includes(text.trim().toLowerCase())) ?? [];
  const chosen = roles.data?.find((r) => r.id === id);
  if (roles.isError || catalog.isError) return <AccessPage><Failed again={() => { void roles.refetch(); void catalog.refetch(); }} /></AccessPage>;
  if (!roles.data || !catalog.data) return <AccessPage><Loading /></AccessPage>;
  const item = "flex w-full min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left";
  return (
    <AccessPage actions={<Button data-testid="role-new" onClick={() => navigate("/admin/access/roles/new")} className="h-10 px-4"><Plus className="size-4" /> New role</Button>}>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[18rem_1fr]">
        <Card className={cn("p-3", id && "hidden lg:block")}>
          <input aria-label="Search roles" placeholder="Search roles" value={text} onChange={(e) => setText(e.target.value)} className={cn(FIELD, "mb-2")} />
          <ul className="space-y-0.5 lg:max-h-[70svh] lg:overflow-y-auto">{list.map((r) => <li key={r.id}><button type="button" data-testid={`role-${r.id}`} aria-current={r.id === id} onClick={() => navigate(`/admin/access/roles/${r.id}`)} className={cn(item, r.id === id ? "bg-accent font-semibold text-accent-foreground" : "hover:bg-muted")}><span className="min-w-0 break-words">{r.name}{!r.active && <span className="text-muted-foreground"> (off)</span>}</span><span className="shrink-0 text-sm text-muted-foreground tabular-nums">{r.people || ""}</span></button></li>)}</ul>
        </Card>
        {id && <button type="button" onClick={() => navigate("/admin/access/roles")} className="min-h-10 justify-self-start text-sm font-semibold text-primary lg:hidden">All roles</button>}
        {id === "new" ? <Editor key="new" roles={roles.data} catalog={catalog.data} /> : chosen ? <Editor key={`${chosen.id}${JSON.stringify(chosen.permissions)}${chosen.scope}${chosen.changed}`} role={chosen} roles={roles.data} catalog={catalog.data} />
          : <Card className="hidden p-10 text-center lg:block"><Copy className="mx-auto mb-3 size-8 text-muted-foreground" /><p className="font-semibold">Choose a role to see what it can do</p><p className="text-sm text-muted-foreground">The number beside a role is how many people have it. <Badge tone="blue">CEO</Badge> can always do everything and is not on this list.</p></Card>}
      </div>
    </AccessPage>
  );
}
