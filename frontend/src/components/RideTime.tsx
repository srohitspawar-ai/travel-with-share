import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import FinishRide from "@/components/FinishRide";
import { formatKm } from "@/lib/format";
import type { Connection } from "@/lib/types";

const MIN = 60_000;

/** "25 min", "3 h 10 min", "2 days" */
export function howLong(ms: number) {
  const min = Math.max(1, Math.round(ms / MIN));
  if (min < 60) return `${min} min`;
  if (min < 1440) return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
  const days = Math.round(min / 1440);
  return `${days} day${days > 1 ? "s" : ""}`;
}

const clock = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** Where the ride should be by now, from its leaving time and driving time. No location is used. */
export function rideState(c: Connection, now = Date.now()) {
  if (!c.leaves_at || !c.arrives_at || !c.closes_at) return null;
  const [leaves, arrives, closes] = [c.leaves_at, c.arrives_at, c.closes_at].map((t) => new Date(t).getTime());
  if (now < leaves) return { phase: "before" as const, text: `Starts in ${howLong(leaves - now)}`, leaves, arrives, closes, done: 0 };
  if (now < arrives) return { phase: "going" as const, text: `On the way, about ${howLong(arrives - now)} left`, leaves, arrives, closes, done: (now - leaves) / (arrives - leaves) };
  return { phase: "reached" as const, text: "Should have reached", leaves, arrives, closes, done: 1 };
}

/** Start time, reaching time and how much is left: updates by itself. */
export default function RideTime({ c, finishId }: { c: Connection; finishId?: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 20_000);
    return () => clearInterval(t);
  }, []);
  const s = rideState(c);
  if (!s) return null;
  const km = (c.vehicle_ride_id === c.from_ride.id ? c.from_ride : c.to_ride).route_km;
  return (
    <section data-testid="ride-time" className="space-y-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
      <p data-testid="ride-time-now" className="flex items-center gap-2 font-heading text-lg font-bold text-white"><Clock className="size-5 text-sky-400" /> {s.text}</p>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${Math.round(s.done * 100)}%` }} /></div>
      <div className="flex justify-between gap-3">
        <p><span className="block text-xs text-slate-400">Starts</span><b data-testid="ride-time-start" className="font-heading text-xl text-white">{clock(s.leaves)}</b></p>
        <p className="self-center text-center text-sm text-slate-300">{km > 0 && <b data-testid="ride-time-km" className="block text-white">{formatKm(km)}</b>}about {howLong(s.arrives - s.leaves)}</p>
        <p className="text-right"><span className="block text-xs text-slate-400">Reaches about</span><b data-testid="ride-time-end" className="font-heading text-xl text-white">{clock(s.arrives)}</b></p>
      </div>
      {finishId && s.phase !== "before" && <FinishRide rideId={finishId} testId="ride-finish" />}
      <p className="text-xs text-slate-400">Time includes usual traffic. The ride completes by itself at {clock(s.closes)}.</p>
    </section>
  );
}
