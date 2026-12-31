import { View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { openUrl, Tile } from "@/components/bits";
import { Btn, Card, Screen, T } from "@/components/ui";
import { HELP } from "@/lib/helpKinds";
import { C } from "@/lib/theme";

/** First what saves a life, then what is near. The two calls work without internet. */
export default function RoadHelp() {
  const router = useRouter();
  return (
    <Screen testID="help-screen">
      <Card tone={C.rose} style={{ borderColor: C.rose, borderWidth: 2 }}>
        <T v="h2">Accident or someone hurt?</T>
        <Btn testID="help-call-112" big variant="danger" icon="phone" label="Call 112" onPress={() => openUrl("tel:112")} style={{ minHeight: 62, backgroundColor: "#E11D48" }} />
        <T v="small" color={C.soft}>Police, ambulance and fire. Free, all India.</T>
        <Btn testID="help-call-1033" big variant="outline" icon="phone" label="Call 1033" onPress={() => openUrl("tel:1033")} />
        <T v="small" color={C.soft}>On a national highway: crane, ambulance.</T>
      </Card>
      <T v="h2">What do you need near you?</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>{HELP.filter((k) => k.text).map((k) => <Tile key={k.kind} testID={`help-${k.kind}`} icon={k.icon} color={k.color} dark={k.dark} title={k.title} text={k.text} onPress={() => router.push(`/help/${k.kind}` as Href)} />)}</View>
    </Screen>
  );
}
