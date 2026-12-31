import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";

export interface AdminMe {
  role: string | null;
  role_name: string;
  paused: boolean;
  permissions: string[];
  customers: number;
  reports: number;
  help: number;
  documents: number;
  approvals: number;
  tasks?: number; // for today or late; missing while the server is still the old one
}

export interface ReportRow {
  id: string;
  kind: "ride" | "shared" | "parcel";
  reason: string;
  reported_name: string;
  created_at: string;
  decision: "close" | "warn" | "stop" | null;
}

export interface ReportDetail extends ReportRow {
  reporter_name: string;
  trip: string | null;
  departure_at: string | null;
  other_reports: number;
  rating: number | null;
  rating_count: number;
  stopped: boolean;
  on_team: boolean;
  has_phones: boolean;
  note: string | null;
  decided_by: string | null;
  reported_id: string;
}

export interface CustomerRow {
  user_id: string;
  name: string;
  email: string | null;
  joined_at: string | null;
  stopped: boolean;
  reports: number;
}

export interface Customer extends CustomerRow {
  stop_reason: string | null;
  role: string | null;
  rides: number;
  parcels_sent: number;
  parcels_carried: number;
  rating: number | null;
  rating_count: number;
  documents: "pending" | "approved" | "rejected" | null;
  has_phone: boolean;
  going: { kind: "ride" | "parcel"; text: string; departure_at: string }[];
  problems: { id: string; kind: "about" | "sent" | "help"; text: string; created_at: string; closed: boolean }[];
}

export interface HelpRow {
  id: string;
  user_id: string;
  name: string;
  text: string;
  created_at: string;
  reply: string | null;
  replied_by: string | null;
}

export interface Invite {
  token: string;
  name: string;
  email: string;
  role: string;
  role_name: string;
  added: string[];
  blocked: string[];
  expires_at: string;
}

export interface Company {
  customers: number;
  new_customers: number;
  rides_today: number;
  rides_on_road: number;
  parcels_today: number;
  parcels_on_road: number;
  trucks: number;
  trucks_waiting: number;
  late_reports: number;
  help_waiting: number;
  help_done: number;
  reports_done: number;
  documents_done: number;
}

export interface TripRow {
  id: string;
  who: string;
  user_id: string;
  other: string | null;
  what: string | null;
  from_place: string;
  to_place: string;
  departure_at: string;
  status: string;
  seats: string | null;
}

export interface PhoneNumber {
  name: string;
  phone: string;
}

export const REPORT_KIND = { ride: "Report about a ride", shared: "Report about a shared ride", parcel: "Report about a parcel" };
export const DECISIONS = { close: "No problem", warn: "Warning sent", stop: "Account stopped" };
export const CARD = "rounded-xl border border-border bg-card";

/** Role null for everyone outside the team. The server checks the role again on every admin request. */
export const useAdminMe = (enabled = true) => useQuery({ queryKey: ["admin", "me"], queryFn: () => apiGet<AdminMe>("/admin/me"), refetchInterval: 60_000, retry: 1, enabled });
