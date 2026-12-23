import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BellRing } from "lucide-react";
import { alertsSupported, registerAlerts } from "@/lib/alerts";
import { errorMessage } from "@/lib/format";

/** One button: get alerts even when the website is closed. */
export default function AlertsToggle() {
  const supported = alertsSupported();
  const [on, setOn] = useState(supported && Notification.permission === "granted");

  // Keeps this browser linked to whoever is signed in now.
  useEffect(() => {
    if (on) registerAlerts().catch(() => {});
  }, [on]);

  if (!supported)
    return /iPhone|iPad/.test(navigator.userAgent) ? (
      <p data-testid="alerts-iphone-help" className="border-b border-slate-800 px-3 py-2 text-xs text-slate-400">For phone alerts on iPhone: tap Share → Add to Home Screen, then open the app from there.</p>
    ) : null;
  if (on) return null;

  const turnOn = async () => {
    try {
      if ((await Notification.requestPermission()) !== "granted") return toast.error("Alerts are blocked in your browser settings");
      await registerAlerts();
      setOn(true);
      toast.success("Phone alerts are on");
    } catch (e) {
      toast.error(errorMessage(e, "Could not turn on alerts"));
    }
  };
  return (
    <button type="button" data-testid="alerts-turn-on" onClick={turnOn} className="flex w-full items-center justify-center gap-2 border-b border-slate-800 px-3 py-2.5 text-sm font-semibold text-sky-300 hover:bg-slate-800/60">
      <BellRing className="size-4" /> Turn on phone alerts
    </button>
  );
}
