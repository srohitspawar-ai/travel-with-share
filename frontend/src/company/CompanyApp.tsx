import { lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Shell from "@/company/Shell";

// Each page is its own file, downloaded when first opened.
const Dashboard = lazy(() => import("@/company/pages/Dashboard"));
const Customers = lazy(() => import("@/company/pages/Customers"));
const Trips = lazy(() => import("@/company/pages/Trips"));
const Help = lazy(() => import("@/company/pages/Help"));
const HotelStars = lazy(() => import("@/company/pages/HotelStars"));
const Join = lazy(() => import("@/company/pages/Join"));
const Reports = lazy(() => import("@/company/pages/Reports"));
const Documents = lazy(() => import("@/company/pages/Documents"));
const People = lazy(() => import("@/company/pages/People"));
const PersonPage = lazy(() => import("@/company/pages/Person"));
const Departments = lazy(() => import("@/company/pages/Departments"));
const AuditLog = lazy(() => import("@/company/pages/AuditLog"));
const Roles = lazy(() => import("@/company/access/Roles"));
const attendance = () => import("@/company/pages/Attendance");
const MyDays = lazy(() => attendance().then((m) => ({ default: m.MyDays })));
const TeamDays = lazy(() => attendance().then((m) => ({ default: m.TeamDays })));
const OfficePage = lazy(() => attendance().then((m) => ({ default: m.OfficePage })));
const leave = () => import("@/company/pages/Leave");
const MyLeave = lazy(() => leave().then((m) => ({ default: m.MyLeave })));
const TeamLeave = lazy(() => leave().then((m) => ({ default: m.TeamLeave })));
const LeaveDays = lazy(() => leave().then((m) => ({ default: m.LeaveDays })));
const approvals = () => import("@/company/pages/Approvals");
const Approvals = lazy(() => approvals().then((m) => ({ default: m.Approvals })));
const RequestPage = lazy(() => approvals().then((m) => ({ default: m.RequestPage })));
const projects = () => import("@/company/pages/Projects");
const Projects = lazy(() => projects().then((m) => ({ default: m.Projects })));
const ProjectPage = lazy(() => projects().then((m) => ({ default: m.ProjectPage })));
const tasks = () => import("@/company/pages/Tasks");
const Tasks = lazy(() => tasks().then((m) => ({ default: m.Tasks })));
const TaskPage = lazy(() => tasks().then((m) => ({ default: m.TaskPage })));
const ApprovalSteps = lazy(() => import("@/company/pages/ApprovalSteps"));
const access = () => import("@/company/access/Users");
const Users = lazy(() => access().then((m) => ({ default: m.Users })));
const UserAccess = lazy(() => access().then((m) => ({ default: m.UserAccess })));
const Special = lazy(() => access().then((m) => ({ default: m.Special })));
const AccessHistory = lazy(() => access().then((m) => ({ default: m.AccessHistory })));

/** The team's own website at /admin: own address, login and menu. Everything it needs is in this folder. */
export default function CompanyApp() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/admin" element={<Dashboard />} />
        <Route path="/admin/customers" element={<Customers />} />
        <Route path="/admin/customers/:id" element={<Customers />} />
        <Route path="/admin/trips" element={<Trips />} />
        <Route path="/admin/help" element={<Help />} />
        <Route path="/admin/stars" element={<HotelStars />} />
        <Route path="/admin/reports" element={<Reports />} />
        <Route path="/admin/reports/:id" element={<Reports />} />
        <Route path="/admin/documents" element={<Documents />} />
        <Route path="/admin/people" element={<People />} />
        <Route path="/admin/people/:id" element={<PersonPage />} />
        <Route path="/admin/departments" element={<Departments />} />
        <Route path="/admin/attendance" element={<MyDays />} />
        <Route path="/admin/attendance/team" element={<TeamDays />} />
        <Route path="/admin/attendance/office" element={<OfficePage />} />
        <Route path="/admin/leave" element={<MyLeave />} />
        <Route path="/admin/leave/team" element={<TeamLeave />} />
        <Route path="/admin/leave/days" element={<LeaveDays />} />
        <Route path="/admin/approvals" element={<Approvals />} />
        <Route path="/admin/approvals/list/:tab" element={<Approvals />} />
        <Route path="/admin/approvals/steps" element={<ApprovalSteps />} />
        <Route path="/admin/approvals/steps/:kind" element={<ApprovalSteps />} />
        <Route path="/admin/approvals/:id" element={<RequestPage />} />
        <Route path="/admin/tasks" element={<Tasks key="mine" tab="mine" />} />
        <Route path="/admin/tasks/given" element={<Tasks key="given" tab="given" />} />
        <Route path="/admin/tasks/:id" element={<TaskPage />} />
        <Route path="/admin/projects" element={<Projects />} />
        <Route path="/admin/projects/:id" element={<ProjectPage />} />
        <Route path="/admin/projects/:id/:tab" element={<ProjectPage />} />
        <Route path="/admin/access" element={<Users />} />
        <Route path="/admin/access/users/:id" element={<UserAccess />} />
        <Route path="/admin/access/roles" element={<Roles />} />
        <Route path="/admin/access/roles/:id" element={<Roles />} />
        <Route path="/admin/access/special" element={<Special />} />
        <Route path="/admin/access/history" element={<AccessHistory />} />
        <Route path="/admin/log" element={<AuditLog />} />
        <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
        <Route path="/support" element={<Navigate to="/admin" replace />} />
        <Route path="/support/join/:token" element={<Join />} />
      </Route>
    </Routes>
  );
}
