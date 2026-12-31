import { Platform, View } from "react-native";
import { formatKm } from "@/lib/format";
import { phoneText, type HelpPlace } from "@/lib/roadHelp";
import { C } from "@/lib/theme";
import { IconBox, openUrl, type IconName } from "./bits";
import { Btn, Card, Row, T } from "./ui";

const way = (p: HelpPlace) => (Platform.OS === "ios" ? `https://maps.apple.com/?daddr=${p.lat},${p.lng}` : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`);

/** One place in Help on the road: how far, call, show the way. */
export default function PlaceCard({ place: p, from, index: i, icon, color, dark, badge, number, children }: { place: HelpPlace; from?: string; index: number; icon: IconName; color: string; dark?: boolean; badge?: React.ReactNode; number?: boolean; children?: React.ReactNode }) {
  return (
    <Card testID={`help-place-${i}`}>
      <Row style={{ gap: 12 }}><IconBox icon={icon} color={color} dark={dark} size={44} /><View style={{ flex: 1 }}><T v="h3">{p.name}</T><T v="small">{`${formatKm(p.distance_km)} ${from ? `from ${from}` : "away"}`}</T>{p.plugs ? <T v="small" color={C.emeraldText} testID={`help-plugs-${i}`}>{`${p.plugs.startsWith("For") ? "" : "Plugs: "}${p.plugs}`}</T> : null}</View></Row>
      {badge ? <Row style={{ flexWrap: "wrap" }}>{badge}</Row> : null}
      {number ? p.phone ? <T v="h2" testID={`help-number-${i}`}>{phoneText(p.phone)}</T> : <T v="small">No phone number found</T> : null}
      <Row>
        {p.phone ? <Btn testID={`help-phone-${i}`} label="Call" icon="phone" variant="success" onPress={() => openUrl(`tel:${p.phone}`)} style={{ flex: 1 }} /> : null}
        <Btn testID={`help-way-${i}`} label="Show the way" icon="navigation" onPress={() => openUrl(way(p))} style={{ flex: 1 }} />
      </Row>
      {children}
    </Card>
  );
}
