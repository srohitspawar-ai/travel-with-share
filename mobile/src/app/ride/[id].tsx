import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import InterestButton from "@/components/InterestButton";
import RideCard from "@/components/RideCard";
import ShareRideButton from "@/components/ShareRideButton";
import { Empty, Loading, Screen } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/auth";
import type { Ride } from "@/lib/types";

/** A shared ride opened from a link or an alert. */
export default function SharedRide() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const q = useQuery({ queryKey: ["ride", id], queryFn: () => apiGet<Ride>(`/rides/${id}`), retry: false });
  if (q.isLoading) return <Screen><Loading /></Screen>;
  if (!q.data || q.isError || q.data.status === "cancelled" || q.data.status === "completed")
    return <Screen testID="shared-ride-screen"><Empty testID="shared-ride-unavailable" title="This ride is no longer available" body="It may have been cancelled, filled up or is only open to some travellers." cta={{ label: "Find other rides", href: "/find" }} /></Screen>;
  const r = q.data;
  const mine = r.owner_id === me;
  return (
    <Screen testID="shared-ride-screen">
      <RideCard ride={r} invite testID="shared-ride-card" action={mine ? <ShareRideButton id={r.id} participation={r.participation} from={r.pickup.label} to={r.destination.label} testID="shared-ride-share" /> : <InterestButton ride={r} testID="shared-ride-interest" />} />
    </Screen>
  );
}
