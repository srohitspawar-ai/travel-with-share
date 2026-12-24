import { Suspense, lazy } from "react";
import type { ComponentProps } from "react";

// The map library is large, so it is downloaded only when a map is actually shown.
const LeafletMap = lazy(() => import("./LeafletMap"));

export default function MapView(props: ComponentProps<typeof LeafletMap>) {
  return (
    <Suspense fallback={<div className={`animate-pulse rounded-2xl border border-slate-800 bg-slate-900 ${props.className ?? "h-64"}`} />}>
      <LeafletMap {...props} />
    </Suspense>
  );
}
