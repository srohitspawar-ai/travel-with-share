import { useState } from "react";
import { Link } from "react-router-dom";
import { Show, SignInButton, useUser } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Calculator, GitFork, Plane, Radio, Route, ShieldCheck, Train } from "lucide-react";
import { apiGet } from "@/lib/api";
import { APP_NAME } from "@/lib/format";
import RideCard, { EmptyState } from "@/components/RideCard";
import InterestButton from "@/components/InterestButton";
import { cn } from "@/lib/utils";
import { PARTICIPATION } from "@/lib/format";
import type { Participation } from "@/lib/types";
import type { Connection, Ride } from "@/lib/types";

function Landing() {
  return (
    <div className="space-y-8 pt-4" data-testid="landing-page">
      <section className="space-y-4">
        <p className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
          <Route className="size-3.5" /> Destination-based ride sharing
        </p>
        <h1 className="font-heading text-4xl leading-tight font-extrabold tracking-tight text-white sm:text-5xl">
          Going the same way?
          <br />
          <span className="bg-gradient-to-r from-sky-400 to-emerald-400 bg-clip-text text-transparent">Share the ride, split the fare.</span>
        </h1>
        <p className="text-base leading-relaxed text-slate-400">
          {APP_NAME} matches you with travellers heading to the same destination — from airports, railway stations, bus stops, homes or offices — using real route overlap, not just distance.
        </p>
        <div className="flex flex-wrap gap-3">
          <SignInButton>
            <button data-testid="landing-get-started-button" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-sky-500 px-5 font-semibold text-white transition-colors hover:bg-sky-400">
              Get started <ArrowRight className="size-4" />
            </button>
          </SignInButton>
          <Link to="/calculator" data-testid="landing-calculator-link" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-700 px-5 font-semibold text-slate-200 transition-colors hover:border-slate-500">
            <Calculator className="size-4" /> Try the fare calculator
          </Link>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {[
          [Radio, "Broadcast your ride", "Own car, or already booked Ola, Uber or Rapido — post where you're going and when."],
          [GitFork, "Smart route matching", "Destination radius 100 m – 20 km, separate pickup radius, route overlap, direction and detour limits."],
          [ShieldCheck, "Mutual acceptance", "Nobody joins a ride until both travellers accept and agree on the final fare."],
          [Calculator, "Fair fare in ₹", "Split by distance, with tolls, fuel, extra route distance and waiting charges paid fairly."],
        ].map(([Icon, title, body]) => {
          const I = Icon as typeof Radio;
          return (
            <div key={title as string} className="rounded-2xl border border-slate-800 bg-[#111827] p-4">
              <I className="size-5 text-sky-400" />
              <p className="mt-2 font-heading font-semibold text-white">{title as string}</p>
              <p className="mt-1 text-sm text-slate-400">{body as string}</p>
            </div>
          );
        })}
      </section>

      <section className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-900 to-[#111827] p-4 text-sm text-slate-300">
        <Plane className="size-5 shrink-0 text-emerald-400" />
        <Train className="size-5 shrink-0 text-emerald-400" />
        Perfect for airport and station arrivals heading into the city at the same time.
      </section>
    </div>
  );
}

function Dashboard() {
  const { user } = useUser();
  const mine = useQuery({ queryKey: ["rides", "mine"], queryFn: () => apiGet<Ride[]>("/rides/mine") });
  const [kind, setKind] = useState<"all" | "organisers" | "joiners">("all");
  const [f, setF] = useState({ start: "", destination: "", date: "", time: "", vehicle: "", seats: "1" });
  const params = new URLSearchParams();
  if (kind !== "all") params.set("kind", kind);
  for (const k of ["start", "destination", "vehicle", "seats"] as const) if (f[k].trim()) params.set(k, f[k].trim());
  if (f.date) {
    params.set("departs_after", new Date(`${f.date}T${f.time || "00:00"}`).toISOString());
    params.set("departs_before", new Date(`${f.date}T23:59:59`).toISOString());
  }
  const open = useQuery({ queryKey: ["rides", "open", params.toString()], queryFn: () => apiGet<Ride[]>(`/rides/open?${params}`) });
  const field = (k: keyof typeof f) => ({ value: f[k], "aria-label": k, "data-testid": `search-${k}`, onChange: (ev: { target: { value: string } }) => setF({ ...f, [k]: ev.target.value }), className: "h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm" });
  const conns = useQuery({ queryKey: ["connections", "all"], queryFn: () => apiGet<Connection[]>("/connections?box=all") });

  const active = (mine.data ?? []).filter((r) => r.status === "active" || r.status === "full");
  const next = active.length ? [...active].sort((a, b) => a.departure_at.localeCompare(b.departure_at))[0] : null;
  const needsMe = (conns.data ?? []).filter(
    (c) => (c.status === "pending" && c.host_id === user?.id) || (c.status === "accepted" && c.fare_proposal && !c.fare_agreed_by.includes(user?.id ?? "")),
  ).length;

  return (
    <div className="space-y-6" data-testid="explore-page">
      <section className="space-y-1">
        <p className="text-sm text-slate-400">Hello{user?.firstName ? `, ${user.firstName}` : ""}</p>
        <h1 className="font-heading text-2xl font-extrabold text-white">Where are you heading?</h1>
      </section>

      <div className="grid grid-cols-2 gap-2">
        {(["will_book", "booked", "join", "own_car"] as Participation[]).map((p) => (
          <Link key={p} to={`/broadcast?as=${p}`} data-testid={`explore-quick-${p}`} className="rounded-xl border border-slate-800 bg-[#111827] p-3 text-sm transition-colors hover:border-sky-500/60">
            <span className="font-semibold text-white">{PARTICIPATION[p].title}</span>
            <span className="block text-[11px] text-slate-400">{PARTICIPATION[p].short}</span>
          </Link>
        ))}
      </div>

      <Link to="/broadcast" data-testid="explore-broadcast-cta" className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-sky-600 to-sky-500 p-4 text-white shadow-lg shadow-sky-900/30 transition-transform active:scale-[0.99]">
        <div>
          <p className="font-heading text-lg font-bold">Broadcast a ride</p>
          <p className="text-sm text-sky-100">From an airport, station, bus stop, home or office</p>
        </div>
        <Radio className="size-7" />
      </Link>

      <div className="grid grid-cols-2 gap-3">
        <div data-testid="explore-active-rides-count" className="rounded-2xl border border-slate-800 bg-[#111827] p-3">
          <p className="text-xs text-slate-400">My active rides</p>
          <p className="font-heading text-2xl font-bold">{mine.isError ? "—" : active.length}</p>
        </div>
        <Link to="/requests" data-testid="explore-action-needed-count" className="rounded-2xl border border-slate-800 bg-[#111827] p-3 transition-colors hover:border-slate-600">
          <p className="text-xs text-slate-400">Requests need you</p>
          <p className="font-heading text-2xl font-bold text-amber-300">{conns.isError ? "—" : needsMe}</p>
        </Link>
      </div>

      {next && (
        <section className="space-y-2">
          <h2 className="font-heading text-sm font-semibold tracking-wide text-slate-400 uppercase">Your next ride</h2>
          <RideCard
            ride={next}
            testId="explore-next-ride-card"
            action={
              <Link to={`/matches?ride=${next.id}`} data-testid="explore-next-ride-matches-link" className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-sm font-semibold text-white transition-colors hover:bg-emerald-400">
                See matches <ArrowRight className="size-4" />
              </Link>
            }
          />
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-heading text-sm font-semibold tracking-wide text-slate-400 uppercase">Search rides</h2>
        <div className="grid grid-cols-2 gap-2">
          <input {...field("start")} placeholder="From" />
          <input {...field("destination")} placeholder="To" />
          <input {...field("date")} type="date" />
          <input {...field("time")} type="time" disabled={!f.date} />
          <select {...field("vehicle")}><option value="">Any vehicle</option><option value="car">Car</option><option value="bike">Bike</option><option value="cab">Cab</option></select>
          <select {...field("seats")}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} seat{n > 1 ? "s" : ""}</option>)}</select>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([["all", "Everyone"], ["organisers", "Booking / booked / driving"], ["joiners", "Looking to join"]] as const).map(([k, l]) => (
            <button key={k} type="button" data-testid={`explore-filter-${k}`} onClick={() => setKind(k)} className={cn("min-h-9 rounded-full border px-3 text-xs font-medium transition-colors", kind === k ? "border-sky-500 bg-sky-500/15 text-sky-300" : "border-slate-700 text-slate-400")}>{l}</button>
          ))}
        </div>
        {open.isError && <p className="text-sm text-slate-400">Could not load broadcasts right now.</p>}
        {open.data && open.data.length === 0 && (
          <EmptyState testId="explore-open-empty" title="No rides found" body="Be the first — broadcast your ride and anyone heading the same way can find you." cta={{ to: "/broadcast", label: "Broadcast now" }} />
        )}
        <div className="space-y-3">
          {open.data?.map((r) => (
            <RideCard key={r.id} ride={r} invite testId={`explore-open-ride-${r.id}`} action={<InterestButton ride={r} testId={`explore-interest-${r.id}`} />} />
          ))}
        </div>
      </section>
    </div>
  );
}

export default function Explore() {
  return (
    <>
      <Show when="signed-in">
        <Dashboard />
      </Show>
      <Show when="signed-out">
        <Landing />
      </Show>
    </>
  );
}
