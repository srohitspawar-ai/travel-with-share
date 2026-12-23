import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import AppShell, { RequireAuth } from "@/components/AppShell";
import FindRide from "@/pages/FindRide";
import Explore from "@/pages/Explore";
import Broadcast from "@/pages/Broadcast";
import Matches from "@/pages/Matches";
import Requests from "@/pages/Requests";
import RequestDetail from "@/pages/RequestDetail";
import MyRides from "@/pages/MyRides";
import SharedRide from "@/pages/SharedRide";
import Privacy from "@/pages/Privacy";
import TrackTrip from "@/pages/TrackTrip";
import Goods from "@/pages/Goods";
import GoodsParcel from "@/pages/GoodsParcel";
import GoodsAdmin from "@/pages/GoodsAdmin";
import { SignInPage, SignUpPage } from "@/pages/AuthPages";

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
