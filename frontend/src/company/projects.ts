/** Projects, tasks and bugs: what the API gives. Mirrors backend/company/project_routes.py. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Person } from "@/company/api";
import { showDay, todayIndia } from "@/company/work";
import { apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";

export const STATES = { todo: "To do", doing: "Doing", testing: "Testing", done: "Done" } as const;
export const KINDS = { task: "Task", bug: "Bug", feature: "Feature", design: "Design" } as const;
export const PRIORITIES = { high: "High", normal: "Normal", low: "Low" } as const;
export type State = keyof typeof STATES;
export type Kind = keyof typeof KINDS;
export type Priority = keyof typeof PRIORITIES;
export const STATE_IDS = Object.keys(STATES) as State[];

export interface TaskRow {
  id: string;
  number: number;
  title: string;
  kind: Kind;
  priority: Priority;
  status: State;
  person: Person | null;
  due: string | null;
  late: boolean;
  project_id: string | null;
  project: string | null;
  can_move: boolean;
}
export interface TaskDetail extends TaskRow {
  details: string;
  created_by: Person;
  created_at: string;
  history: { at: string; who: string; action: string; note: string | null }[];
  can_edit: boolean;
  can_delete: boolean;
}
export interface ProjectRow { id: string; name: string; about: string; lead: Person; due: string | null; finished: boolean; people: number; total: number; done: number; bugs: number }
export interface ProjectDetail extends ProjectRow { members: Person[]; tasks: TaskRow[]; can_manage: boolean; can_delete: boolean; can_add: boolean }

const projectKey = (id: string) => ["admin", "projects", "one", id];
export const useProjects = () => useQuery({ queryKey: ["admin", "projects"], queryFn: () => apiGet<ProjectRow[]>("/company/projects") });
export const useProject = (id: string, enabled = true) => useQuery({ queryKey: projectKey(id), queryFn: () => apiGet<ProjectDetail>(`/company/projects/${encodeURIComponent(id)}`), refetchInterval: 60_000, enabled });
export const useTasks = (tab: "mine" | "given") => useQuery({ queryKey: ["admin", "tasks", tab], queryFn: () => apiGet<TaskRow[]>(`/company/tasks?tab=${tab}`), refetchInterval: 60_000 });
export const useTask = (id: string) => useQuery({ queryKey: ["admin", "tasks", "one", id], queryFn: () => apiGet<TaskDetail>(`/company/tasks/${encodeURIComponent(id)}`) });
export const useTaskPeople = (enabled: boolean) => useQuery({ queryKey: ["admin", "tasks", "people"], queryFn: () => apiGet<Person[]>("/company/tasks/people"), enabled });

/** Moves a task. The board shows it at once and puts it back when the server says no. */
export function useMove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ task, to }: { task: TaskRow; to: State }) => apiPost(`/company/tasks/${task.id}/move`, { status: to }),
    onMutate: async ({ task, to }) => {
      if (!task.project_id) return;
      const key = projectKey(task.project_id);
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<ProjectDetail>(key, (p) => p && { ...p, tasks: p.tasks.map((t) => (t.id === task.id ? { ...t, status: to } : t)) });
    },
    onSuccess: (_r, { to }) => void toast.success(`Moved to ${STATES[to]}`),
    onError: (e) => void toast.error(errorMessage(e)),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["admin"] }),
  });
}

/** "Today", "Tomorrow" or the day; the year only when it is another one. */
export function dayWord(day: string, today = todayIndia()) {
  if (day === today) return "Today";
  const n = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (n === 1) return "Tomorrow";
  return new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(day.slice(0, 4) !== today.slice(0, 4) && Math.abs(n) > 90 && { year: "numeric" }) });
}
export const longDay = (day: string) => showDay(day, true);
export const kindText = (t: { kind: Kind; priority: Priority }) => (t.priority === "normal" ? KINDS[t.kind] : `${KINDS[t.kind]}, ${t.priority}`);
export const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
