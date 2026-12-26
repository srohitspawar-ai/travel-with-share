import { Suspense, lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import AppShell, { RequireAuth } from "@/components/AppShell";
import Home from "@/pages/Home";
// In the first download, so the emergency numbers open even when the internet is gone.
import { RoadHelp, RoadHelpList } from "@/pages/RoadHelp";
import { SignInPage, SignUpPage } from "@/pages/AuthPages";

// Each page is its own file, downloaded when first opened.
const FindRide = lazy(() => import("@/pages/FindRide"));
const Now = lazy(() => import("@/pages/Now"));
const Profile = lazy(() => import("@/pages/Profile"));
const Explore = lazy(() => import("@/pages/Explore"));
const Broadcast = lazy(() => import("@/pages/Broadcast"));
const Matches = lazy(() => import("@/pages/Matches"));
const Requests = lazy(() => import("@/pages/Requests"));
const RequestDetail = lazy(() => import("@/pages/RequestDetail"));
const MyRides = lazy(() => import("@/pages/MyRides"));
const SharedRide = lazy(() => import("@/pages/SharedRide"));
const Privacy = lazy(() => import("@/pages/Privacy"));
const TrackTrip = lazy(() => import("@/pages/TrackTrip"));
const Goods = lazy(() => import("@/pages/Goods"));
const GoodsParcel = lazy(() => import("@/pages/GoodsParcel"));
const AdminHome = lazy(() => import("@/company/pages/Dashboard"));
const AdminShell = lazy(() => import("@/company/Shell"));
const Customers = lazy(() => import("@/pages/admin/Customers"));
const Trips = lazy(() => import("@/pages/admin/Trips"));
const Help = lazy(() => import("@/pages/admin/Help"));
const HotelStars = lazy(() => import("@/pages/admin/HotelStars"));
const Join = lazy(() => import("@/pages/admin/Join"));
const ContactSupport = lazy(() => import("@/pages/ContactSupport"));
const Reports = lazy(() => import("@/pages/admin/Reports"));
const Documents = lazy(() => import("@/pages/admin/Documents"));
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

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />
        {/* The team's own website: own address, login and menu. */}
        <Route element={<Suspense fallback={<div className="min-h-svh bg-background" />}><AdminShell /></Suspense>}>
          <Route path="/admin" element={<AdminHome />} />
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
        <Route element={<AppShell />}>
          <Route path="/" element={<Home />} />
          <Route path="/help" element={<RoadHelp />} />
          <Route path="/help/:kind" element={<RoadHelpList />} />
          <Route path="/find" element={<FindRide />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/ride/:id" element={<SharedRide />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/track/:token" element={<TrackTrip />} />
          <Route path="/broadcast" element={<RequireAuth><Broadcast /></RequireAuth>} />
          <Route path="/matches" element={<RequireAuth><Matches /></RequireAuth>} />
          <Route path="/requests" element={<RequireAuth><Requests /></RequireAuth>} />
          <Route path="/requests/:id" element={<RequireAuth><RequestDetail /></RequireAuth>} />
          <Route path="/my-rides" element={<RequireAuth><MyRides /></RequireAuth>} />
          <Route path="/now" element={<RequireAuth><Now /></RequireAuth>} />
          <Route path="/contact-support" element={<RequireAuth><ContactSupport /></RequireAuth>} />
          <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
          <Route path="/goods" element={<RequireAuth><Goods /></RequireAuth>} />
          <Route path="/goods/parcels/:id" element={<RequireAuth><GoodsParcel /></RequireAuth>} />
          {/* Older alerts still point here. */}
          <Route path="/goods/admin" element={<Navigate to="/admin/documents" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toaster />
    </ClerkAuthProvider>
  );
}
