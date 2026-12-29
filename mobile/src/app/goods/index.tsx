import { useLocalSearchParams, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Segments } from "@/components/bits";
import CarrierTab from "@/components/goods/CarrierTab";
import { ParcelRow } from "@/components/goods/MyGoods";
import SendTab from "@/components/goods/SendTab";
import { Btn, Empty, Loading, Screen, T } from "@/components/ui";
import { apiGet } from "@/lib/api";
import { activeParcel, type GoodsMe, type ParcelSummary } from "@/lib/goods";
import { C } from "@/lib/theme";
import { parcelAsksMe } from "@/lib/useNow";

type Tab = "send" | "carry" | "mine";

export default function Goods() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const tab: Tab = params.tab === "carry" || params.tab === "mine" ? params.tab : "send";
  const me = useQuery({ queryKey: ["goods", "me"], queryFn: () => apiGet<GoodsMe>("/goods/me"), refetchInterval: 30_000 });
  const parcels = useQuery({ queryKey: ["goods", "parcels"], queryFn: () => apiGet<ParcelSummary[]>("/goods/parcels"), refetchInterval: 15_000 });
  const active = parcels.data?.filter(activeParcel) ?? [];
  return (
    <Screen testID="goods-screen" onRefresh={() => { void me.refetch(); void parcels.refetch(); }}>
      <T v="small">Trucks and tempos with free space carry your parcel.</T>
      <Segments id="goods-tab" value={tab} onChange={(t) => router.setParams({ tab: t })} options={[["send", "Send a parcel"], ["carry", "I have space"], ["mine", "My parcels", parcels.data?.filter(parcelAsksMe).length]]} />
      {tab === "send" ? <SendTab /> : null}
      {tab === "carry" ? me.data ? <CarrierTab carrier={me.data.carrier} /> : me.isError ? <T v="small" color={C.roseText}>Could not load Goods.</T> : <Loading /> : null}
      {tab === "mine" ? (
        <>
          {parcels.isError ? <T v="small" color={C.roseText}>Could not load your parcels.</T> : null}
          {parcels.data && !active.length ? <Empty testID="no-active-parcels" title="No active parcels" body="Parcels you send or carry show here." /> : null}
          {active.map((p) => <ParcelRow key={p.id} p={p} />)}
          <Btn label="See finished parcels" variant="outline" onPress={() => router.push("/my-rides?type=goods&when=past" as Href)} />
        </>
      ) : null}
    </Screen>
  );
}
