import type { ReactNode } from "react";
import { AdminPage } from "@/company/Shell";
import { Tabs } from "@/company/ui";

const TABS = [
  { to: "/admin/access", label: "People", end: true },
  { to: "/admin/access/roles", label: "Roles and permissions" },
  { to: "/admin/access/special", label: "Special access" },
  { to: "/admin/access/history", label: "History" },
];

export default function AccessPage({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return <AdminPage title="Access management" text="Only the CEO can open this. Every change is saved in the history." needs="ceo" testId="access-page" actions={actions}><Tabs label="Access management" items={TABS} />{children}</AdminPage>;
}
