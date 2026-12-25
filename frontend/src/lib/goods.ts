/** Goods carrying types and photo shrinking. Mirrors backend/models/goods.py. */
import type { Place } from "@/lib/types";

export const VEHICLE_KINDS = { tempo: "Tempo / mini truck", pickup: "Pickup", truck: "Truck" } as const;
export type VehicleKind = keyof typeof VEHICLE_KINDS;
export const MAX_VALUE = 10_000;
export const BANNED = "drugs, weapons, fuel, gas cylinders, crackers, cash, gold, live animals";

export interface Carrier {
  user_id: string;
  name: string;
  phone: string;
  vehicle_kind: VehicleKind;
  vehicle_number: string;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  share_docs: boolean;
  needs_approval: boolean;
}
export interface VehicleCheck {
  carrier_name: string;
  vehicle_number: string;
  vehicle_photo: string;
  verified: boolean;
}
export interface DocumentCheck extends VehicleCheck {
  licence_photo: string;
  rc_photo: string;
}
export interface CarrierDocs extends Carrier {
  vehicle_photo: string;
  licence_photo: string;
  rc_photo: string;
}
export interface GoodsMe {
  is_admin: boolean;
  carrier: Carrier | null;
}
export interface Trip {
  id: string;
  carrier_id: string;
  carrier_name: string;
  vehicle_kind: VehicleKind;
  pickup: Place;
  destination: Place;
  departure_at: string;
  space_kg: number;
  free_kg: number;
  price: number;
  note: string;
  status: "open" | "completed" | "cancelled";
  over: boolean;
  verified: boolean;
  rating: number | null;
  rating_count: number;
}
export type ParcelStatus = "requested" | "accepted" | "picked" | "delivered" | "declined" | "cancelled";
export const PARCEL_STATUS: Record<ParcelStatus, string> = {
  requested: "Waiting",
  accepted: "Accepted",
  picked: "On the way",
  delivered: "Delivered",
  declined: "Refused",
  cancelled: "Cancelled",
};
export interface ParcelSummary {
  id: string;
  trip_id: string;
  what: string;
  weight_kg: number;
  price: number;
  status: ParcelStatus;
  from_label: string;
  to_label: string;
  departure_at: string;
  other_name: string;
  mine: boolean;
}
export interface Parcel extends ParcelSummary {
  value: number;
  pickup_point: { lat: number; lng: number };
  drop_point: { lat: number; lng: number };
  other_id: string;
  other_phone: string | null;
  receiver_name: string | null;
  receiver_phone: string | null;
  vehicle_number: string | null;
  offer: number | null;
  /** What the sender still has to do before pickup. */
  needs: ("documents" | "contacts" | "price")[];
  chat_open: boolean;
  check_docs: boolean;
  pickup_code: string | null;
  delivery_code: string | null;
  position: { lat: number; lng: number; accuracy?: number | null } | null;
  position_at: string | null;
  rated: boolean;
}

export interface ParcelPhotos {
  photo: string | null;
  pickup_photo: string | null;
  delivery_photo: string | null;
}

/** Phone photos are several MB; shrink to a small JPEG before sending. */
export async function shrinkPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.6);
}
