/** The menu. A page shows only to people whose access includes `needs`; the server checks the same thing again. */
import { BadgeCheck, Building2, CalendarCheck, CalendarDays, Car, CheckCheck, Flag, FolderKanban, History, KeyRound, LayoutDashboard, LifeBuoy, ListTodo, Users, UsersRound, Star, type LucideIcon } from "lucide-react";
import type { AdminMe } from "@/company/admin";

export interface Page { to: string; id: string; title: string; group: "Overview" | "My work" | "People" | "Customers" | "Control"; icon: LucideIcon; needs?: string; count?: (me: AdminMe) => number }

export const PAGES: Page[] = [
  { to: "/admin", id: "home", title: "Dashboard", group: "Overview", icon: LayoutDashboard },
  { to: "/admin/attendance", id: "attendance", title: "Attendance", group: "My work", icon: CalendarCheck },
  { to: "/admin/leave", id: "leave", title: "Leave", group: "My work", icon: CalendarDays },
  { to: "/admin/tasks", id: "tasks", title: "Tasks", group: "My work", icon: ListTodo, count: (m) => m.tasks ?? 0 },
  { to: "/admin/projects", id: "projects", title: "Projects", group: "My work", icon: FolderKanban },
  { to: "/admin/approvals", id: "approvals", title: "Approvals", group: "My work", icon: CheckCheck, count: (m) => m.approvals },
  { to: "/admin/people", id: "people", title: "Employees", group: "People", icon: UsersRound, needs: "employees:view" },
  { to: "/admin/departments", id: "departments", title: "Departments", group: "People", icon: Building2, needs: "departments:view" },
  { to: "/admin/customers", id: "customers", title: "Customers", group: "Customers", icon: Users, needs: "customers:view" },
  { to: "/admin/trips", id: "trips", title: "Rides and parcels", group: "Customers", icon: Car, needs: "rides:view" },
  { to: "/admin/help", id: "help", title: "Help messages", group: "Customers", icon: LifeBuoy, needs: "support:view", count: (m) => m.help },
  { to: "/admin/reports", id: "reports", title: "Reports", group: "Customers", icon: Flag, needs: "support:view", count: (m) => m.reports },
  { to: "/admin/stars", id: "stars", title: "Hotel stars", group: "Customers", icon: Star, needs: "support:view" },
  { to: "/admin/documents", id: "documents", title: "Truck documents", group: "Customers", icon: BadgeCheck, needs: "truck_documents:view", count: (m) => m.documents },
  { to: "/admin/access", id: "access", title: "Access management", group: "Control", icon: KeyRound, needs: "ceo" },
  { to: "/admin/log", id: "log", title: "Audit log", group: "Control", icon: History, needs: "audit:view" },
];

export function allowed(needs: string | undefined, permissions: string[], role?: string | null) {
  return !needs || (needs === "ceo" ? role === "owner" : permissions.includes(needs));
}
export const pagesFor = (permissions: string[], role?: string | null) => PAGES.filter((p) => allowed(p.needs, permissions, role));
