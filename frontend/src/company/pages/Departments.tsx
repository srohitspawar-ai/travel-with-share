import { useState } from "react";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { useDepartments, useEmployees, useSave, type Department, type Employee, type Team } from "@/company/api";
import { Badge, Card, Confirm, Empty, Failed, FIELD, Field, Loading, Modal } from "@/company/ui";
import { Button } from "@/components/ui/button";
import { useAdminMe } from "@/company/admin";
import { apiDelete, apiPost, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";

/** What the small form is changing: a department, or a team inside one. */
type Editing = { kind: "department"; d?: Department } | { kind: "team"; d: Department; t?: Team };

function EditModal({ e, people, onClose }: { e: Editing; people: Employee[]; onClose: () => void }) {
  const team = e.kind === "team";
  const old = team ? e.t : e.d;
  const [name, setName] = useState(old?.name ?? "");
  const [who, setWho] = useState((team ? e.t?.lead_id : e.d?.head_id) ?? "");
  const save = useSave(() => {
    if (team) return e.t ? apiPut(`/company/teams/${e.t.id}`, { name: name.trim(), lead_id: who || null }) : apiPost(`/company/departments/${e.d.id}/teams`, { name: name.trim(), lead_id: who || null });
    return e.d ? apiPut(`/company/departments/${e.d.id}`, { name: name.trim(), head_id: who || null }) : apiPost("/company/departments", { name: name.trim(), head_id: who || null });
  }, "Saved", onClose);
  return (
    <Modal open onClose={onClose} title={`${old ? "Change" : "Add"} ${team ? "team" : "department"}`} text={team && !old ? `In ${e.d.name}` : undefined} footer={<><Button variant="outline" onClick={onClose} className="h-10 px-4">Go back</Button><Button type="submit" form="place" data-testid="place-save" disabled={save.isPending} className="h-10 px-5">Save</Button></>}>
      <form id="place" className="space-y-4" onSubmit={(x) => { x.preventDefault(); save.mutate(); }}>
        <Field label="Name"><input data-testid="place-name" required minLength={2} maxLength={60} value={name} onChange={(x) => setName(x.target.value)} className={FIELD} /></Field>
        <Field label={team ? "Team leader" : "Department head"}><select data-testid="place-who" value={who} onChange={(x) => setWho(x.target.value)} className={FIELD}><option value="">Nobody yet</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}, {p.role_name}</option>)}</select></Field>
      </form>
    </Modal>
  );
}

function List({ manage, onEdit }: { manage: boolean; onEdit: (e: Editing) => void }) {
  const q = useDepartments();
  const people = useEmployees().data ?? [];
  const [removing, setRemoving] = useState<{ path: string; name: string; team: boolean } | null>(null);
  const remove = useSave((path: string) => apiDelete(path), "Removed", () => setRemoving(null));
  const nameOf = (id: string | null) => people.find((p) => p.user_id === id)?.name;
  if (q.isError) return <Failed text={errorMessage(q.error, "Could not load departments.")} again={() => void q.refetch()} />;
  if (!q.data) return <Loading />;
  if (!q.data.length) return <Card><Empty title="No departments yet" text="Add the first one with the button above." /></Card>;
  const tool = "flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground";
  return (
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      {q.data.map((d) => (
        <Card key={d.id} data-testid="department">
          <div className="flex items-start gap-3 p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"><Building2 className="size-5" /></span>
            <div className="min-w-0 flex-1"><h2 className="font-heading text-lg font-bold break-words">{d.name}</h2><p className="text-sm text-muted-foreground">Head: <b className="text-foreground">{nameOf(d.head_id) ?? "nobody yet"}</b></p></div>
            <Badge>{d.people} {d.people === 1 ? "person" : "people"}</Badge>
          </div>
          <ul className="divide-y divide-border border-y border-border">
            {d.teams.map((t) => (
              <li key={t.id} data-testid="team" className="flex min-h-13 items-center gap-1 pr-2 pl-4"><span className="min-w-0 flex-1 py-2"><b className="block break-words">{t.name}</b><span className="block text-sm text-muted-foreground">Leader: {nameOf(t.lead_id) ?? "nobody yet"}</span></span>
                {manage && <><button type="button" aria-label={`Change team ${t.name}`} onClick={() => onEdit({ kind: "team", d, t })} className={tool}><Pencil className="size-4" /></button><button type="button" aria-label={`Remove team ${t.name}`} onClick={() => setRemoving({ path: `/company/teams/${t.id}`, name: t.name, team: true })} className={tool}><Trash2 className="size-4" /></button></>}</li>))}
            {!d.teams.length && <li className="px-4 py-3 text-sm text-muted-foreground">No teams.</li>}
          </ul>
          {manage && (
            <div className="flex flex-wrap gap-1 p-2"><Button variant="ghost" data-testid="team-add" onClick={() => onEdit({ kind: "team", d })} className="h-10 px-3"><Plus className="size-4" /> Team</Button><Button variant="ghost" data-testid="department-edit" onClick={() => onEdit({ kind: "department", d })} className="h-10 px-3"><Pencil className="size-4" /> Change</Button><Button variant="ghost" data-testid="department-remove" onClick={() => setRemoving({ path: `/company/departments/${d.id}`, name: d.name, team: false })} className="ml-auto h-10 px-3 text-(--bad)"><Trash2 className="size-4" /> Remove</Button></div>
          )}
        </Card>
      ))}
      <Confirm open={!!removing} title={`Remove ${removing?.name ?? ""}?`} text={removing?.team ? "The people stay in the department." : "Its teams are removed too. People must be moved out first."} yes="Yes, remove" danger busy={remove.isPending} onYes={() => removing && remove.mutate(removing.path)} onClose={() => setRemoving(null)} />
    </div>
  );
}

export default function Departments() {
  const manage = !!useAdminMe().data?.permissions.includes("departments:manage");
  const people = useEmployees().data ?? [];
  const [editing, setEditing] = useState<Editing | null>(null);
  return (
    <AdminPage title="Departments" text="Departments, their heads and teams" needs="departments:view" testId="departments-page" actions={manage && <Button data-testid="department-add" onClick={() => setEditing({ kind: "department" })} className="h-10 px-4"><Plus className="size-4" /> Add department</Button>}>
      <List manage={manage} onEdit={setEditing} />
      {editing && <EditModal e={editing} people={people} onClose={() => setEditing(null)} />}
    </AdminPage>
  );
}
