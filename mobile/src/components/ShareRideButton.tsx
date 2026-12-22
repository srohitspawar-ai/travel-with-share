import { Linking, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { PARTICIPATION, shortPlace } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { Participation } from "@/lib/types";
import { Btn, Row } from "./ui";

/** Public web link (opens in any browser, even without the app). */
export function rideShareUrl(id: string): string {
  return `${process.env.EXPO_PUBLIC_BACKEND_URL ?? ""}/ride/${id}`;
}

export default function ShareRideButton({ id, participation, from, to, testID }: { id: string; participation: Participation; from: string; to: string; testID: string }) {
  const url = rideShareUrl(id);
  const text = `${PARTICIPATION[participation].invite}\n${shortPlace(from)} → ${shortPlace(to)} on TRAVEL WITH SHARE\n${url}`;
  const whatsapp = async () => {
    const wa = `whatsapp://send?text=${encodeURIComponent(text)}`;
    try {
      if (await Linking.canOpenURL(wa)) return void (await Linking.openURL(wa));
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
    } catch {
      await Share.share({ message: text });
    }
  };
  const copy = async () => {
    await Clipboard.setStringAsync(url);
    toast.success("Ride link copied");
  };
  return (
    <Row>
      <Btn testID={`${testID}-whatsapp`} label="Share on WhatsApp" icon="share-2" variant="whatsapp" onPress={whatsapp} style={{ flex: 1 }} />
      <Btn testID={`${testID}-copy`} label="Copy" icon="link" variant="outline" onPress={copy} />
    </Row>
  );
}
