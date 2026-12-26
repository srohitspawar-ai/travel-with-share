/** What the company API gives, and one hook per question. Mirrors backend/company/models.py. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet, apiText } from "@/lib/api";
import { errorMessage } from "@/lib/format";

export type Scope = "own" | "team" | "department" | "company";
export interface Person { user_id: string; name: string }
export interface Employee extends Person {
  code: string;
  email: string | null;
  role: string;
  role_name: string;
  paused: boolean;
  title: string | null;
  department_id: string | null;
  team_id: string | null;
  manager: Person | null;
  joined_on: string | null;
}
export interface EmployeeDetail extends Employee { can_change: boolean; reports: Person[] }
export interface Team { id: string; name: string; lead_id: string | null }
export interface Department { id: string; name: string; head_id: string | null; people: number; teams: Team[] }
export interface Me extends Person {
  role: string;
  role_name: string;
  code: string;
  title: string | null;
  department: string | null;
  team: string | null;
  manager: Person | null;
  joined_on: string | null;
  permissions: string[];
  scope: Scope;
  team_size: number;
}
export interface Numbers {
  employees: number;
  new_this_month: number;
  paused: number;
  open_invites: number;
  by_department: { name: string; people: number }[];
  joined_by_month: { month: string; people: number }[];
}
export interface Hit { kind: "employee" | "customer"; id: string; name: string; text: string }
export interface LogRow { id: string; actor: string; action: string; area: string | null; created_at: string }

export interface RoleSave { name: string; description: string; department_id: string | null; level: number; scope: Scope; permissions: string[]; active: boolean }
export interface Role extends RoleSave { id: string; custom: boolean; changed: boolean; people: number }
export interface Module { id: string; name: string; actions: Record<string, string> }
export interface Catalog { actions: string[]; modules: Module[]; later: string[]; sensitive: string[] }
export interface AccessUser extends Person {
  code: string;
  email: string | null;
  role: string;
  role_name: string;
  title: string | null;
  department_id: string | null;
  paused: boolean;
  last_seen_at: string | null;
  special: number;
}
export interface Override { id: string; user_id: string; name: string; permission: string; effect: "allow" | "deny"; reason: string; expires_at: string | null; given_by: string; created_at: string }
export interface AccessDetail extends AccessUser { level: number; scope: Scope; extra_departments: string[]; permissions: string[]; role_permissions: string[]; overrides: Override[] }

export const SCOPES: Record<Scope, string> = { own: "Only themselves", team: "Their team", department: "Their department", company: "Whole company" };
export const LEVELS = ["CEO", "Next to the CEO", "Top management", "Head", "Senior manager", "Manager", "Team leader", "Executive", "Employee", "Intern or contractor"];

const get = <T,>(key: string, path: string, enabled = true) => ({ queryKey: ["admin", "company", key, path], queryFn: () => apiGet<T>(path), enabled });
export const useMe = () => useQuery(get<Me>("me", "/company/me"));
export const useNumbers = (on: boolean) => useQuery(get<Numbers>("numbers", "/company/numbers", on));
export const useEmployees = () => useQuery(get<Employee[]>("employees", "/company/employees"));
export const useEmployee = (id: string) => useQuery(get<EmployeeDetail>("employee", `/company/employees/${encodeURIComponent(id)}`));
export const useDepartments = (on = true) => useQuery(get<Department[]>("departments", "/company/departments", on));
export const useRoleChoices = (on = true) => useQuery(get<{ id: string; name: string }[]>("choices", "/company/role-choices", on));
export const useCatalog = () => useQuery(get<Catalog>("catalog", "/company/access/catalog"));
export const useRoles = (on = true) => useQuery(get<Role[]>("roles", "/company/access/roles", on));
export const useAccessUsers = () => useQuery(get<AccessUser[]>("users", "/company/access/users"));
export const useAccessUser = (id: string) => useQuery(get<AccessDetail>("user", `/company/access/users/${encodeURIComponent(id)}`));
export const useOverrides = () => useQuery(get<Override[]>("overrides", "/company/access/overrides"));

/** Saves a list from the server as a file. The login goes with the request, so a plain link would not work. */
export async function download(path: string, name: string) {
  try {
    const url = URL.createObjectURL(new Blob([await apiText(path)], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e) {
    toast.error(errorMessage(e, "Could not download the list"));
  }
}

/** Save something, say so, and load the portal's data again. */
export function useSave<V = void, R = unknown>(send: (v: V) => Promise<R>, said: string, done?: (r: R) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: (r) => {
      toast.success(said);
      void qc.invalidateQueries({ queryKey: ["admin"] });
      done?.(r);
    },
    onError: (e) => void toast.error(errorMessage(e)),
  });
}
