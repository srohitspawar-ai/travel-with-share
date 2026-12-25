import LogList from "@/company/LogList";
import { AdminPage } from "@/company/Shell";

export default function AuditLog() {
  return <AdminPage title="Audit log" text="The latest 100 actions of the team" needs="audit:view" testId="log-page"><LogList path="/admin/log" /></AdminPage>;
}
