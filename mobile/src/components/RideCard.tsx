import { View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { badgeLabel, formatDeparture, formatKm, formatMoney, PARTICIPATION, PLACE_TYPE_LABELS, RIDE_TONE, vehicleLabel } from "@/lib/format";
import { C, F, tint } from "@/lib/theme";
import type { Participation, Ride } from "@/lib/types";
import RideMenu from "./RideMenu";
import { Card, Pill, Row, T } from "./ui";

export function RouteLines({ pickup, destination, pickupType, destType }: { pickup: string; destination: string; pickupType?: string; destType?: string }) {
  return (
    <View style={{ gap: 8, paddingLeft: 18 }}>
      <View style={{ position: "absolute", left: 4, top: 8, bottom: 8, width: 1, backgroundColor: C.line }} />
      {[[pickup, pickupType, C.sky], [destination, destType, C.emerald]].map(([label, type, color], i) => (
        <View key={i}>
          <View style={{ position: "absolute", left: -18, top: 5, width: 10, height: 10, borderRadius: 5, backgroundColor: color as string }} />
          <T lines={1}>{label}</T>
          {type ? <T v="tiny" color={C.dim}>{type}</T> : null}
        </View>
      ))}
    </View>
  );
}

export function fareLabel(r: Pick<Ride, "participation" | "booked_fare" | "estimated_fare" | "fuel_cost_per_km" | "currency" | "seat_price">): string {
  if (r.participation !== "join" && r.seat_price != null) return `${formatMoney(r.seat_price, r.currency)} per seat`;
  if (r.participation === "own_car") return `Fuel ${formatMoney(r.fuel_cost_per_km ?? 0, r.currency)}/km`;
  if (r.participation === "will_book") return `Est. fare ~${formatMoney(r.estimated_fare ?? 0, r.currency)}`;
  if (r.participation === "join") return "Will share the fare";
  return `Booked fare ${formatMoney(r.booked_fare ?? 0, r.currency)}`;
}

export function ParticipationBadge({ participation, vehicle, testID }: { participation: Participation; vehicle?: Ride["vehicle_type"]; testID?: string }) {
  const p = PARTICIPATION[participation];
  return <Pill testID={testID} label={badgeLabel(participation, vehicle)} tone={p.tone} />;
}

function Meta({ icon, text }: { icon: keyof typeof Feather.glyphMap; text: string }) {
  return (
    <Row gap={4}>
      <Feather name={icon} size={12} color={C.muted} />
      <T v="tiny">{text}</T>
    </Row>
  );
}

export default function RideCard({ ride, action, testID, invite = false, selected }: { ride: Ride; action?: React.ReactNode; testID?: string; invite?: boolean; selected?: boolean }) {
  const upcoming = ride.visible_from && new Date(ride.visible_from) > new Date();
  return (
    <Card testID={testID} style={selected ? { borderColor: C.indigo, borderWidth: 2 } : undefined}>
      {invite ? <T v="h3" testID={`${testID}-invite`}>“{PARTICIPATION[ride.participation].invite}”</T> : null}
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <Row style={{ flex: 1 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.card, alignItems: "center", justifyContent: "center" }}>
            <T v="h3">{ride.owner_name.slice(0, 1).toUpperCase()}</T>
          </View>
          <View style={{ flex: 1 }}>
            <Row gap={6}>
              <T v="h3" lines={1}>{ride.owner_name}</T>
              {ride.owner_rating != null ? (
                <Row gap={2} style={{ alignItems: "center" }}>
                  <Feather name="star" size={11} color={C.amberText} />
                  <T v="tiny" color={C.amberText} testID={testID ? `${testID}-rating` : undefined}>{`${ride.owner_rating} (${ride.owner_rating_count})`}</T>
                </Row>
              ) : null}
            </Row>
            <Meta icon="truck" text={vehicleLabel(ride.participation, ride.mode, ride.vehicle_type)} />
          </View>
        </Row>
        <Row gap={2} style={{ alignItems: "flex-start" }}>
          <View style={{ alignItems: "flex-end", gap: 4 }}>
            <ParticipationBadge participation={ride.participation} vehicle={ride.vehicle_type} testID={testID ? `${testID}-participation` : undefined} />
            {ride.status !== "active" ? <Pill label={ride.status === "full" ? (ride.participation === "join" ? "ride found" : "full") : ride.status} tone={RIDE_TONE[ride.status]} /> : null}
          </View>
          <RideMenu ride={ride} />
        </Row>
      </Row>
      <RouteLines pickup={ride.pickup.label} destination={ride.destination.label} pickupType={PLACE_TYPE_LABELS[ride.pickup.place_type]} destType={PLACE_TYPE_LABELS[ride.destination.place_type]} />
      {ride.women_only ? (
        <Row gap={6} testID={testID ? `${testID}-women-only` : undefined}>
          <Feather name="shield" size={13} color={C.fuchsiaText} />
          <T v="tiny" color={C.fuchsiaText} style={{ fontFamily: F.bold }}>Women-only ride</T>
        </Row>
      ) : null}
      {ride.arrival ? (
        <View testID={`ride-arrival-${ride.id}`} style={{ borderRadius: 10, padding: 8, backgroundColor: tint(C.indigo, 0.12) }}>
          <T v="tiny" color={C.indigoText}>
            {`${ride.arrival.kind === "flight" ? "Flight" : "Train"} ${ride.arrival.number} arrives ${formatDeparture(ride.arrival.arrival_at)}${ride.arrival.source === "live" ? " (live)" : ""}${upcoming ? " · broadcasts at landing" : ""}`}
          </T>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 }}>
        <Meta icon="clock" text={formatDeparture(ride.departure_at)} />
        <Meta icon="map-pin" text={`${formatKm(ride.route.distance_km)}${ride.route.source === "estimate" ? " (est.)" : ""}`} />
        <Meta icon="users" text={ride.participation === "join" ? `needs ${ride.seats_total} seat${ride.seats_total > 1 ? "s" : ""}` : `${ride.seats_available}/${ride.seats_total} seats free`} />
        {ride.participation === "join" || ride.seat_price == null ? <T v="tiny">{fareLabel(ride)}</T> : null}
      </View>
      {ride.participation !== "join" && ride.seat_price != null ? (
        <View testID={testID ? `${testID}-price` : undefined} style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: tint(C.emeraldText, 0.4), backgroundColor: tint(C.emeraldText, 0.1) }}>
          <T v="h2" color={C.emeraldText} style={{ fontSize: 26 }}>{`${formatMoney(ride.seat_price, ride.currency)} per seat`}</T>
        </View>
      ) : null}
      {action}
    </Card>
  );
}
