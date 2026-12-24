import { TriangleAlert } from "lucide-react";
import { roughText } from "@/lib/fix";

/** Shown to the person sharing, who is the only one able to fix it. */
export default function RoughLocationHelp({ accuracy }: { accuracy: number }) {
  const ios = /iPhone|iPad/.test(navigator.userAgent);
  const android = /Android/.test(navigator.userAgent);
  return (
    <div data-testid="rough-location" className="flex gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-100">
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-300" />
      <div>
        <p className="font-semibold">Your location is {roughText(accuracy)}.</p>
        <p className="text-xs text-amber-200">
          {ios
            ? "Open Settings, Privacy & Security, Location Services. Tap the browser you use, then turn on Precise Location."
            : android
              ? "Turn on Location, and choose Precise for your browser in the phone's app permissions."
              : "A computer has no GPS. Share from your phone to show your exact place."}
        </p>
      </div>
    </div>
  );
}
