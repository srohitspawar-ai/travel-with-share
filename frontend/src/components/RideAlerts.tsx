import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { alertsSupported, registerAlerts } from "@/lib/alerts";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { errorMessage } from "@/lib/format";
import type { Place, RideAlert } from "@/lib/types";

const KEY = ["ride-alerts"];
const short = (p: Place) => p.label.split(",")[0];
const close = (a: Place, b: Place) => Math.abs(a.point.lat - b.point.lat) < 0.005 && Math.abs(a.point.lng - b.point.lng) < 0.005;
const until = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long" });

export const useRideAlerts = (on = true) => useQuery({ queryKey: KEY, queryFn: () => apiGet<RideAlert[]>("/ride-alerts"), enabled: on, retry: false });

/** No ride was found: offer to tell the person when one comes. */
export default function NoRides({ from, to, vehicle }: { from: Place; to: Place; vehicle: RideAlert["vehicle"] }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const alerts = useRideAlerts();
  const [phone, setPhone] = useState(() => alertsSupported() && Notification.permission === "granted");
  const waiting = alerts.data?.some((a) => close(a.pickup, from) && close(a.destination, to) && a.vehicle === vehicle);
  const add = useMutation({
    mutationFn: () => apiPost<RideAlert>("/ride-alerts", { pickup: from, destination: to, vehicle }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
    onError: (e) => toast.error(errorMessage(e, "Could not save this. Try again.")),
  });
  const tellMe = () => {
    add.mutate();
    // Asked at the same time, so an unanswered question never stops the route from being saved.
    if (alertsSupported())
      Notification.requestPermission()
        .then((p) => (p === "granted" ? registerAlerts().then(() => setPhone(true)) : undefined))
        .catch(() => undefined);
  };

  return (
    <div className="space-y-3" data-testid="find-results-empty">
      {waiting ? (
        <div data-testid="ride-alert-done" role="status" className="space-y-1.5 rounded-2xl border border-emerald-500/60 bg-emerald-500/10 p-5">
          <p className="font-heading text-xl font-bold text-emerald-300">Done. We will tell you.</p>
          <p className="text-sm text-slate-300">You get an alert for {short(from)} → {short(to)} for the next 30 days.</p>
          {!phone && (
            <p data-testid="ride-alert-bell" className="text-sm text-slate-400">
              It comes in the bell at the top of this page.
              {/iPhone|iPad/.test(navigator.userAgent) && !alertsSupported() ? " To get it on your iPhone too, tap Share, then Add to Home Screen, and open it from there." : " To get it on this phone too, allow notifications for this website."}
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl border border-sky-600 bg-[#111827] p-5">
          <span className="flex size-12 items-center justify-center rounded-xl bg-sky-500 text-white"><Bell className="size-6" /></span>
          <p className="font-heading text-xl font-bold text-white">No rides on this route yet</p>
          <p className="text-sm text-slate-300">We can tell you when someone publishes one.</p>
          <button type="button" data-testid="ride-alert-add" disabled={add.isPending} onClick={tellMe} className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-3 font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-60">
            {add.isPending ? <Loader2 className="size-5 animate-spin" /> : <Bell className="size-5" />} Tell me when a ride comes
          </button>
        </div>
      )}
      <button type="button" data-testid="find-publish-own" onClick={() => navigate("/broadcast", { state: { from, to } })} className="flex min-h-13 w-full items-center justify-center rounded-xl border border-slate-600 px-3 font-semibold text-white transition-colors hover:bg-slate-800">
        Publish my own ride
      </button>
    </div>
  );
}

/** Every route the person waits for, each with its own Stop. */
export function WaitingRoutes() {
  const qc = useQueryClient();
  const alerts = useRideAlerts();
  const stop = useMutation({
    mutationFn: (id: string) => apiDelete(`/ride-alerts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
    onError: (e) => toast.error(errorMessage(e, "Could not stop this. Try again.")),
  });
  if (!alerts.data?.length) return null;
  return (
    <section className="space-y-2.5" data-testid="waiting-routes">
      <h2 className="font-heading text-lg font-bold text-white">Routes I am waiting for</h2>
      <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-[#111827]">
        {alerts.data.map((a) => (
          <li key={a.id} data-testid={`waiting-${a.id}`} className="flex items-center gap-2 py-2 pr-1 pl-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold break-words text-white">{short(a.pickup)} → {short(a.destination)}</p>
              <p className="text-sm text-slate-400">{a.vehicle ? `${{ car: "Car", bike: "Bike", cab: "Cab" }[a.vehicle]} only, until` : "Until"} {until(a.expires_at)}</p>
            </div>
            <button type="button" data-testid={`waiting-stop-${a.id}`} aria-label={`Stop alerts for ${short(a.pickup)} to ${short(a.destination)}`} disabled={stop.isPending} onClick={() => stop.mutate(a.id)} className="min-h-11 shrink-0 rounded-lg px-3 font-semibold text-rose-300 hover:bg-rose-500/10 disabled:opacity-60">Stop</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
