import type { IconName } from "@/components/bits";
import type { HelpKind } from "./roadHelp";
import { C } from "./theme";

export const HELP: { kind: HelpKind; title: string; text: string; list: string; icon: IconName; color: string; dark?: boolean }[] = [
  { kind: "mechanic", title: "Mechanic", text: "Car, bike, tyre", list: "Mechanics near you", icon: "wrench", color: C.sky },
  { kind: "petrol", title: "Petrol pump", text: "Petrol, diesel, CNG", list: "Petrol pumps near you", icon: "gas-station", color: C.emerald },
  { kind: "hospital", title: "Hospital", text: "Doctor, first aid", list: "Hospitals near you", icon: "hospital-building", color: "#E11D48" },
  { kind: "hotel", title: "Hotel to stay", text: "Hotel, lodge", list: "Hotels near you", icon: "bed", color: C.amber, dark: true },
  { kind: "food", title: "Food, dhaba", text: "Eat and rest", list: "Food near you", icon: "silverware-fork-knife", color: C.amber, dark: true },
  { kind: "police", title: "Police station", text: "Nearest police", list: "Police near you", icon: "police-badge", color: C.sky },
];
