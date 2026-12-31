import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IconBox, Rows } from "@/components/bits";
import { Btn, Row, T } from "@/components/ui";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import { registerForPush } from "@/lib/push";
import { C, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import type { Place, RideAlert } from "@/lib/types";

const KEY = ["ride-alerts"];
const short = (p: Place) => p.label.split(",")[0];
const close = (a: Place, b: Place) => Math.abs(a.point.lat - b.point.lat) < 0.005 && Math.abs(a.point.lng - b.point.lng) < 0.005;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const until = (iso: string) => `${new Date(iso).getDate()} ${MONTHS[new Date(iso).getMonth()]}`;

const useRideAlerts = () => useQuery({ queryKey: KEY, queryFn: () => apiGet<RideAlert[]>("/ride-alerts"), retry: false });

/** No ride was found: offer to tell the person when one comes. */
export default function NoRides({ from, to, vehicle }: { from: Place; to: Place; vehicle: RideAlert["vehicle"] }) {
  const qc = useQueryClient();
  const router = useRouter();
  const alerts = useRideAlerts();
  const waiting = alerts.data?.some((a) => close(a.pickup, from) && close(a.destination, to) && a.vehicle === vehicle);
  const add = useMutation({
    mutationFn: () => apiPost<RideAlert>("/ride-alerts", { pickup: from, destination: to, vehicle }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
    onError: (e) => toast.error(errorMessage(e, "Could not save this. Try again.")),
  });
  const place = (p: Place) => encodeURIComponent(JSON.stringify(p));
  return (
    <View style={{ gap: 12 }} testID="find-results-empty">
      {waiting ? (
        <View testID="ride-alert-done" accessibilityLiveRegion="polite" style={{ gap: 6, borderRadius: 20, borderWidth: 1, borderColor: tint(C.emerald, 0.6), backgroundColor: tint(C.emerald, 0.1), padding: 18 }}>
          <T v="h2" color={C.emeraldText}>Done. We will tell you.</T>
          <T v="small" color="#CBD5E1">{`You get an alert for ${short(from)} → ${short(to)} for the next 30 days.`}</T>
        </View>
      ) : (
        <View style={{ gap: 12, borderRadius: 20, borderWidth: 1, borderColor: "#0284C7", backgroundColor: C.panel, padding: 18 }}>
          <IconBox icon="bell-outline" color={C.sky} />
          <T v="h2">No rides on this route yet</T>
          <T v="small" color="#CBD5E1">We can tell you when someone publishes one.</T>
          <Btn testID="ride-alert-add" big icon="bell" label="Tell me when a ride comes" loading={add.isPending} onPress={() => { add.mutate(); void registerForPush(); }} />
        </View>
      )}
      <Btn testID="find-publish-own" big variant="outline" label="Publish my own ride" onPress={() => router.push(`/broadcast?from=${place(from)}&to=${place(to)}` as Href)} />
    </View>
  );
}

/** Every route the person waits for, each with its own Stop. */
export function WaitingRoutes() {
  const qc = useQueryClient();
  const alerts = useRideAlerts();
  const stop = useMutation({
    mutationFn: (id: string) => apiDelete(`/ride-alerts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
    onError: (e) => toast.error(errorMessage(e, "Could not stop this. Try again.")),
  });
  if (!alerts.data?.length) return null;
  return (
    <View style={{ gap: 10 }} testID="waiting-routes">
      <T v="h2">Routes I am waiting for</T>
      <Rows>
        {alerts.data.map((a, i) => (
          <Row key={a.id} testID={`waiting-${a.id}`} style={{ paddingLeft: 16, paddingRight: 4, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
            <View style={{ flex: 1 }}>
              <T v="h3">{`${short(a.pickup)} → ${short(a.destination)}`}</T>
              <T v="small">{`${a.vehicle ? `${{ car: "Car", bike: "Bike", cab: "Cab" }[a.vehicle]} only, until` : "Until"} ${until(a.expires_at)}`}</T>
            </View>
            <Pressable testID={`waiting-stop-${a.id}`} accessibilityRole="button" accessibilityLabel={`Stop alerts for ${short(a.pickup)} to ${short(a.destination)}`} disabled={stop.isPending} onPress={() => stop.mutate(a.id)} style={{ minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center" }}>
              <T v="h3" color={C.roseText}>Stop</T>
            </Pressable>
          </Row>
        ))}
      </Rows>
    </View>
  );
}
