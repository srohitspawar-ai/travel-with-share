import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import DateTimeField from "@/components/DateTimeField";
import JoinRideButton from "@/components/JoinRideButton";
import PlacePicker from "@/components/PlacePicker";
import RideCard from "@/components/RideCard";
import { Btn, Chip, Empty, Loading, Row, Screen, styles, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { errorMessage, formatKm, formatMoney } from "@/lib/format";
import { C, tint } from "@/lib/theme";
import type { Place, RideSearchResult } from "@/lib/types";

const RADII = [2, 5, 10, 20, 50];
const BASIS: Record<string, string> = { booked: "from the booked fare", estimate: "from the cab estimate", fuel: "fuel share" };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type DateChoice = "any" | "today" | "tomorrow" | "pick";
const VEHICLES = [["", "Any"], ["car", "Car"], ["bike", "Bike"], ["cab", "Cab"]] as const;
interface Query { from: Place; to: Place; date: string; seats: number; radius: number; vehicle: "" | "car" | "bike" | "cab"; after: string }

export default function FindRide() {
  const router = useRouter();
  const { user } = useAuth();
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [dateChoice, setDateChoice] = useState<DateChoice>("any");
  const [picked, setPicked] = useState(() => new Date(Date.now() + 2 * 86400_000));
  const [seats, setSeats] = useState(1);
  const [radius, setRadius] = useState(10);
  const [vehicle, setVehicle] = useState<Query["vehicle"]>("");
  const [afterOn, setAfterOn] = useState(false);
  const [after, setAfter] = useState(() => new Date());
  const [query, setQuery] = useState<Query | null>(null);

  const dateValue = () => {
    const now = new Date();
    if (dateChoice === "today") return ymd(now);
    if (dateChoice === "tomorrow") return ymd(new Date(now.getTime() + 86400_000));
    if (dateChoice === "pick") return ymd(picked);
    return "";
  };
  const results = useQuery({
    queryKey: ["ride-search", query],
    queryFn: () => {
      const q = query!;
      const p = `from_lat=${q.from.point.lat}&from_lng=${q.from.point.lng}&to_lat=${q.to.point.lat}&to_lng=${q.to.point.lng}&from_radius_km=${q.radius}&to_radius_km=${q.radius}&seats=${q.seats}${q.date ? `&date=${q.date}` : ""}${q.vehicle ? `&vehicle=${q.vehicle}` : ""}${q.after ? `&leaving_after=${q.after}` : ""}`;
      return apiGet<RideSearchResult[]>(`/rides/search?${p}`);
    },
    enabled: !!query,
    refetchInterval: 30_000,
  });
  const canSearch = !!from && !!to;

  return (
    <Screen testID="find-ride-screen" onRefresh={query ? () => void results.refetch() : undefined} refreshing={results.isRefetching}>
      <View style={{ gap: 4 }}>
        <T v="label" color={C.emeraldText}>No booking · no car needed</T>
        <T v="h1">{`Find a ride going your way${user?.name ? `, ${user.name.split(" ")[0]}` : ""}`}</T>
        <T v="small">Search rides other travellers already published — Pune to Mumbai, airport to office — and ask to join.</T>
      </View>

      <View style={{ gap: 12, padding: 14, borderRadius: 20, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border }} testID="find-ride-form">
        <PlacePicker id="pickup" title="From" accent={C.sky} value={from} onChange={setFrom} near={to?.point} />
        <Pressable testID="find-swap-button" accessibilityLabel="Swap from and to" onPress={() => { setFrom(to); setTo(from); }} style={{ alignSelf: "center", padding: 8, borderRadius: 20, backgroundColor: C.input }}>
          <Feather name="repeat" size={16} color={C.text} />
        </Pressable>
        <PlacePicker id="destination" title="To" accent={C.emerald} value={to} onChange={setTo} near={from?.point} />

        <T v="h3">Travel date</T>
        <View style={styles.wrapRow}>
          {(["any", "today", "tomorrow", "pick"] as const).map((d) => (
            <Chip key={d} testID={`find-date-${d}`} label={d === "any" ? "Any date" : d === "today" ? "Today" : d === "tomorrow" ? "Tomorrow" : "Pick a date"} active={dateChoice === d} onPress={() => setDateChoice(d)} />
          ))}
        </View>
        {dateChoice === "pick" ? <DateTimeField testID="find-date-picker" label="Date" value={picked} onChange={setPicked} /> : null}

        <Row style={{ justifyContent: "space-between" }}>
          <T v="h3">Seats needed</T>
          <Row>
            <Btn testID="find-seats-decrement" label="−" variant="outline" onPress={() => setSeats(Math.max(1, seats - 1))} style={{ width: 44 }} />
            <T v="h2" testID="find-seats-value" style={{ minWidth: 26, textAlign: "center" }}>{String(seats)}</T>
            <Btn testID="find-seats-increment" label="+" variant="outline" onPress={() => setSeats(Math.min(6, seats + 1))} style={{ width: 44 }} />
          </Row>
        </Row>
        <T v="h3">Search within</T>
        <View style={styles.wrapRow}>
          {RADII.map((r) => (
            <Chip key={r} testID={`find-radius-${r}`} label={`${r} km`} active={radius === r} onPress={() => setRadius(r)} />
          ))}
        </View>
        <T v="h3">Vehicle</T>
        <View style={styles.wrapRow}>
          {VEHICLES.map(([v, label]) => (
            <Chip key={label} testID={`find-vehicle-${v || "any"}`} label={label} active={vehicle === v} onPress={() => setVehicle(v)} />
          ))}
        </View>
        <T v="h3">Leaving after</T>
        <View style={styles.wrapRow}>
          <Chip testID="find-after-any" label="Any time" active={!afterOn} onPress={() => setAfterOn(false)} />
          <Chip testID="find-after-pick" label="Pick a time" active={afterOn} onPress={() => setAfterOn(true)} />
        </View>
        {afterOn ? <DateTimeField testID="find-after-picker" label="Time" timeOnly value={after} onChange={setAfter} /> : null}
        <Btn testID="find-search-button" label="Search rides" icon="search" big disabled={!canSearch} loading={results.isFetching} onPress={() => canSearch && setQuery({ from: from!, to: to!, date: dateValue(), seats, radius, vehicle, after: afterOn ? `${String(after.getHours()).padStart(2, "0")}:${String(after.getMinutes()).padStart(2, "0")}` : "" })} />
        {!canSearch ? <T v="tiny">Choose where you start and where you're going.</T> : null}
      </View>

      {query ? (
        <View style={{ gap: 10 }} testID="find-results">
          <T v="label" testID="find-results-count">{results.data ? `${results.data.length} ride${results.data.length === 1 ? "" : "s"} found` : "Searching…"}</T>
          {results.isLoading ? <Loading /> : null}
          {results.isError ? <T v="small" color={C.roseText}>{errorMessage(results.error, "Could not search rides right now")}</T> : null}
          {results.data && results.data.length === 0 ? (
            <Empty testID="find-results-empty" title="No published rides on this route yet" body="Try a wider search distance or another date — or publish that you're looking for a ride so drivers going your way can find you." cta={{ label: "Publish my trip", href: "/broadcast?as=join" }} />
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
                        <T v="tiny" color="#C7D2FE">{r.part_of_route ? "Covers part of your route" : "Passes your route"}</T>
                      </View>
                    ) : null}
                    <T v="tiny">{r.part_of_route ? `Starts ${formatKm(r.from_km)} off your route · ends ${formatKm(r.to_km)} off your route` : `Start ${formatKm(r.from_km)} from you · drop ${formatKm(r.to_km)} from your destination`}</T>
                  </View>
                  {r.share_cost_per_seat != null ? (
                    <T v="small" testID={`find-result-cost-${r.ride.id}`}>
                      {"Expected sharing cost "}
                      <T v="mono" color={C.emeraldText} style={{ fontSize: 17 }}>{formatMoney(r.share_cost_per_seat, r.ride.currency)}</T>
                      {` / seat · ${BASIS[r.cost_basis ?? "estimate"]} — final amount agreed together`}
                    </T>
                  ) : (
                    <T v="small">Cost to be agreed together</T>
                  )}
                  {r.my_request_id ? (
                    <Btn testID={`find-open-request-${r.ride.id}`} label={r.my_request_status === "pending" ? "Request sent · waiting — Open" : r.my_request_status === "accepted" ? "Accepted — chat & agree fare" : "Confirmed — travelling together"} icon="arrow-right" variant="outline" onPress={() => router.push(`/requests/${r.my_request_id}` as Href)} />
                  ) : (
                    <JoinRideButton result={r} from={query.from} to={query.to} seats={query.seats} testID={`find-join-${r.ride.id}`} />
                  )}
                </View>
              }
            />
          ))}
        </View>
      ) : (
        <Btn testID="find-explore-link" label="Or browse everyone who's travelling" icon="compass" variant="outline" onPress={() => router.push("/explore")} />
      )}
    </Screen>
  );
}
