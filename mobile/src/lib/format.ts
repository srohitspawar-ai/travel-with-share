// Phone copy of frontend/src/lib/format.ts (labels and money formatting), with colours for React Native.
import { ApiError } from "./api";
import { C, themed } from "./theme";
import type { ConnectionStatus, Participation, PlaceType, RideMode, VehicleType, RideStatus } from "./types";

export const APP_NAME = "TRAVEL WITH SHARE";
export const DEFAULT_CURRENCY = "INR";
const CURRENCY_LOCALE: Record<string, string> = { INR: "en-IN", USD: "en-US", EUR: "de-DE", GBP: "en-GB", AED: "en-AE" };
const SYMBOLS: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED " };

export function currencySymbol(currency: string = DEFAULT_CURRENCY): string {
  return SYMBOLS[currency] ?? `${currency} `;
}

export function formatMoney(value: number, currency: string = DEFAULT_CURRENCY): string {
  try {
    return new Intl.NumberFormat(CURRENCY_LOCALE[currency] ?? "en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
  } catch {
    return `${currencySymbol(currency)}${value % 1 === 0 ? value : value.toFixed(2)}`;
  }
}

export function formatDistanceM(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${+(m / 1000).toFixed(m % 1000 === 0 ? 0 : 1)} km`;
}

export function formatKm(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export function formatDeparture(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export const MODE_LABELS: Record<RideMode, string> = {
  own_car: "Own car",
  ola: "Ola",
  uber: "Uber",
  rapido: "Rapido",
  other: "Other taxi",
  undecided: "Cab (not decided)",
  none: "No vehicle",
};

export const CAB_PROVIDERS: RideMode[] = ["ola", "uber", "rapido", "other"];

export interface Tone {
  fg: string;
  base: string;
}

export const PARTICIPATION: Record<Participation, { title: string; short: string; badge: string; invite: string; tone: Tone }> = {
  will_book: {
    title: "I will book a cab",
    short: "Find co-travellers before booking",
    badge: "Planned cab · not booked yet",
    invite: "Who wants to join me? Let's book a cab together and share the fare!",
    tone: { fg: C.amberText, base: C.amber },
  },
  booked: {
    title: "I have already booked a cab",
    short: "Invite others to share my booking",
    badge: "Cab booked",
    invite: "Who wants to join me? Let's travel together and share the fare!",
    tone: { fg: C.skyText, base: C.sky },
  },
  join: {
    title: "I want to join a ride",
    short: "No vehicle — find someone going my way",
    badge: "Looking to join",
    invite: "Where are you going? Looking for a ride to share the fare!",
    tone: { fg: C.fuchsiaText, base: C.fuchsia },
  },
  own_car: {
    title: "I'm driving my own vehicle",
    short: "Offer seats and share fuel & tolls",
    badge: "Own car",
    invite: "Who wants to join me? Seats available — let's share fuel and tolls!",
    tone: { fg: C.emeraldText, base: C.emerald },
  },
};

export const PARTICIPATIONS: Participation[] = ["will_book", "booked", "join", "own_car"];

/** Badge text; a bike ride must not read "Own car". */
export function badgeLabel(participation: Participation, vehicle?: VehicleType | null): string {
  return participation === "own_car" && vehicle === "bike" ? "Own bike" : PARTICIPATION[participation].badge;
}

export function vehicleLabel(participation: Participation, mode: RideMode, vehicle?: VehicleType | null): string {
  if (participation === "join") return "No vehicle";
  if (participation === "own_car") return vehicle === "bike" ? "Own bike" : "Own car";
  if (participation === "will_book") return mode === "undecided" ? "Will book a cab" : `Will book ${MODE_LABELS[mode]}`;
  return `${MODE_LABELS[mode]} booked`;
}

export const PLACE_TYPE_LABELS: Record<PlaceType, string> = {
  airport: "Airport",
  railway: "Railway station",
  bus_stop: "Bus stop",
  home: "Home",
  office: "Office",
  other: "Other",
};

export const CONNECTION_STATUS_LABELS: Record<ConnectionStatus, string> = {
  pending: "Awaiting reply",
  accepted: "Agree pickup & fare",
  declined: "Declined",
  cancelled: "Cancelled",
  confirmed: "Confirmed",
};

export const CONN_TONE: Record<ConnectionStatus, Tone> = themed(() => ({
  pending: { fg: C.amberText, base: C.amber },
  accepted: { fg: C.skyText, base: C.sky },
  confirmed: { fg: C.emeraldText, base: C.emerald },
  declined: { fg: C.roseText, base: C.rose },
  cancelled: { fg: C.muted, base: C.dim },
}));

export const RIDE_TONE: Record<RideStatus, Tone> = themed(() => ({
  active: { fg: C.emeraldText, base: C.emerald },
  full: { fg: C.skyText, base: C.sky },
  completed: { fg: C.muted, base: C.dim },
  cancelled: { fg: C.roseText, base: C.rose },
}));

export const isMobile = (text: string) => /^(?:\+?91|0)?[6-9]\d{9}$/.test(text.replace(/[\s-]/g, ""));
export const MOBILE_HINT = "Enter a 10-digit mobile number";

const FIELD_NAMES: Record<string, string> = {
  what: "what you are sending", weight_kg: "the weight", value: "the parcel value", photo: "the photo", name: "the name", sender_name: "your name",
  receiver_name: "the receiver's name", vehicle_number: "the truck number", space_kg: "the free space", price: "the price", note: "the note", code: "the 4-digit code", reason: "what happened",
};

/** The server's checks speak to programmers ("String should match pattern..."): say it in plain words. */
function plainFieldError(e: { msg?: string; loc?: (string | number)[] }): string | null {
  const msg = e.msg ?? "";
  if (msg.startsWith("Value error, ")) return msg.slice(13); // already written for people
  const field = String(e.loc?.at(-1) ?? "");
  if (field.includes("phone")) return `${field.startsWith("receiver") ? "Receiver's number" : "Your number"}: ${MOBILE_HINT.toLowerCase()}`;
  return FIELD_NAMES[field] ? `Please check ${FIELD_NAMES[field]}` : null;
}

export function errorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | null;
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail) && body.detail.length) {
      const plain = plainFieldError(body.detail[0] as { msg?: string; loc?: (string | number)[] });
      return plain ?? (fallback === "Something went wrong" ? "Please check the details and try again" : fallback);
    }
    if (err.status === 401) return "Please sign in again";
  }
  if (err instanceof TypeError) return "No connection. Check your internet";
  return fallback;
}

export function shortPlace(label: string): string {
  return label.split(",")[0];
}

export function windowLabel(v: number): string {
  return v < 60 ? `±${v} min` : `±${v / 60} h`;
}
