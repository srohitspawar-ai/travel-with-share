/** Where a ride should be by now. A copy of frontend/src/components/RideTime.tsx. */
import type { Connection } from "./types";

const MIN = 60_000;

/** "25 min", "3 h 10 min", "2 days" */
export function howLong(ms: number) {
  const min = Math.max(1, Math.round(ms / MIN));
  if (min < 60) return `${min} min`;
  if (min < 1440) return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
  const days = Math.round(min / 1440);
  return `${days} day${days > 1 ? "s" : ""}`;
}

export const clock = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** Where the ride should be by now, from its leaving time and driving time. No location is used. */
export function rideState(c: Connection, now = Date.now()) {
  if (!c.leaves_at || !c.arrives_at || !c.closes_at) return null;
  const [leaves, arrives, closes] = [c.leaves_at, c.arrives_at, c.closes_at].map((t) => new Date(t).getTime());
  if (now < leaves) return { phase: "before" as const, text: `Starts in ${howLong(leaves - now)}`, leaves, arrives, closes, done: 0 };
  if (now < arrives) return { phase: "going" as const, text: `On the way, about ${howLong(arrives - now)} left`, leaves, arrives, closes, done: (now - leaves) / (arrives - leaves) };
  return { phase: "reached" as const, text: "Should have reached", leaves, arrives, closes, done: 1 };
}
