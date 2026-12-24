import { lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import AppShell, { RequireAuth } from "@/components/AppShell";
import FindRide from "@/pages/FindRide";
import { SignInPage, SignUpPage } from "@/pages/AuthPages";

// Each page is its own file, downloaded when first opened.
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
const GoodsAdmin = lazy(() => import("@/pages/GoodsAdmin"));

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <ClerkAuthProvider>
      <Routes>
        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />
        <Route element={<AppShell />}>
          <Route path="/" element={<FindRide />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/ride/:id" element={<SharedRide />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/track/:token" element={<TrackTrip />} />
          <Route path="/broadcast" element={<RequireAuth><Broadcast /></RequireAuth>} />
          <Route path="/matches" element={<RequireAuth><Matches /></RequireAuth>} />
          <Route path="/requests" element={<RequireAuth><Requests /></RequireAuth>} />
          <Route path="/requests/:id" element={<RequireAuth><RequestDetail /></RequireAuth>} />
          <Route path="/my-rides" element={<RequireAuth><MyRides /></RequireAuth>} />
          <Route path="/goods" element={<RequireAuth><Goods /></RequireAuth>} />
          <Route path="/goods/parcels/:id" element={<RequireAuth><GoodsParcel /></RequireAuth>} />
          <Route path="/goods/admin" element={<RequireAuth><GoodsAdmin /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toaster />
    </ClerkAuthProvider>
  );
}
