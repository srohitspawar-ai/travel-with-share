import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Show, SignInButton } from "@clerk/react";
import { motion } from "motion/react";
import { ArrowDownUp, CalendarDays, Loader2, Minus, Plus, Route as RouteIcon, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import JoinRideButton from "@/components/JoinRideButton";
import OpenRides from "@/components/OpenRides";
import PlacePicker from "@/components/PlacePicker";
import RideCard from "@/components/RideCard";
import { apiGet } from "@/lib/api";
import { errorMessage, formatKm, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Place, RideSearchResult } from "@/lib/types";

const RADII = [2, 5, 10, 20, 50];
const VEHICLES = [["", "Any"], ["car", "Car"], ["bike", "Bike"], ["cab", "Cab"]] as const;
const BASIS: Record<string, string> = { booked: "from the booked fare", estimate: "from the cab estimate", fuel: "fuel share" };

interface Query {
  from: Place;
  to: Place;
  date: string;
  seats: number;
  radius: number;
  vehicle: "" | "car" | "bike" | "cab";
  after: string;
}

export default function FindRide() {
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [date, setDate] = useState("");
  const [seats, setSeats] = useState(1);
  const [radius, setRadius] = useState(10);
  const [vehicle, setVehicle] = useState<Query["vehicle"]>("");
  const [after, setAfter] = useState("");
  const [query, setQuery] = useState<Query | null>(null);

  const results = useQuery({
    queryKey: ["ride-search", query],
    queryFn: () => {
      const q = query!;
      const p = new URLSearchParams({
        from_lat: String(q.from.point.lat), from_lng: String(q.from.point.lng),
        to_lat: String(q.to.point.lat), to_lng: String(q.to.point.lng),
        from_radius_km: String(q.radius), to_radius_km: String(q.radius), seats: String(q.seats),
      });
      if (q.date) p.set("date", q.date);
      if (q.vehicle) p.set("vehicle", q.vehicle);
      if (q.after) p.set("leaving_after", q.after);
      return apiGet<RideSearchResult[]>(`/rides/search?${p}`);
    },
    enabled: !!query,
    refetchInterval: 30_000,
  });

  const canSearch = !!from && !!to;
  const search = () => canSearch && setQuery({ from: from!, to: to!, date, seats, radius, vehicle, after });

  return (
    <div className="space-y-6" data-testid="find-ride-page">
      <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-400">No booking · no car needed</p>
        <h1 className="font-heading text-3xl font-extrabold leading-tight text-white sm:text-4xl">Find a ride going your way</h1>
        <p className="max-w-xl text-sm text-slate-400">Search rides other travellers have already published — Pune to Mumbai, airport to office, anywhere — and ask to join.</p>
      </motion.header>

      <section className="space-y-4 rounded-3xl border border-slate-800 bg-[#0F172A]/80 p-4 shadow-xl shadow-black/20 backdrop-blur sm:p-5" data-testid="find-ride-form">
        <div className="relative space-y-3">
          <PlacePicker id="pickup" title="From" accent="#0EA5E9" value={from} onChange={setFrom} near={to?.point} />
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="find-swap-button"
              aria-label="Swap from and to"
              onClick={() => { setFrom(to); setTo(from); }}
              className="flex size-9 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300 transition-[color,transform] hover:rotate-180 hover:text-white"
            >
              <ArrowDownUp className="size-4" />
            </button>
          </div>
          <PlacePicker id="destination" title="To" accent="#10B981" value={to} onChange={setTo} near={from?.point} />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="flex items-center gap-1 text-xs text-slate-400"><CalendarDays className="size-3.5" /> Travel date (optional)</span>
            <input data-testid="find-date-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white [color-scheme:dark]" />
          </label>
          <div className="space-y-1">
            <span className="text-xs text-slate-400">Seats needed</span>
            <div className="flex h-11 items-center justify-between rounded-xl border border-slate-700 bg-slate-900 px-2">
              <button type="button" data-testid="find-seats-decrement" aria-label="Fewer seats" onClick={() => setSeats(Math.max(1, seats - 1))} className="flex size-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"><Minus className="size-4" /></button>
              <span data-testid="find-seats-value" className="font-mono text-white">{seats}</span>
              <button type="button" data-testid="find-seats-increment" aria-label="More seats" onClick={() => setSeats(Math.min(6, seats + 1))} className="flex size-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"><Plus className="size-4" /></button>
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-xs text-slate-400">Search within</span>
            <div className="flex h-11 items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 p-1">
              {RADII.map((r) => (
                <button key={r} type="button" data-testid={`find-radius-${r}`} onClick={() => setRadius(r)} className={cn("h-full flex-1 rounded-lg text-xs transition-colors", radius === r ? "bg-sky-500/20 text-sky-200" : "text-slate-400 hover:text-white")}>{r} km</button>
              ))}
            </div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-2">
            <span className="text-xs text-slate-400">Vehicle</span>
            <div className="flex h-11 items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 p-1">
              {VEHICLES.map(([v, label]) => (
                <button key={label} type="button" data-testid={`find-vehicle-${v || "any"}`} aria-pressed={vehicle === v} onClick={() => setVehicle(v)} className={cn("h-full flex-1 rounded-lg text-xs transition-colors", vehicle === v ? "bg-sky-500/20 text-sky-200" : "text-slate-400 hover:text-white")}>{label}</button>
              ))}
            </div>
          </div>
          <label className="space-y-1">
            <span className="text-xs text-slate-400">Leaving after</span>
            <input data-testid="find-after-input" type="time" value={after} onChange={(e) => setAfter(e.target.value)} className="h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white [color-scheme:dark]" />
          </label>
        </div>
        <Show when="signed-in">
          <Button data-testid="find-search-button" disabled={!canSearch || results.isFetching} onClick={search} className="h-12 w-full rounded-xl bg-sky-500 text-base font-semibold text-white hover:bg-sky-400">
            {results.isFetching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Search rides
          </Button>
        </Show>
        <Show when="signed-out">
          <SignInButton mode="modal">
            <Button data-testid="find-signin-button" className="h-12 w-full rounded-xl bg-sky-500 text-base font-semibold text-white hover:bg-sky-400">Sign in to search rides</Button>
          </SignInButton>
        </Show>
        {!canSearch && <p className="text-xs text-slate-500">Choose where you start and where you're going.</p>}
      </section>

      {query && (
        <section className="space-y-3" data-testid="find-results">
          <div className="flex items-end justify-between gap-2">
            <h2 className="font-heading text-lg font-bold text-white" data-testid="find-results-count">
              {results.data ? `${results.data.length} ride${results.data.length === 1 ? "" : "s"} found` : "Searching…"}
            </h2>
            <p className="text-xs text-slate-500">{query.from.label.split(",")[0]} → {query.to.label.split(",")[0]}</p>
          </div>
          {results.isError && <p className="text-sm text-rose-300">{errorMessage(results.error, "Could not search rides right now")}</p>}
          {results.data?.length === 0 && (
            <div data-testid="find-results-empty" className="space-y-3 rounded-2xl border border-dashed border-slate-700 p-5 text-sm text-slate-400">
              <p className="font-semibold text-slate-200">No published rides on this route yet.</p>
              <p>Try a wider search distance or another date.</p>
            </div>
          )}
          {results.data?.map((r, i) => (
            <motion.div key={r.ride.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.25 }}>
              <RideCard
                ride={r.ride}
                testId={`find-result-${r.ride.id}`}
                action={
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {r.part_of_route && <span data-testid={`find-result-part-${r.ride.id}`} className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-1 text-amber-200"><RouteIcon className="size-3" /> Covers part of your route</span>}
                      {r.on_the_way && !r.part_of_route && <span data-testid={`find-result-on-the-way-${r.ride.id}`} className="flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-1 text-indigo-200"><RouteIcon className="size-3" /> Passes your route</span>}
                      {r.part_of_route ? (
                        <span className="rounded-full bg-slate-800 px-2 py-1 text-slate-300">Shares about {formatKm(r.shared_km ?? 0)} of your route</span>
                      ) : (
                        <>
                          <span className="rounded-full bg-slate-800 px-2 py-1 text-slate-300">Start {formatKm(r.from_km)} from you</span>
                          <span className="rounded-full bg-slate-800 px-2 py-1 text-slate-300">Drop {formatKm(r.to_km)} from your destination</span>
                        </>
                      )}
                    </div>
                    {r.share_cost_per_seat != null ? (
                      <p className="text-sm text-slate-300" data-testid={`find-result-cost-${r.ride.id}`}>
                        Expected sharing cost <b className="font-mono text-lg text-emerald-300">{formatMoney(r.share_cost_per_seat, r.ride.currency)}</b>
                        <span className="text-slate-500"> / seat · {BASIS[r.cost_basis ?? "estimate"]} — final amount agreed together</span>
                      </p>
                    ) : (
                      <p className="text-sm text-slate-400">Cost to be agreed together</p>
                    )}
                    {r.my_request_id ? (
                      <Link to={`/requests/${r.my_request_id}`} data-testid={`find-open-request-${r.ride.id}`} className="flex h-12 w-full items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20">
                        {r.my_request_status === "pending" ? "Request sent · waiting for reply — Open" : r.my_request_status === "accepted" ? "Accepted — chat & agree fare · Open" : "Confirmed — you're travelling together · Open"}
                      </Link>
                    ) : (
                      <JoinRideButton result={r} from={query.from} to={query.to} seats={query.seats} testId={`find-join-${r.ride.id}`} />
                    )}
                  </div>
                }
              />
            </motion.div>
          ))}
        </section>
      )}

      {!query && (
        <Show when="signed-in">
          <OpenRides />
        </Show>
      )}
    </div>
  );
}
