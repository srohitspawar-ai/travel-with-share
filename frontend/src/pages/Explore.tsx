import { Link, Navigate } from "react-router-dom";
import { Show, SignInButton } from "@clerk/react";
import { ArrowRight, Calculator, GitFork, Plane, Radio, Route, ShieldCheck, Train } from "lucide-react";
import { APP_NAME } from "@/lib/format";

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

export default function Explore() {
  return (
    <>
      <Show when="signed-in">
        <Navigate to="/" replace />
      </Show>
      <Show when="signed-out">
        <Landing />
      </Show>
    </>
  );
}
