/** Approvals, leave and attendance: what the API gives. Mirrors backend/company/work_models.py. */
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { Person } from "@/company/api";

export type KindId = "leave" | "correction" | "other";
export type Status = "open" | "changes" | "approved" | "rejected" | "cancelled";
export interface RequestRow {
  id: string;
  kind: KindId;
  title: string;
  text: string | null;
  person: Person;
  status: Status;
  created_at: string;
  due_at: string | null;
  waiting_for: string[];
  round: number;
  can_decide: boolean;
  mine: boolean;
}
export interface RequestDetail extends RequestRow {
  data: Record<string, string | number | boolean | null>;
  step: number;
  steps_total: number;
  slots: { label: string; names: string[]; done_by: string | null }[];
  history: { at: string; who: string; action: string; note: string | null }[];
  can_cancel: boolean;
}
export interface PlannedStep { asked: boolean; people: string[]; text: string }
export interface Preview { title: string; steps: PlannedStep[] }

export type Who = "manager" | "department_head" | "hr" | "ceo" | "person" | "role";
export interface Approver { who: Who; id: string | null }
export interface Step {
  approvers: Approver[];
  need: "all" | "any";
  days: number;
  late: "manager" | "ceo" | "wait";
  reject: "stop" | "back";
  when: { fact: "days" | "amount"; least: number } | null;
}
export interface Workflow { kind: KindId; name: string; facts: ("days" | "amount")[]; steps: Step[]; changed: boolean; changed_by: string | null; changed_at: string | null }

export interface LeaveLeft { id: string; name: string; days: number | null; used: number; waiting: number; left: number | null }
export interface LeaveRow { person: Person; start: string; end: string; days: number; status: Status }
export interface Office { start: string; end: string; grace_min: number; days_off: number[]; holidays: { day: string; name: string }[]; leave_types: { id: string | null; name: string; days: number | null }[] }
export interface Day {
  day: string;
  state: "working" | "done" | "forgot" | "leave" | "off" | "absent" | "not_in" | "none";
  first_in: string | null;
  last_out: string | null;
  minutes: number;
  since: string | null;
  late_min: number;
  text: string | null;
  corrected: boolean;
}
export interface MyMonth { today: Day; days: Day[]; worked: number; minutes: number; late: number; leave: number; absent: number }
export interface TeamDay { person: Person; role_name: string; today: Day }

const get = <T,>(path: string, more: { enabled?: boolean; refetchInterval?: number } = {}) => ({ queryKey: ["admin", "work", path], queryFn: () => apiGet<T>(`/company${path}`), ...more });
export const useRequests = (tab: string) => useQuery(get<RequestRow[]>(`/requests?tab=${tab}`, { refetchInterval: 60_000 }));
export const useRequest = (id: string) => useQuery(get<RequestDetail>(`/requests/${encodeURIComponent(id)}`));
export const useWorkflows = () => useQuery(get<Workflow[]>("/approval-steps"));
export const useColleagues = (enabled = true) => useQuery(get<Person[]>("/colleagues", { enabled }));
export const useAway = () => useQuery(get<{ to: Person; first: string; last: string } | null>("/away"));
export const useLeave = (year = todayIndia().slice(0, 4)) => useQuery(get<LeaveLeft[]>(`/leave?year=${year}`));
export const useTeamLeave = (month: string) => useQuery(get<LeaveRow[]>(`/leave/team?month=${month}`));
export const useMonth = (month: string) => useQuery(get<MyMonth>(`/attendance?month=${month}`));
export const useTeamDay = (day: string) => useQuery(get<TeamDay[]>(`/attendance/team?day=${day}`, { refetchInterval: 60_000 }));
export const useOffice = () => useQuery(get<Office>("/office"));

// --- Words and dates. The office works on India time, wherever the phone is. ---
const INDIA = "Asia/Kolkata";
export const todayIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: INDIA });
export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: INDIA });
export const showDay = (day: string, long = false) => new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", ...(long && { year: "numeric" }) });
export const showMonth = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
export const moveMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number), n = y * 12 + m - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};
export const days = (n: number) => (n === 0.5 ? "half a day" : `${n} ${n === 1 ? "day" : "days"}`);
export const hours = (min: number) => `${Math.floor(min / 60)} h ${min % 60} min`;
/** Finished work plus the part still running. */
export const worked = (d: Day, now: number) => d.minutes + (d.since ? Math.max(0, Math.floor((now - Date.parse(d.since)) / 60_000)) : 0);
/** "Due today", "Late" or how many days are left to answer. */
export function dueText(due: string, now: number): { text: string; late: boolean } {
  const left = Date.parse(due) - now;
  if (left < 0) return { text: "Late", late: true };
  const n = Math.ceil(left / 86_400_000);
  return n > 1 ? { text: `${n} days left`, late: false } : { text: "Less than a day left", late: true };
}
