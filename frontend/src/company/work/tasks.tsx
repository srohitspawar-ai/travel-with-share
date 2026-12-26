import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSave, useMe, type Person } from "@/company/api";
import { Avatar, Badge, FIELD, Field, Modal } from "@/company/ui";
import { count, dayWord, KINDS, kindText, PRIORITIES, STATE_IDS, STATES, useMove, useProjects, useProject, useTaskPeople, type Kind, type Priority, type State, type TaskDetail, type TaskRow } from "@/company/projects";
import { Button } from "@/components/ui/button";
import { apiPost, apiPut } from "@/lib/api";
import { cn } from "@/lib/utils";

export const KindBadge = ({ t }: { t: { kind: Kind; priority: Priority } }) => <Badge tone={t.priority === "high" ? "bad" : t.kind === "bug" ? "warn" : t.kind === "feature" ? "blue" : "plain"}>{kindText(t)}</Badge>;

export function Due({ t }: { t: TaskRow }) {
  if (!t.due) return null;
  const word = dayWord(t.due);
  return <span className={cn("shrink-0 text-sm", t.late ? "font-semibold text-(--bad)" : word === "Today" && t.status !== "done" ? "font-semibold text-(--warn)" : "text-muted-foreground")}>{t.late ? `Late, ${word}` : word}</span>;
}

/** Changes where a task is, without dragging. */
export function MoveSelect({ t, className }: { t: TaskRow; className?: string }) {
  const move = useMove();
  return (
    <select aria-label={`Where is ${t.title}`} data-testid="move" value={move.isPending ? move.variables.to : t.status} disabled={!t.can_move || move.isPending} onChange={(e) => move.mutate({ task: t, to: e.target.value as State })} className={cn(FIELD, className)}>
      {STATE_IDS.map((s) => <option key={s} value={s}>{STATES[s]}</option>)}
    </select>
  );
}

export function TaskLine({ t, showPerson, showProject }: { t: TaskRow; showPerson?: boolean; showProject?: boolean }) {
  return (
    <li data-testid="task-row" className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 hover:bg-muted sm:flex-nowrap">
      <Link to={`/admin/tasks/${t.id}`} className="min-w-0 flex-1 basis-full rounded sm:basis-0">
        <b className={cn("block break-words", t.status === "done" && "text-muted-foreground line-through")}>{t.title}</b>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground"><KindBadge t={t} />{showProject && t.project && <span>{t.project}</span>}{showPerson && <span>{t.person?.name ?? "Nobody yet"}</span>}</span>
      </Link>
      <span className="flex w-full items-center justify-between gap-3 sm:w-auto"><MoveSelect t={t} className="h-10 w-32!" /><span className="text-right sm:w-28"><Due t={t} /></span></span>
    </li>
  );
}

export const PersonSmall = ({ person }: { person: Person | null }) => (person ? <span title={person.name}><Avatar name={person.name} className="size-8 text-xs" /><span className="sr-only">{person.name}</span></span> : <span className="text-sm text-muted-foreground">Nobody yet</span>);

export function Progress({ done, total }: { done: number; total: number }) {
  return <div role="progressbar" aria-label={`${done} of ${count(total, "task")} done`} aria-valuemin={0} aria-valuemax={Math.max(total, 1)} aria-valuenow={done} className="h-2 overflow-hidden rounded-full bg-accent"><div className="h-full rounded-full bg-primary" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>;
}

/** `project`: the project it belongs to, null for none, undefined to let the person choose. */
export interface Asked { kind: Kind; project?: string | null; old?: TaskDetail }

function Form({ asked, onClose }: { asked: Asked; onClose: () => void }) {
  const { old } = asked;
  const navigate = useNavigate();
  const me = useMe().data;
  const bug = asked.kind === "bug" && !old;
  const choose = asked.project === undefined;
  const projects = useProjects().data?.filter((p) => !p.finished) ?? [];
  const [project, setProject] = useState(asked.project ?? "");
  const [d, setD] = useState({ title: old?.title ?? "", details: old?.details ?? "", kind: old?.kind ?? asked.kind, priority: old?.priority ?? ("normal" as Priority), due: old?.due ?? "" });
  const [who, setWho] = useState<string | null>(old ? (old.person?.user_id ?? "") : null);
  const inside = useProject(project, !!project).data?.members;
  const outside = useTaskPeople(!project).data;
  const people = [...((project ? inside : outside) ?? [])];
  if (old?.person && !people.some((p) => p.user_id === old.person!.user_id)) people.push(old.person);
  // A bug goes to the leader to hand out; other work is usually your own.
  const person = who ?? (bug ? "" : people.some((p) => p.user_id === me?.user_id) ? me!.user_id : "");
  const body = { ...d, title: d.title.trim(), due: d.due || null, person_id: person || null };
  const save = useSave(() => (old ? apiPut<TaskDetail>(`/company/tasks/${old.id}`, body) : apiPost<TaskDetail>("/company/tasks", { ...body, project_id: project || null })), old ? "Saved" : bug ? "Bug reported" : "Task added", (t) => { onClose(); if (!old && !project) navigate(`/admin/tasks/${(t as TaskDetail).id}`); });
  const set = (more: Partial<typeof d>) => setD((x) => ({ ...x, ...more }));
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
      <Field label={bug ? "What is wrong" : "What to do"}><input data-testid="task-title" required minLength={3} maxLength={120} value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder={bug ? "For example: seat count is wrong after cancel" : undefined} className={FIELD} /></Field>
      <Field label="Details" help={bug ? "What you did, what you saw, and on which phone" : undefined}><textarea data-testid="task-details" rows={3} maxLength={2000} value={d.details} onChange={(e) => set({ details: e.target.value })} className={cn(FIELD, "h-auto py-2.5")} /></Field>
      {choose && <Field label="Project"><select data-testid="task-project" value={project} onChange={(e) => { setProject(e.target.value); setWho(null); }} className={FIELD}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
      <Field label="Who does it"><select data-testid="task-person" required={!project} value={person} onChange={(e) => setWho(e.target.value)} className={FIELD}><option value="">{project ? "Nobody yet" : "Choose"}</option>{people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}{p.user_id === me?.user_id ? " (you)" : ""}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        {!bug && <Field label="Kind"><select data-testid="task-kind" value={d.kind} onChange={(e) => set({ kind: e.target.value as Kind })} className={FIELD}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>}
        <Field label="Priority"><select data-testid="task-priority" value={d.priority} onChange={(e) => set({ priority: e.target.value as Priority })} className={FIELD}>{Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Last day, if any"><input data-testid="task-due" type="date" value={d.due} onChange={(e) => set({ due: e.target.value })} className={FIELD} /></Field>
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button type="button" variant="outline" onClick={onClose} className="h-11 px-4">Go back</Button><Button type="submit" data-testid="task-save" disabled={save.isPending} className="h-11 px-5">{old ? "Save" : bug ? "Report bug" : "Add task"}</Button></div>
    </form>
  );
}

export default function TaskForm({ asked, onClose }: { asked: Asked | null; onClose: () => void }) {
  return <Modal open={!!asked} onClose={onClose} title={asked?.old ? "Change" : asked?.kind === "bug" ? "Report a bug" : "Add task"} footer={null}>{asked && <Form asked={asked} onClose={onClose} />}</Modal>;
}
