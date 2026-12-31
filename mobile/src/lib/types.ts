// Hand-written mirrors of backend/models/*.py — a copy of frontend/src/lib/types.ts.
// Nothing infers across the HTTP boundary: change backend model, web and this file together.

export type RideMode = "own_car" | "ola" | "uber" | "rapido" | "other" | "undecided" | "none";
/** will_book = planning to book (NOT booked), booked = cab already booked, join = no vehicle, own_car = driving. */
export type Participation = "will_book" | "booked" | "join" | "own_car";
export type PlaceType = "airport" | "railway" | "bus_stop" | "home" | "office" | "other";
/** Own-vehicle rides only. */
export type VehicleType = "car" | "bike";
export type RideStatus = "active" | "full" | "completed" | "cancelled";
export type ConnectionStatus = "pending" | "accepted" | "declined" | "cancelled" | "confirmed";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Place {
  label: string;
  place_type: PlaceType;
  point: GeoPoint;
}

export interface RidePreferences {
  dest_radius_m: number;
  pickup_radius_m: number;
  max_detour_km: number;
  time_window_min: number;
}

export interface RouteInfo {
  distance_km: number;
  duration_min: number;
  geometry: number[][]; // [[lng, lat], ...]
  source: "osrm" | "google" | "estimate";
}

export interface RideCreate {
  vehicle_type?: VehicleType | null;
  owner_name: string;
  participation: Participation;
  mode: RideMode;
  pickup: Place;
  destination: Place;
  departure_at: string;
  seats_total: number;
  seat_price?: number | null;
  booked_fare?: number | null;
  estimated_fare?: number | null;
  fuel_cost_per_km?: number | null;
  vehicle_note?: string | null;
  vehicle_number?: string | null;
  preferences: RidePreferences;
  currency: string;
  arrival?: ArrivalInfo | null;
  women_only?: boolean;
}

export interface RideUpdate {
  preferences?: RidePreferences;
  status?: "cancelled" | "completed";
}

export interface Ride {
  from_interest?: boolean;
  vehicle_type: VehicleType | null;
  id: string;
  owner_id: string;
  owner_name: string;
  participation: Participation;
  mode: RideMode;
  pickup: Place;
  destination: Place;
  departure_at: string;
  seats_total: number;
  seat_price?: number | null;
  seats_available: number;
  booked_fare: number | null;
  estimated_fare: number | null;
  fuel_cost_per_km: number | null;
  vehicle_note: string | null;
  preferences: RidePreferences;
  currency: string;
  route: RouteInfo;
  status: RideStatus;
  arrival: ArrivalInfo | null;
  visible_from: string | null;
  women_only: boolean;
  owner_gender: string;
  owner_rating: number | null;
  owner_rating_count: number;
  created_at: string;
}

export interface MatchBreakdown {
  dest_distance_km: number;
  pickup_distance_km: number;
  route_overlap_pct: number;
  direction_diff_deg: number;
  detour_km: number;
  departure_gap_min: number;
  drop_order: string;
  score: number;
}

export interface Match {
  ride: Ride;
  breakdown: MatchBreakdown;
  connection_id: string | null;
  connection_status: ConnectionStatus | null;
}

export interface RideSummary {
  vehicle_type: VehicleType | null;
  id: string;
  owner_name: string;
  participation: Participation;
  mode: RideMode;
  pickup_label: string;
  destination_label: string;
  departure_at: string;
  route_km: number;
  booked_fare: number | null;
  estimated_fare: number | null;
  fuel_cost_per_km: number | null;
  seats_total: number;
  seat_price?: number | null;
  pickup_point: Place | null;
}

export interface FarePassenger {
  name: string;
  distance_km: number;
  pays_detour: boolean;
  pays_waiting: boolean;
}

export interface FareInput {
  mode: RideMode;
  currency: string;
  trip_distance_km: number;
  booked_fare: number | null;
  fuel_cost_per_km: number | null;
  tolls: number;
  waiting_minutes: number;
  waiting_rate_per_min: number;
  extra_distance_km: number;
  extra_rate_per_km: number;
  split_method: "equal" | "distance";
  fare_is_estimate: boolean;
  passengers: FarePassenger[];
}

export interface FareShare {
  name: string;
  distance_km: number;
  trip_share: number;
  toll_share: number;
  detour_charge: number;
  waiting_charge: number;
  total: number;
}

export interface FareResult {
  currency: string;
  base_cost: number;
  base_source: string;
  tolls: number;
  detour_cost: number;
  waiting_cost: number;
  total: number;
  per_person_equal: number;
  shares: FareShare[];
  notes: string[];
}

export interface FareProposal {
  input: FareInput;
  result: FareResult;
  proposed_by: string;
  proposed_by_name: string;
  proposed_at: string;
  previous_total: number | null;
  auto_updated: boolean;
}

export interface Connection {
  id: string;
  requester_id: string;
  requester_name: string;
  host_id: string;
  host_name: string;
  from_ride: RideSummary;
  to_ride: RideSummary;
  message: string | null;
  status: ConnectionStatus;
  breakdown: MatchBreakdown;
  fare_proposal: FareProposal | null;
  fare_agreed_by: string[];
  booker_id: string | null;
  vehicle_ride_id: string | null;
  pickup_point: Place | null;
  pickup_proposed_by: string | null;
  pickup_agreed_by: string[];
  party_size: number;
  seat_price?: number | null;
  rated_by: string[];
  /** How the shared ride ended; null while it is still on. */
  outcome?: "completed" | "cancelled" | null;
  /** When the vehicle leaves, should arrive, and when the ride completes by itself. */
  leaves_at?: string | null;
  arrives_at?: string | null;
  closes_at?: string | null;
  currency: string;
  created_at: string;
  updated_at: string;
}

export interface ConnectionCreate {
  from_ride_id: string;
  to_ride_id: string;
  message?: string | null;
}

export interface PlaceResult {
  label: string;
  name: string;
  lat: number;
  lng: number;
  place_type: PlaceType;
}

export interface NearbyPlace extends PlaceResult {
  distance_km: number;
}

export interface LivePerson {
  user_id: string;
  name: string;
  is_me: boolean;
  lat: number;
  lng: number;
  /** Metres: how far off this may be. */
  accuracy?: number | null;
  updated_at: string;
}

export interface TrackState {
  start: GeoPoint;
  destination: GeoPoint;
  route: number[][];
  people: LivePerson[];
}

export interface ArrivalInfo {
  kind: "flight" | "train";
  number: string;
  arrival_at: string;
  source: "manual" | "live";
  status?: string | null;
}

export interface CoRider {
  name: string;
  distance_km: number;
}

export interface ChatMessage {
  id: string;
  connection_id: string;
  sender_id: string;
  sender_name: string;
  text: string;
  created_at: string;
}

export type NotificationKind = "match" | "request" | "accepted" | "declined" | "fare" | "confirmed" | "cancelled" | "message" | "broadcast" | "contact" | "completed";

export interface AppNotification {
  id: string;
  user_id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string;
  read: boolean;
  created_at: string;
}

export interface NotificationList {
  unread: number;
  items: AppNotification[];
}

export interface FlightStatus {
  flight_number: string;
  status: string | null;
  arrival_at: string | null;
  scheduled_arrival_at: string | null;
  airport_name: string | null;
  airport_iata: string | null;
  lat: number | null;
  lng: number | null;
}

export interface InterestCreate {
  to_ride_id: string;
  from_ride_id?: string | null;
  owner_name: string;
  message?: string | null;
  pickup?: Place | null;
  destination?: Place | null;
  seats?: number;
}

/** backend models/search.py */
/** Someone who already has a seat: first name and area only. */
export interface RidePassenger {
  name: string;
  is_me: boolean;
  seats: number;
  from_place: string;
  to_place: string;
  rating?: number | null;
  rating_count?: number;
}

export interface RideSearchResult {
  ride: Ride;
  from_km: number;
  to_km: number;
  on_the_way: boolean;
  part_of_route: boolean;
  shared_km: number | null;
  share_cost_per_seat: number | null;
  cost_basis: "seat" | "booked" | "estimate" | "fuel" | null;
  my_request_id: string | null;
  my_request_status: "pending" | "accepted" | "confirmed" | null;
  passengers?: RidePassenger[];
}

export interface ContactShare {
  phone: string;
}

export interface SharedContact {
  user_id: string;
  name: string;
  phone: string;
  is_me: boolean;
}

export interface ContactState {
  my_consent: boolean;
  my_phone: string | null;
  other_consented: boolean;
  contacts: SharedContact[];
}

export interface MarkBooked {
  mode: RideMode;
  booked_fare: number;
}

export interface FareEstimate {
  distance_km: number;
  duration_min: number;
  base_fare: number;
  rate_per_km: number;
  rate_per_min: number;
  estimated_fare: number;
  currency: string;
  note: string;
}

export type Gender = "female" | "male" | "other" | "undisclosed";

export interface Profile {
  user_id: string;
  gender: Gender;
}

export interface RatingCreate {
  stars: number;
  comment?: string | null;
}

export interface PublicRide {
  vehicle_type: VehicleType | null;
  id: string;
  owner_name: string;
  participation: Participation;
  mode: RideMode;
  pickup_label: string;
  destination_label: string;
  departure_at: string;
  seats_available: number;
  seats_total: number;
  seat_price?: number | null;
  fare_label: string;
  women_only: boolean;
  status: string;
  owner_rating: number | null;
  owner_rating_count: number;
}

export interface AccountDeleted {
  ok: boolean;
  cancelled_requests: number;
  website_login_removed: boolean;
}

export interface Review {
  stars: number;
  comment: string | null;
  by: string;
  created_at: string;
}

export interface ReviewList {
  average: number | null;
  count: number;
  items: Review[];
}

export interface Partner {
  user_id: string;
  name: string;
  photo_url: string | null;
  vehicle_number: string | null;
  rating: number | null;
  rating_count: number;
}

export interface StartState {
  role: "rider" | "driver";
  code: string | null;
  started: boolean;
}

export interface Blocked {
  id: string;
  name: string;
}

export interface TripView {
  name: string;
  partner_name: string;
  vehicle: string | null;
  start_label: string;
  destination_label: string;
  start: GeoPoint;
  destination: GeoPoint;
  route: [number, number][];
  position: (GeoPoint & { accuracy?: number | null }) | null;
}

/** A request or ride still going on. Mirrors backend LiveConnection. */
export interface LiveConnection extends Connection {
  started: boolean;
  partner_live: boolean;
}

export interface AuthUser {
  user_id: string;
  email: string | null;
  name: string | null;
  picture: string | null;
}

/** A route somebody waits for: they are told when a ride is published on it. */
export interface RideAlert {
  id: string;
  pickup: Place;
  destination: Place;
  vehicle: "car" | "bike" | "cab" | null;
  expires_at: string;
}

export interface ChatState {
  items: ChatMessage[];
  /** The other person has seen everything up to here. */
  seen_at: string | null;
  version: string;
  new: boolean;
}
