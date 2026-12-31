import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { Bug, Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { useMe, useSave, type Person } from "@/company/api";
import { Avatar, Badge, Card, Confirm, Empty, Failed, FIELD, Field, Loading, Modal, Tabs } from "@/company/ui";
import { count, dayWord, STATE_IDS, STATES, useMove, useProject, useProjects, type ProjectDetail, type ProjectRow, type State, type TaskRow } from "@/company/projects";
import TaskForm, { Due, KindBadge, MoveSelect, PersonSmall, Progress, TaskLine, type Asked } from "@/company/work/tasks";
import { useColleagues } from "@/company/work";
import { Button } from "@/components/ui/button";
import { useAdminMe } from "@/company/admin";
import { apiDelete, apiPost, apiPut } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

function ProjectForm({ old, onClose }: { old?: ProjectDetail; onClose: () => void }) {
  const navigate = useNavigate();
  const me = useMe().data, others = useColleagues().data;
  const [d, setD] = useState({ name: old?.name ?? "", about: old?.about ?? "", due: old?.due ?? "", finished: old?.finished ?? false });
  const [lead, setLead] = useState(old?.lead.user_id ?? me?.user_id ?? "");
  const [members, setMembers] = useState(() => new Set(old?.members.map((m) => m.user_id)));
  const [find, setFind] = useState("");
  const known = new Map<string, Person>([...(me ? [me] : []), ...(others ?? []), ...(old?.members ?? [])].map((p) => [p.user_id, p]));
  const people = [...known.values()].sort((a, b) => a.name.localeCompare(b.name));
  const shown = people.filter((p) => p.user_id !== lead && p.name.toLowerCase().includes(find.trim().toLowerCase()));
  const chosen = [...members].filter((i) => i !== lead).length;
  const body = { ...d, name: d.name.trim(), due: d.due || null, lead_id: lead, member_ids: [...members] };
  const save = useSave(() => (old ? apiPut<ProjectDetail>(`/company/projects/${old.id}`, body) : apiPost<ProjectDetail>("/company/projects", body)), old ? "Saved" : "Project added", (p) => { onClose(); if (!old) navigate(`/admin/projects/${(p as ProjectDetail).id}`); });
  const flip = (id: string) => setMembers((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
      <Field label="Name"><input data-testid="project-name" required minLength={2} maxLength={60} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} className={FIELD} /></Field>
      <Field label="About, if you like"><input data-testid="project-about" maxLength={300} value={d.about} onChange={(e) => setD({ ...d, about: e.target.value })} placeholder="For example: Version 2" className={FIELD} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Leader"><select data-testid="project-lead" required value={lead} onChange={(e) => setLead(e.target.value)} className={FIELD}><option value="">Choose</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}</select></Field>
        <Field label="Last day, if any"><input data-testid="project-due" type="date" value={d.due} onChange={(e) => setD({ ...d, due: e.target.value })} className={FIELD} /></Field>
      </div>
      <fieldset className="space-y-1.5"><legend className="text-sm font-semibold">People in it{chosen > 0 && ` (${chosen})`}</legend>
        {people.length > 8 && <input aria-label="Find a person" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a name" className={FIELD} />}
        <div className="max-h-52 divide-y divide-border overflow-y-auto rounded-lg border border-border">{shown.map((p) => <label key={p.user_id} data-testid="project-person" className="flex min-h-11 items-center gap-3 px-3"><input type="checkbox" checked={members.has(p.user_id)} onChange={() => flip(p.user_id)} className="size-5 shrink-0 accent-(--primary)" /><span className="min-w-0 break-words">{p.name}</span></label>)}{!shown.length && <p className="p-3 text-sm text-muted-foreground">Nobody found.</p>}</div>
      </fieldset>
      {old && <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" data-testid="project-finished" checked={d.finished} onChange={(e) => setD({ ...d, finished: e.target.checked })} className="size-5 accent-(--primary)" /> This project is finished</label>}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={onClose} className="h-11 px-4">Go back</Button><Button type="submit" data-testid="project-save" disabled={save.isPending} className="h-11 px-5">{old ? "Save" : "Add project"}</Button></div>
    </form>
  );
}
const ProjectModal = ({ open, old, onClose }: { open: boolean; old?: ProjectDetail; onClose: () => void }) => <Modal open={open} onClose={onClose} title={old ? "Change project" : "Add project"} footer={null}>{open && <ProjectForm old={old} onClose={onClose} />}</Modal>;

function Tile({ p }: { p: ProjectRow }) {
  return (
    <Link to={`/admin/projects/${p.id}`} data-testid="project" className="block space-y-3 rounded-xl border border-border bg-card p-5 shadow-(--lift) transition-colors hover:border-primary">
      <span className="flex items-start justify-between gap-3"><span className="min-w-0"><b className="block font-heading text-lg break-words">{p.name}</b>{p.about && <span className="line-clamp-2 text-sm break-words text-muted-foreground">{p.about}</span>}</span>{p.finished ? <Badge tone="good">Finished</Badge> : p.bugs > 0 && <Badge tone="warn">{count(p.bugs, "bug")}</Badge>}</span>
      <Progress done={p.done} total={p.total} />
      <span className="flex flex-wrap justify-between gap-x-4 text-sm text-muted-foreground"><span>{p.total ? `${p.done} of ${p.total} done` : "No tasks yet"}</span><span>{p.due ? `Due ${dayWord(p.due)}` : count(p.people, "person", "people")}</span></span>
      <span className="block text-sm text-muted-foreground">Leader: <b className="text-foreground">{p.lead.name}</b></span>
    </Link>
  );
}

export function Projects() {
  const q = useProjects();
  const make = !!useAdminMe().data?.permissions.includes("projects:manage");
  const [adding, setAdding] = useState(false);
  return (
    <AdminPage title="Projects" testId="projects-page" actions={make && <Button data-testid="project-add" onClick={() => setAdding(true)} className="h-10 px-4"><Plus className="size-4" /> Add project</Button>}>
      {q.isError ? <Failed again={() => void q.refetch()} /> : !q.data ? <Loading /> : q.data.length ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{q.data.map((p) => <Tile key={p.id} p={p} />)}</div> : <Card><Empty title="No projects yet" text={make ? "Add the first one with the button above." : "You see a project here when its leader adds you."} /></Card>}
      <ProjectModal open={adding} onClose={() => setAdding(false)} />
    </AdminPage>
  );
}

function BoardCard({ t, onDrag }: { t: TaskRow; onDrag: (t: TaskRow | null) => void }) {
  return (
    <li data-testid="board-card" draggable={t.can_move} onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.id); onDrag(t); }} onDragEnd={() => onDrag(null)} className={cn("rounded-lg border border-border bg-card shadow-(--lift)", t.can_move && "md:cursor-grab")}>
      <Link to={`/admin/tasks/${t.id}`} draggable={false} className="block space-y-2 rounded-lg p-3.5 hover:bg-muted/50"><KindBadge t={t} /><b className="block font-semibold break-words">{t.title}</b><span className="flex min-h-8 flex-wrap items-center justify-between gap-x-2"><PersonSmall person={t.person} /><Due t={t} /></span></Link>
      <div className="px-3.5 pb-3.5 md:hidden"><MoveSelect t={t} /></div>
    </li>
  );
}

/** Drag a card to another column. On a phone one column shows at a time, and every card has a choice for its place. */
function Board({ p }: { p: ProjectDetail }) {
  const move = useMove();
  const [drag, setDrag] = useState<TaskRow | null>(null);
  const [over, setOver] = useState<State | null>(null);
  const [shown, setShown] = useState<State>("todo");
  const of = (s: State) => p.tasks.filter((t) => t.status === s);
  return (
    <>
      <div role="group" aria-label="Which tasks" className="grid grid-cols-4 gap-1.5 md:hidden">{STATE_IDS.map((s) => <button key={s} type="button" data-testid={`show-${s}`} aria-pressed={s === shown} onClick={() => setShown(s)} className={cn("min-h-14 rounded-lg border text-sm font-semibold", s === shown ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card")}><b className="block text-base tabular-nums">{of(s).length}</b>{STATES[s]}</button>)}</div>
      <div data-testid="board" className="grid items-start gap-4 md:grid-cols-4 md:gap-3 xl:gap-4">
        {STATE_IDS.map((s) => (
          <section key={s} aria-label={STATES[s]} data-testid={`column-${s}`}
            onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(s); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
            onDrop={(e) => { e.preventDefault(); if (drag && drag.status !== s) move.mutate({ task: drag, to: s }); setDrag(null); setOver(null); }}
            className={cn("min-w-0 rounded-xl bg-muted p-3 md:block", s !== shown && "hidden", drag && over === s && "outline-2 outline-primary")}>
            <h2 className="flex justify-between px-1 pb-3 font-semibold">{STATES[s]}<span className="font-normal text-muted-foreground tabular-nums">{of(s).length}</span></h2>
            <ul className="min-h-16 space-y-3">{of(s).map((t) => <BoardCard key={t.id} t={t} onDrag={setDrag} />)}{!of(s).length && <li className="py-4 text-center text-sm text-muted-foreground">Nothing here</li>}</ul>
          </section>
        ))}
      </div>
    </>
  );
}

function List({ tasks, bugs }: { tasks: TaskRow[]; bugs?: boolean }) {
  const [find, setFind] = useState("");
  const [who, setWho] = useState("");
  const people = [...new Map(tasks.filter((t) => t.person).map((t) => [t.person!.user_id, t.person!.name]))];
  const list = tasks.filter((t) => t.title.toLowerCase().includes(find.trim().toLowerCase()) && (!who || (who === "none" ? !t.person : t.person?.user_id === who))).sort((a, b) => Number(a.status === "done") - Number(b.status === "done"));
  if (!tasks.length) return <Card><Empty title={bugs ? "No bugs" : "No tasks yet"} text={bugs ? "When something does not work, use Report a bug." : "Use Add task above."} /></Card>;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_16rem]"><input aria-label="Find a task" data-testid="task-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a task" className={FIELD} /><select aria-label="Whose tasks" data-testid="task-who" value={who} onChange={(e) => setWho(e.target.value)} className={FIELD}><option value="">Everyone</option><option value="none">Nobody yet</option>{people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></div>
      <Card>{list.length ? <ul className="divide-y divide-border">{list.map((t) => <TaskLine key={t.id} t={t} showPerson />)}</ul> : <Empty title="Nothing found" />}</Card>
    </>
  );
}

function Members({ p }: { p: ProjectDetail }) {
  return (
    <Card><ul className="divide-y divide-border">{p.members.map((m) => {
      const own = p.tasks.filter((t) => t.person?.user_id === m.user_id), left = own.filter((t) => t.status !== "done").length;
      return <li key={m.user_id} data-testid="member" className="flex flex-wrap items-center gap-3 px-5 py-3"><Avatar name={m.name} /><span className="min-w-0 flex-1"><b className="block break-words">{m.name}</b><span className="block text-sm text-muted-foreground">{left} open, {own.length - left} done</span></span>{m.user_id === p.lead.user_id && <Badge tone="blue">Leader</Badge>}</li>;
    })}</ul></Card>
  );
}

export function ProjectPage() {
  const { id = "", tab = "board" } = useParams();
  const q = useProject(id);
  const p = q.data;
  const navigate = useNavigate();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [changing, setChanging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const remove = useSave(() => apiDelete(`/company/projects/${id}`), "Project removed", () => navigate("/admin/projects", { replace: true }));
  if (!["board", "list", "bugs", "people"].includes(tab)) return <Navigate to={`/admin/projects/${id}`} replace />;
  const at = `/admin/projects/${id}`;
  const done = p?.tasks.filter((t) => t.status === "done").length ?? 0;
  const bugs = p?.tasks.filter((t) => t.kind === "bug") ?? [], openBugs = bugs.filter((t) => t.status !== "done").length;
  return (
    <AdminPage title={p?.name ?? "Project"} testId="project-page" crumbs={[{ to: "/admin/projects", label: "Projects" }]}
      actions={p && <>
        {p.can_delete && <Button variant="outline" data-testid="project-remove" onClick={() => setRemoving(true)} className="h-10 px-4 text-(--bad)"><Trash2 className="size-4" /> Remove</Button>}
        {p.can_manage && <Button variant="outline" data-testid="project-edit" onClick={() => setChanging(true)} className="h-10 px-4"><Pencil className="size-4" /> Change</Button>}
        {p.can_add && !p.finished && <><Button variant="outline" data-testid="bug-add" onClick={() => setAsked({ kind: "bug", project: id })} className="h-10 px-4"><Bug className="size-4" /> Report a bug</Button><Button data-testid="task-add" onClick={() => setAsked({ kind: "task", project: id })} className="h-10 px-4"><Plus className="size-4" /> Add task</Button></>}
      </>}>
      {q.isError && !p ? <Failed text={errorMessage(q.error)} again={() => void q.refetch()} /> : !p ? <Loading /> : (
        <>
          <Card data-testid="project-line" className="space-y-3 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><p className="min-w-0 break-words">{p.about && <b>{p.about} </b>}<span className="text-muted-foreground">{p.due && `due ${dayWord(p.due)}, `}{count(p.members.length, "person", "people")}</span></p><b>{p.finished ? "Finished" : p.tasks.length ? `${done} of ${p.tasks.length} done` : "No tasks yet"}</b></div>
            <Progress done={done} total={p.tasks.length} />
          </Card>
          <Tabs label="Project" items={[{ to: at, label: "Board", end: true }, { to: `${at}/list`, label: "List" }, { to: `${at}/bugs`, label: openBugs ? `Bugs ${openBugs}` : "Bugs" }, { to: `${at}/people`, label: "People" }]} />
          {tab === "board" ? <Board p={p} /> : tab === "people" ? <Members p={p} /> : <List key={tab} tasks={tab === "bugs" ? bugs : p.tasks} bugs={tab === "bugs"} />}
          <ProjectModal open={changing} old={p} onClose={() => setChanging(false)} />
        </>
      )}
      <TaskForm asked={asked} onClose={() => setAsked(null)} />
      <Confirm open={removing} title={`Remove ${p?.name ?? ""}?`} text="It has no tasks. This cannot be undone." yes="Yes, remove" danger busy={remove.isPending} onYes={() => remove.mutate()} onClose={() => setRemoving(false)} />
    </AdminPage>
  );
}
