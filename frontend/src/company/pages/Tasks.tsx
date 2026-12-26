import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MessageSquare, Pencil, Plus, Trash2 } from "lucide-react";
import { AdminPage } from "@/company/Shell";
import { useSave } from "@/company/api";
import { Card, CardHead, Confirm, Empty, Failed, FIELD, Loading, Tabs } from "@/company/ui";
import { longDay, useTask, useTasks, type TaskDetail } from "@/company/projects";
import TaskForm, { Due, KindBadge, MoveSelect, TaskLine, type Asked } from "@/company/work/tasks";
import { Button } from "@/components/ui/button";
import { apiDelete, apiPost } from "@/lib/api";
import { errorMessage, formatDeparture } from "@/lib/format";
import { todayIndia } from "@/company/work";

export function Tasks({ tab }: { tab: "mine" | "given" }) {
  const q = useTasks(tab);
  const [asked, setAsked] = useState<Asked | null>(null);
  const today = todayIndia();
  const open = q.data?.filter((t) => t.status !== "done") ?? [];
  const now = open.filter((t) => t.due && t.due <= today);
  const groups = [["For today", now], ["Next", open.filter((t) => !now.includes(t))], ["Done in the last 2 weeks", q.data?.filter((t) => t.status === "done") ?? []]] as const;
  return (
    <AdminPage title="Tasks" testId="tasks-page" actions={<Button data-testid="task-add" onClick={() => setAsked({ kind: "task" })} className="h-10 px-4"><Plus className="size-4" /> Add task</Button>}>
      <Tabs label="Tasks" items={[{ to: "/admin/tasks", label: "My tasks", end: true }, { to: "/admin/tasks/given", label: "Given by me" }]} />
      {q.isError ? <Failed again={() => void q.refetch()} /> : !q.data ? <Loading /> : !q.data.length ? <Card><Empty title={tab === "mine" ? "No tasks for you now" : "You have not given a task to anyone"} text={tab === "mine" ? "Work that somebody gives you comes here." : "Tasks you add for other people come here."} /></Card> : (
        groups.filter(([, list]) => list.length).map(([title, list]) => <Card key={title} data-testid="task-group"><CardHead title={`${title} (${list.length})`} /><ul className="divide-y divide-border border-t border-border">{list.map((t) => <TaskLine key={t.id} t={t} showProject showPerson={tab === "given"} />)}</ul></Card>)
      )}
      <TaskForm asked={asked} onClose={() => setAsked(null)} />
    </AdminPage>
  );
}

function Talk({ t }: { t: TaskDetail }) {
  const [text, setText] = useState("");
  const send = useSave(() => apiPost(`/company/tasks/${t.id}/comment`, { text: text.trim() }), "Message added", () => setText(""));
  return (
    <Card><CardHead title="Messages and history" />
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(); }} className="flex gap-2 px-5 pb-4">
        <input aria-label="Message" data-testid="comment" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" className={FIELD} />
        <Button type="submit" data-testid="comment-send" disabled={!text.trim() || send.isPending} className="h-11 px-4"><MessageSquare className="size-4" /> Send</Button>
      </form>
      <ol data-testid="history" className="divide-y divide-border border-t border-border">{[...t.history].reverse().map((e, i) => <li key={i} className="px-5 py-3"><p className="text-sm text-muted-foreground"><b className="text-foreground">{e.who}</b>, {formatDeparture(e.at)}</p><p className="break-words whitespace-pre-line">{e.note ?? e.action}</p></li>)}</ol>
    </Card>
  );
}

export function TaskPage() {
  const { id = "" } = useParams();
  const q = useTask(id);
  const t = q.data;
  const navigate = useNavigate();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [removing, setRemoving] = useState(false);
  const back = t?.project_id ? `/admin/projects/${t.project_id}` : "/admin/tasks";
  const remove = useSave(() => apiDelete(`/company/tasks/${id}`), "Removed", () => navigate(back, { replace: true }));
  const rows = t ? ([["Who does it", t.person?.name ?? "Nobody yet"], [t.kind === "bug" ? "Reported by" : "Added by", t.created_by.name], ["Last day", t.due ? longDay(t.due) : "Not set"], ["Project", t.project ? <Link key="project" to={back} className="text-primary underline">{t.project}</Link> : "No project"]] as const) : [];
  return (
    <AdminPage title={t?.title ?? "Task"} testId="task-page" crumbs={t?.project ? [{ to: "/admin/projects", label: "Projects" }, { to: back, label: t.project }] : [{ to: "/admin/tasks", label: "Tasks" }]}
      actions={t && <>{t.can_delete && <Button variant="outline" data-testid="task-remove" onClick={() => setRemoving(true)} className="h-10 px-4 text-(--bad)"><Trash2 className="size-4" /> Remove</Button>}{t.can_edit && <Button variant="outline" data-testid="task-edit" onClick={() => setAsked({ kind: t.kind, project: t.project_id, old: t })} className="h-10 px-4"><Pencil className="size-4" /> Change</Button>}</>}>
      {q.isError && !t ? <Failed text={errorMessage(q.error)} again={() => void q.refetch()} /> : !t ? <Loading /> : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-4 max-lg:order-2">
            <Card className="p-5"><h2 className="font-heading text-base font-bold">Details</h2><p data-testid="details" className="mt-2 break-words whitespace-pre-line">{t.details || <span className="text-muted-foreground">Nothing written.</span>}</p></Card>
            <Talk t={t} />
          </div>
          <Card data-testid="task-card" className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><KindBadge t={t} /><Due t={t} /></div>
            <div className="space-y-1.5"><p className="text-sm font-semibold">Where it is now</p><MoveSelect t={t} /></div>
            <dl className="space-y-2 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="min-w-0 text-right font-semibold break-words">{v}</dd></div>)}</dl>
          </Card>
        </div>
      )}
      <TaskForm asked={asked} onClose={() => setAsked(null)} />
      <Confirm open={removing} title="Remove this?" text="Its messages are removed too. This cannot be undone." yes="Yes, remove" danger busy={remove.isPending} onYes={() => remove.mutate()} onClose={() => setRemoving(false)} />
    </AdminPage>
  );
}
