import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import JoinRideButton from "@/components/JoinRideButton";
import PlacePicker from "@/components/PlacePicker";
import NoRides, { WaitingRoutes } from "@/components/RideAlerts";
import RideCard from "@/components/RideCard";
import { Passengers, ReportRide } from "@/components/RideParts";
import { Btn, Chip, Loading, Row, Screen, styles, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { errorMessage, formatKm, formatMoney } from "@/lib/format";
import { C, tint } from "@/lib/theme";
import type { Place, RideSearchResult } from "@/lib/types";

const BASIS: Record<string, string> = { seat: "price set by the ride owner", booked: "from the booked fare", estimate: "from the cab estimate", fuel: "fuel share" };

const VEHICLES = [["", "Any"], ["car", "Car"], ["bike", "Bike"], ["cab", "Cab"]] as const;
interface Query { from: Place; to: Place; vehicle: "" | "car" | "bike" | "cab" }

export default function FindRide() {
  const router = useRouter();
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [seats, setSeats] = useState(1);
  const [vehicle, setVehicle] = useState<Query["vehicle"]>("");
  const [query, setQuery] = useState<Query | null>(null);

  const mySeats = (r: RideSearchResult) => Math.min(seats, Math.max(1, r.ride.seats_available));
  const results = useQuery({
    queryKey: ["ride-search", query],
    queryFn: () => {
      const q = query!;
      const p = `from_lat=${q.from.point.lat}&from_lng=${q.from.point.lng}&to_lat=${q.to.point.lat}&to_lng=${q.to.point.lng}&seats=1${q.vehicle ? `&vehicle=${q.vehicle}` : ""}`;
      return apiGet<RideSearchResult[]>(`/rides/search?${p}`);
    },
    enabled: !!query,
    refetchInterval: 30_000,
  });
  const canSearch = !!from && !!to;

  return (
    <Screen testID="find-ride-screen" onRefresh={query ? () => void results.refetch() : undefined} refreshing={results.isRefetching}>
      <View style={{ gap: 4 }}>
        <T v="h1">Find a ride going your way</T>
        <T v="small">Choose From and To, then tap Search rides.</T>
      </View>

      <View style={{ gap: 12, padding: 14, borderRadius: 20, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border }} testID="find-ride-form">
        <PlacePicker id="pickup" title="From" accent={C.sky} value={from} onChange={setFrom} near={to?.point} />
        <Pressable testID="find-swap-button" accessibilityLabel="Swap from and to" onPress={() => { setFrom(to); setTo(from); }} style={{ alignSelf: "center", padding: 8, borderRadius: 20, backgroundColor: C.input }}>
          <Feather name="repeat" size={16} color={C.text} />
        </Pressable>
        <PlacePicker id="destination" title="To" accent={C.emerald} value={to} onChange={setTo} near={from?.point} />

        <T v="h3">Vehicle</T>
        <View style={styles.wrapRow}>
          {VEHICLES.map(([v, label]) => (
            <Chip key={label} testID={`find-vehicle-${v || "any"}`} label={label} active={vehicle === v} onPress={() => setVehicle(v)} />
          ))}
        </View>
        <Btn testID="find-search-button" label="Search rides" icon="search" big disabled={!canSearch} loading={results.isFetching} onPress={() => canSearch && setQuery({ from: from!, to: to!, vehicle })} />
        {!canSearch ? <T v="tiny">Choose where you start and where you're going.</T> : null}
      </View>

      {query ? (
        <View style={{ gap: 10 }} testID="find-results">
          <T v="label" testID="find-results-count">{results.data ? `${results.data.length} ride${results.data.length === 1 ? "" : "s"} found` : "Searching…"}</T>
          {results.isLoading ? <Loading /> : null}
          {results.isError ? <T v="small" color={C.roseText}>{errorMessage(results.error, "Could not search rides right now")}</T> : null}
          {results.data && results.data.length === 0 ? (
            <NoRides from={query.from} to={query.to} vehicle={query.vehicle || null} />
          ) : null}
          {results.data?.map((r) => (
            <RideCard
              key={r.ride.id}
              ride={r.ride}
              testID={`find-result-${r.ride.id}`}
              action={
                <View style={{ gap: 10 }}>
                  <View style={styles.wrapRow}>
                    {r.on_the_way || r.part_of_route ? (
                      <View testID={`find-result-on-the-way-${r.ride.id}`} style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: tint(C.indigo, 0.18) }}>
                        <T v="tiny" color={C.indigoText}>{r.part_of_route ? "Covers part of your route" : "Passes your route"}</T>
                      </View>
                    ) : null}
                    <T v="tiny">{r.part_of_route ? `Shares about ${formatKm(r.shared_km ?? 0)} of your route` : `Start ${formatKm(r.from_km)} from you · drop ${formatKm(r.to_km)} from your destination`}</T>
                  </View>
                  {r.cost_basis === "seat" ? null : r.share_cost_per_seat != null ? (
                    <T v="small" testID={`find-result-cost-${r.ride.id}`}>
                      {"Expected sharing cost "}
                      <T v="mono" color={C.emeraldText} style={{ fontSize: 17 }}>{formatMoney(r.share_cost_per_seat, r.ride.currency)}</T>
                      {` / seat · ${BASIS[r.cost_basis ?? "estimate"]}`}
                    </T>
                  ) : (
                    <T v="small">No price set — ask in chat</T>
                  )}
                  {r.ride.participation !== "join" && r.passengers ? <Passengers people={r.passengers} testID={`find-passengers-${r.ride.id}`} /> : null}
                  {r.my_request_id ? (
                    <Btn testID={`find-open-request-${r.ride.id}`} label={r.my_request_status === "pending" ? "Request sent · waiting — Open" : r.my_request_status === "accepted" ? "Accepted — waiting to be confirmed" : "Confirmed — travelling together"} icon="arrow-right" variant="outline" onPress={() => router.push(`/requests/${r.my_request_id}` as Href)} />
                  ) : (
                    <>
                      <Row style={{ justifyContent: "space-between" }}><T v="small">Seats you need</T><Row><Btn testID="find-seats-decrement" label="−" accessibilityLabel="Fewer seats" variant="outline" onPress={() => setSeats(Math.max(1, mySeats(r) - 1))} style={{ width: 48 }} /><T v="h2" testID="find-seats-value" style={{ minWidth: 26, textAlign: "center" }}>{String(mySeats(r))}</T><Btn testID="find-seats-increment" label="+" accessibilityLabel="More seats" variant="outline" onPress={() => setSeats(Math.min(r.ride.seats_available, mySeats(r) + 1))} style={{ width: 48 }} /></Row></Row>
                      <JoinRideButton result={r} from={query.from} to={query.to} seats={mySeats(r)} testID={`find-join-${r.ride.id}`} />
                    </>
                  )}
                  <ReportRide rideId={r.ride.id} />
                </View>
              }
            />
          ))}
        </View>
      ) : null}

      <WaitingRoutes />
    </Screen>
  );
}
