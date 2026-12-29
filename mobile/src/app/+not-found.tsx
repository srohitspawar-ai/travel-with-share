import { usePathname, useRouter } from "expo-router";
import { openUrl } from "@/components/bits";
import { Btn, Card, Screen, T } from "@/components/ui";
import { SITE } from "@/lib/api";

/** Some alerts open pages that only the website has, such as the company pages. */
export default function NotHere() {
  const path = usePathname();
  const router = useRouter();
  return <Screen testID="not-here"><Card><T v="h2">This page is on the website</T><Btn big icon="external-link" label="Open the website" onPress={() => openUrl(`${SITE}${path}`)} /><Btn variant="outline" label="Go to Home" onPress={() => router.replace("/")} /></Card></Screen>;
}
