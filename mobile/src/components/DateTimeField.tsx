import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Feather } from "@expo/vector-icons";
import { formatDeparture, formatTime } from "@/lib/format";
import { C, useScreenColour } from "@/lib/theme";
import { Btn, styles, T } from "./ui";

/** Native date + time picker (Android: date then time dialogs; iOS: inline spinner). */
export default function DateTimeField({ label, value, onChange, testID, timeOnly = false }: { label: string; value: Date; onChange: (d: Date) => void; testID: string; timeOnly?: boolean }) {
  const shown = timeOnly ? formatTime(value.toISOString()) : formatDeparture(value.toISOString());
  const colour = useScreenColour();
  const [iosOpen, setIosOpen] = useState(false);
  const open = () => {
    if (Platform.OS === "android" && timeOnly) {
      DateTimePickerAndroid.open({ value, mode: "time", onChange: (e, t) => e.type === "set" && t && onChange(t) });
    } else if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value,
        mode: "date",
        minimumDate: new Date(Date.now() - 60 * 60_000),
        onChange: (e, date) => {
          if (e.type !== "set" || !date) return;
          DateTimePickerAndroid.open({
            value: date,
            mode: "time",
            onChange: (e2, time) => {
              if (e2.type !== "set" || !time) return;
              const d = new Date(date);
              d.setHours(time.getHours(), time.getMinutes(), 0, 0);
              onChange(d);
            },
          });
        },
      });
    } else if (Platform.OS === "ios") setIosOpen(!iosOpen);
  };

  return (
    <View style={{ gap: 6 }}>
      <T v="tiny">{label}</T>
      {Platform.OS === "web" ? (
        <View style={styles.inputWrap}>
          <T v="mono" style={{ padding: 12 }} testID={testID}>{shown}</T>
        </View>
      ) : (
        <Pressable testID={testID} onPress={open} style={[styles.inputWrap, { paddingHorizontal: 12, minHeight: 44, gap: 8 }]}>
          <Feather name="calendar" size={16} color={C.muted} />
          <T v="mono" style={{ flex: 1 }}>{shown}</T>
          <T v="tiny" color={C.skyText}>Change</T>
        </Pressable>
      )}
      {Platform.OS === "ios" && iosOpen ? (
        <>
          <DateTimePicker value={value} mode={timeOnly ? "time" : "datetime"} display="spinner" themeVariant={colour === "bright" ? "light" : "dark"} onChange={(_, d) => d && onChange(d)} />
          <Btn label="Done" variant="outline" onPress={() => setIosOpen(false)} />
        </>
      ) : null}
    </View>
  );
}
