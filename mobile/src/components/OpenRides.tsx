import { useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import InterestButton from "@/components/InterestButton";
import RideCard from "@/components/RideCard";
import { Chip, Empty, Loading, styles, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import type { Ride } from "@/lib/types";

type Kind = "all" | "organisers" | "joiners";

/** All open rides, browsable without searching. */
export default function OpenRides() {
  const [kind, setKind] = useState<Kind>("all");
  const open = useQuery({ queryKey: ["rides", "open", kind], queryFn: () => apiGet<Ride[]>(`/rides/open${kind === "all" ? "" : `?kind=${kind}`}`), refetchInterval: 30_000 });

  return (
    <View style={{ gap: 10 }} testID="open-rides">
      <T v="label">Who's going your way?</T>
      <View style={styles.wrapRow}>
        {([["all", "Everyone"], ["organisers", "Booking / booked / driving"], ["joiners", "Looking to join"]] as const).map(([k, l]) => (
          <Chip key={k} testID={`open-rides-filter-${k}`} label={l} active={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>
      {open.isLoading ? <Loading /> : null}
      {open.isError ? <T v="small">Could not load broadcasts right now.</T> : null}
      {open.data && open.data.length === 0 ? <Empty testID="open-rides-empty" title="No broadcasts yet" body="Be the first — broadcast your ride and anyone heading the same way can find you." cta={{ label: "Broadcast now", href: "/broadcast" }} /> : null}
      {open.data?.map((r) => (
        <RideCard key={r.id} ride={r} invite testID={`open-ride-${r.id}`} action={<InterestButton ride={r} testID={`open-ride-interest-${r.id}`} />} />
      ))}
    </View>
  );
}
