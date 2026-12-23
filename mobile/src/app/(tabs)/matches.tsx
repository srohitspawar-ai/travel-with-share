import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import InterestButton from "@/components/InterestButton";
import MapView from "@/components/MapView";
import RadiusSelector from "@/components/RadiusSelector";
import RideCard from "@/components/RideCard";
import ShareRideButton from "@/components/ShareRideButton";
import { Btn, Card, Chip, Empty, Loading, Pill, Row, Screen, styles, T } from "@/components/ui";
import { apiGet, apiPatch } from "@/lib/api";
import { fareShare } from "@/lib/fareShare";
import { CONN_TONE, CONNECTION_STATUS_LABELS, errorMessage, formatDeparture, formatKm, formatMoney, shortPlace, windowLabel } from "@/lib/format";
import { C } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { useDebounced } from "@/lib/useDebounced";
import type { Match, Ride, RidePreferences } from "@/lib/types";

const DETOURS = [0.5, 1, 2, 3, 5, 10];

function Metric({ label, value, good, testID }: { label: string; value: string; good: boolean; testID: string }) {
  return (
    <View style={{ flexBasis: "31%", flexGrow: 1, borderWidth: 1, borderColor: C.border, backgroundColor: C.input, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6 }}>
      <T v="tiny" color={C.dim} style={{ fontSize: 10 }}>{label.toUpperCase()}</T>
      <T v="mono" testID={testID} color={good ? C.emeraldText : C.amberText} style={{ fontSize: 13 }}>{value}</T>
    </View>
  );
}

function MatchCard({ match, myRide, selected, onSelect }: { match: Match; myRide: Ride; selected: boolean; onSelect: () => void }) {
  const router = useRouter();
  const b = match.breakdown;
  const p = myRide.preferences;
  const share = fareShare(match, myRide);
  const id = match.ride.id;
  const scoreColor = b.score >= 70 ? C.emerald : b.score >= 45 ? C.sky : C.amber;
  return (
    <RideCard
      ride={match.ride}
      invite
      selected={selected}
      testID={`match-card-${id}`}
      action={
        <View style={{ gap: 10 }}>
          {share?.fixed ? (
            <View testID={`match-fare-${id}`} style={{ borderWidth: 1, borderColor: C.emerald, borderRadius: 12, padding: 12, gap: 2 }}>
              <T v="tiny" color={C.emeraldText}>{share.youJoin ? "You pay if you join" : "They pay you"}</T>
              <T v="h1">{formatMoney(share.total, match.ride.currency)}</T>
              <T v="tiny">{`${formatMoney(share.price, match.ride.currency)} per seat × ${share.seatsWanted} · ${share.left} of ${share.seats} seats left`}</T>
            </View>
          ) : null}
          {share && !share.fixed ? (
            <View testID={`match-fare-${id}`} style={{ borderWidth: 1, borderColor: C.emerald, borderRadius: 12, padding: 12, gap: 2 }}>
              <T v="tiny" color={C.emeraldText}>{`${share.youJoin ? "You pay if you join" : "Each person pays"}${share.estimate ? " (estimate)" : ""}`}</T>
              <T v="h1">{formatMoney(share.each, match.ride.currency)}</T>
              <T v="tiny">{`Total ${formatMoney(share.total, match.ride.currency)} split between ${share.people} people · ${share.joined} of ${share.seats} seats taken`}</T>
              {share.allSeats > share.people ? <T v="tiny" color={C.dim}>{`If all seats fill: ${formatMoney(share.eachIfFull, match.ride.currency)} each`}</T> : null}
            </View>
          ) : null}
          <Row>
            <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 3, borderColor: scoreColor, alignItems: "center", justifyContent: "center" }}>
              <T v="h3" testID={`match-score-${id}`}>{String(Math.round(b.score))}</T>
            </View>
            <T v="tiny" style={{ flex: 1 }}>Match score · best order: {b.drop_order.replaceAll("A", "you").replaceAll("B", match.ride.owner_name)}</T>
            <Chip testID={`match-show-on-map-${id}`} label={selected ? "On map" : "Show on map"} active={selected} color={C.indigo} onPress={onSelect} />
          </Row>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Metric testID={`match-overlap-${id}`} label="Route overlap" value={`${Math.round(b.route_overlap_pct)}%`} good={b.route_overlap_pct >= 60} />
            <Metric testID={`match-dest-${id}`} label="Destination" value={formatKm(b.dest_distance_km)} good={b.dest_distance_km * 1000 <= p.dest_radius_m / 2} />
            <Metric testID={`match-pickup-${id}`} label="Pickup" value={formatKm(b.pickup_distance_km)} good={b.pickup_distance_km * 1000 <= p.pickup_radius_m / 2} />
            <Metric testID={`match-detour-${id}`} label="Extra detour" value={formatKm(b.detour_km)} good={b.detour_km <= p.max_detour_km / 2} />
            <Metric testID={`match-direction-${id}`} label="Direction" value={`${Math.round(b.direction_diff_deg)}° apart`} good={b.direction_diff_deg <= 30} />
            <Metric testID={`match-time-${id}`} label="Departure gap" value={`${Math.round(b.departure_gap_min)} min`} good={b.departure_gap_min <= 20} />
          </View>
          {match.connection_status ? (
            <Row style={{ justifyContent: "space-between" }}>
              <Pill testID={`match-connection-status-${id}`} label={CONNECTION_STATUS_LABELS[match.connection_status]} tone={CONN_TONE[match.connection_status]} />
              <Btn testID={`match-open-request-${id}`} label="Open request" icon="arrow-right" variant="outline" onPress={() => router.push(`/requests/${match.connection_id}` as Href)} />
            </Row>
          ) : (
            <InterestButton ride={match.ride} fromRideId={myRide.id} testID={`match-send-request-${id}`} />
          )}
        </View>
      }
    />
  );
}

export default function Matches() {
  const router = useRouter();
  const params = useLocalSearchParams<{ ride?: string }>();
  const qc = useQueryClient();
  const mine = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const activeRides = (mine.data ?? []).filter((r) => r.status === "active" || r.status === "full");
  const rideId = params.ride ?? activeRides[0]?.id ?? null;
  const ride = activeRides.find((r) => r.id === rideId) ?? (mine.data ?? []).find((r) => r.id === rideId) ?? null;

  const [prefs, setPrefs] = useState<RidePreferences | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    setPrefs(ride ? ride.preferences : null);
    setSelected(null);
    // only when switching rides
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride?.id]);

  const debounced = useDebounced(prefs, 300);
  const matches = useQuery({
    queryKey: ["matches", ride?.id, debounced],
    queryFn: () => apiGet<Match[]>(`/rides/${ride!.id}/matches?dest_radius_m=${debounced!.dest_radius_m}&pickup_radius_m=${debounced!.pickup_radius_m}&max_detour_km=${debounced!.max_detour_km}&time_window_min=${debounced!.time_window_min}`),
    enabled: !!ride && !!debounced,
    refetchInterval: 30_000,
  });
  const save = useMutation({
    mutationFn: () => apiPatch<Ride>(`/rides/${ride!.id}`, { preferences: prefs }),
    onSuccess: () => {
      toast.success("Search radius saved for this ride");
      qc.invalidateQueries({ queryKey: ["rides"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const sel = matches.data?.find((m) => m.ride.id === selected);
  const points = useMemo(
    () => (ride ? [{ point: ride.pickup.point, color: C.sky, label: "Your pickup" }, { point: ride.destination.point, color: C.emerald, label: "Your destination" }, ...(sel ? [{ point: sel.ride.pickup.point, color: C.indigo, label: `${sel.ride.owner_name} pickup` }, { point: sel.ride.destination.point, color: C.indigo, label: `${sel.ride.owner_name} destination` }] : [])] : []),
    [ride, sel],
  );
  const circles = useMemo(() => (ride && prefs ? [{ center: ride.pickup.point, radius_m: prefs.pickup_radius_m, color: C.sky }, { center: ride.destination.point, radius_m: prefs.dest_radius_m, color: C.emerald }] : []), [ride, prefs]);
  const lines = useMemo(() => (ride ? [{ coords: ride.route.geometry, color: C.sky }, ...(sel ? [{ coords: sel.ride.route.geometry, color: C.indigo, dashed: true }] : [])] : []), [ride, sel]);

  if (mine.isLoading) return <Screen><Loading /></Screen>;
  if (mine.isSuccess && activeRides.length === 0 && !ride)
    return (
      <Screen testID="matches-screen">
        <T v="h1">Matches</T>
        <Empty testID="matches-no-ride" title="Broadcast a ride first" body="Matches are found for your own broadcast — tell us where you're going and when." cta={{ label: "Broadcast a ride", href: "/broadcast" }} />
      </Screen>
    );
  const dirty = !!ride && !!prefs && JSON.stringify(prefs) !== JSON.stringify(ride.preferences);

  return (
    <Screen testID="matches-screen" onRefresh={() => void matches.refetch()} refreshing={matches.isRefetching}>
      <View>
        <T v="h1">Matches</T>
        <T v="small">Travellers heading your way, ranked by route fit.</T>
      </View>
      {activeRides.length > 1 ? (
        <View style={styles.wrapRow} testID="matches-ride-select">
          {activeRides.map((r) => (
            <Chip key={r.id} testID={`matches-ride-option-${r.id}`} label={`${shortPlace(r.pickup.label)} → ${shortPlace(r.destination.label)} · ${formatDeparture(r.departure_at)}`} active={r.id === rideId} onPress={() => router.setParams({ ride: r.id })} />
          ))}
        </View>
      ) : ride ? (
        <T v="h3" testID="matches-ride-title">{`${shortPlace(ride.pickup.label)} → ${shortPlace(ride.destination.label)}`}</T>
      ) : null}

      {ride && prefs ? (
        <>
          {ride.status === "active" ? <ShareRideButton id={ride.id} participation={ride.participation} from={ride.pickup.label} to={ride.destination.label} testID="matches-share" /> : null}
          <MapView testID="matches-map" height={230} points={points} circles={circles} lines={lines} />
          <Card>
            <RadiusSelector key={`d-${ride.id}`} id="match-destination" label="Destination search radius" value={prefs.dest_radius_m} onChange={(m) => setPrefs({ ...prefs, dest_radius_m: m })} color={C.emerald} />
            <RadiusSelector key={`p-${ride.id}`} id="match-pickup" label="Pickup search radius" value={prefs.pickup_radius_m} onChange={(m) => setPrefs({ ...prefs, pickup_radius_m: m })} color={C.sky} />
            <T v="h3">Maximum extra detour</T>
            <View style={styles.wrapRow}>
              {DETOURS.map((d) => (
                <Chip key={d} testID={`match-detour-chip-${d}`} label={`${d} km`} color={C.amber} active={prefs.max_detour_km === d} onPress={() => setPrefs({ ...prefs, max_detour_km: d })} />
              ))}
            </View>
            <T v="h3">Departure flexibility</T>
            <View style={styles.wrapRow}>
              {[15, 30, 60, 120, 240, 480].map((w) => (
                <Chip key={w} testID={`match-window-chip-${w}`} label={windowLabel(w)} active={prefs.time_window_min === w} onPress={() => setPrefs({ ...prefs, time_window_min: w })} />
              ))}
            </View>
            {dirty ? <Btn testID="matches-save-prefs-button" label="Save these settings for this ride" icon="save" variant="outline" loading={save.isPending} onPress={() => save.mutate()} /> : null}
          </Card>
          <Row style={{ justifyContent: "space-between" }}>
            <T v="label" testID="matches-count">{matches.data ? `${matches.data.length} match${matches.data.length === 1 ? "" : "es"}` : "Searching…"}</T>
          </Row>
          {matches.isError ? <T v="small" color={C.roseText}>{errorMessage(matches.error, "Could not load matches")}</T> : null}
          {matches.isLoading ? <Loading /> : null}
          {matches.data && matches.data.length === 0 ? <Empty testID="matches-empty" title="No matching travellers yet" body="Widen the destination or pickup radius, or allow more detour. New broadcasts appear here automatically." /> : null}
          {matches.data?.map((m) => (
            <MatchCard key={m.ride.id} match={m} myRide={{ ...ride, preferences: prefs }} selected={selected === m.ride.id} onSelect={() => setSelected(selected === m.ride.id ? null : m.ride.id)} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}
