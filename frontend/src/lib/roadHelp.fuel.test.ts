import { expect, it } from "vitest";
import { parseHelp, type HelpKind } from "@/lib/roadHelp";

/** The same rules as backend/tests/app/test_help_fuel.py. */
const at = (kind: HelpKind, places: Record<string, string>[]) => parseHelp(kind, 18.5, 73.8, places.map((tags, i) => ({ lat: 18.5 + i / 100, lon: 73.8, tags })));
const names = (kind: HelpKind, places: Record<string, string>[]) => at(kind, places).map((p) => p.name);
const PUMPS = [
  { name: "Indian Oil", "fuel:diesel": "yes", "fuel:cng": "yes" },
  { name: "MNGL CNG Station" },
  { brand: "HP" },
  { operator: "Mahanagar Gas", "fuel:cng": "yes" },
  { name: "Shree petrol and CNG pump" },
  { name: "Old CNG", "fuel:cng": "no", "fuel:diesel": "yes" },
  {},
] as Record<string, string>[];

it("tells petrol and CNG apart", () => {
  expect(names("cng", PUMPS)).toEqual(["Indian Oil", "MNGL CNG Station", "CNG pump", "Shree petrol and CNG pump"]);
  expect(names("petrol", PUMPS)).toEqual(["Indian Oil", "HP", "Shree petrol and CNG pump", "Old CNG", "Petrol pump"]);
});

it("shows only the plugs that the map knows", () => {
  expect(at("electric", [
    { "socket:type2_combo": "2", "socket:type2": "1", motorcar: "yes", name: "a" },
    { "socket:type2": "1", "socket:type2_cable": "1", motorcar: "yes", motorcycle: "yes", name: "b" },
    { "socket:chademo": "no", scooter: "yes", name: "c" },
    { name: "d" },
  ]).map((p) => p.plugs)).toEqual(["CCS2, Type 2. For cars", "Type 2. For cars and bikes", "For bikes", ""]);
});

it("names chargers by their company and leaves private ones out", () => {
  expect(names("electric", [{ operator: "Tata Power" }, { access: "private", name: "Office" }, { network: "Statiq" }, {}] as Record<string, string>[])).toEqual(["Tata Power", "Statiq", "Electric charger"]);
});
