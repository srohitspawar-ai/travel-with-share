import { Suspense, lazy } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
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
const ContactSupport = lazy(() => import("@/pages/ContactSupport"));
const CompanyApp = lazy(() => import("@/company/CompanyApp"));

/** The team's website is a separate part: customers never download it. */
const isCompany = (path: string) => /^\/(admin|support)(\/|$)/i.test(path);

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  if (isCompany(useLocation().pathname))
    return (
      <ClerkAuthProvider>
        <Suspense fallback={<div className="min-h-svh bg-background" />}><CompanyApp /></Suspense>
        <Toaster />
      </ClerkAuthProvider>
    );
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />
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
