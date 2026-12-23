import type { Match, Ride } from "@/lib/types";

/** Equal split of the vehicle's trip fare between the owner and everyone joining. */
export function fareShare(match: Match, myRide: Ride) {
  const theirs = match.ride.participation !== "join";
  const vehicle = theirs ? match.ride : myRide;
  const passenger = theirs ? myRide : match.ride;
  if (vehicle.participation === "join") return null;
  const seatsWanted = passenger.participation === "join" ? passenger.seats_total : 1;
  if (vehicle.seat_price != null)
    return { fixed: true as const, price: vehicle.seat_price, total: vehicle.seat_price * seatsWanted, seatsWanted, left: vehicle.seats_available, seats: vehicle.seats_total, youJoin: theirs };
  const total =
    vehicle.participation === "own_car"
      ? vehicle.route.distance_km * (vehicle.fuel_cost_per_km ?? 8)
      : (vehicle.participation === "booked" ? vehicle.booked_fare : vehicle.estimated_fare) ?? 0;
  if (!total) return null;
  const joined = Math.max(0, vehicle.seats_total - vehicle.seats_available);
  const joining = match.connection_status === "confirmed" ? 0 : passenger.participation === "join" ? passenger.seats_total : 1;
  const people = Math.max(2, 1 + joined + joining);
  const allSeats = 1 + Math.max(vehicle.seats_total, joined + joining);
  return {
    fixed: false as const,
    total,
    people,
    each: total / people,
    allSeats,
    eachIfFull: total / allSeats,
    joined,
    seats: vehicle.seats_total,
    estimate: vehicle.participation === "will_book",
    youJoin: theirs,
  };
}
