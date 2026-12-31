import type { ChatMessage } from "@/lib/types";

const dayKey = (iso: string) => new Date(iso).toDateString();

/** "Today", "Yesterday" or "28 December" above the first message of each day. */
export function dayText(iso: string, now = new Date()): string {
  if (dayKey(iso) === now.toDateString()) return "Today";
  if (dayKey(iso) === new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString()) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long" });
}
export const newDay = (items: Pick<ChatMessage, "created_at">[], i: number) => i === 0 || dayKey(items[i].created_at) !== dayKey(items[i - 1].created_at);

export const RIDE_QUICK = ["I am on the way", "I have reached", "Where are you?", "I am 10 minutes late", "Ok, thank you"];
export const SENDER_QUICK = ["When will you pick it up?", "Where is my parcel now?", "Ok, thank you"];
export const CARRIER_QUICK = ["I am coming to pick it up", "I have reached", "Your parcel is on the way", "Ok, thank you"];
