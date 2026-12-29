import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Feather } from "@expo/vector-icons";
import { C, tint } from "@/lib/theme";
import { toast } from "@/lib/toast";
import { Sheet } from "./bits";
import { Btn, T } from "./ui";

/** Phone photos are several MB; shrink to a small JPEG before sending. */
async function shrink(a: ImagePicker.ImagePickerAsset): Promise<string> {
  const job = ImageManipulator.manipulate(a.uri);
  if (Math.max(a.width, a.height) > 1000) job.resize(a.width >= a.height ? { width: 1000 } : { height: 1000 });
  const done = await (await job.renderAsync()).saveAsync({ base64: true, compress: 0.6, format: SaveFormat.JPEG });
  return `data:image/jpeg;base64,${done.base64}`;
}

/** Take or choose a photo. */
export default function PhotoField({ label, value, onChange, testID }: { label: string; value: string; onChange: (v: string) => void; testID: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const pick = async (camera: boolean) => {
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return toast.error("Allow the camera in your phone settings, or choose a photo");
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"] };
      const r = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (r.canceled) return;
      setOpen(false);
      setBusy(true);
      onChange(await shrink(r.assets[0]));
    } catch {
      toast.error("Could not read this photo. Try another one.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Pressable testID={testID} accessibilityRole="button" onPress={() => setOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, borderRadius: 14, borderWidth: 1, borderStyle: value ? "solid" : "dashed", borderColor: value ? C.emerald : C.line, backgroundColor: value ? tint(C.emerald, 0.08) : C.input, padding: 10 }}>
        {value ? <Image source={{ uri: value }} style={{ width: 48, height: 48, borderRadius: 8 }} /> : <Feather name="camera" size={24} color={C.sky} style={{ marginHorizontal: 12 }} />}
        <View style={{ flex: 1 }}><T v="small" color={C.text}>{label}</T><T v="tiny">{busy ? "Getting the photo ready…" : value ? "Tap to change" : "Tap to add"}</T></View>
        {value ? <Feather name="check-circle" size={20} color={C.emerald} /> : null}
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <Btn testID={`${testID}-camera`} label="Take a photo" icon="camera" big onPress={() => void pick(true)} />
        <Btn testID={`${testID}-choose`} label="Choose from my photos" icon="image" variant="outline" big onPress={() => void pick(false)} />
      </Sheet>
    </>
  );
}
