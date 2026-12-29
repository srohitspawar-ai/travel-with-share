import { expect, it } from "vitest";
import { parseHelp, phoneText, type HelpKind } from "@/lib/roadHelp";

const numbers = (kind: HelpKind, places: Record<string, string>[]) => parseHelp(kind, 15.49, 73.82, places.map((tags, i) => ({ lat: 15.49 + i / 1000, lon: 73.82, tags }))).map((p) => p.phone);

it("never shows one number for different hotels", () => {
  expect(numbers("hotel", [
    { name: "A", phone: "+91 832 1111111" },
    { name: "B", phone: "0832 1111111" },
    { name: "C", phone: "+91 832 1111111; +91 832 2222222" },
    { name: "D", phone: "+91 832 3333333" },
    { name: "E" },
  ])).toEqual([null, null, "+918322222222", "+918323333333", null]);
});

it("keeps the number of one hotel that is on the map twice", () => {
  expect(numbers("hotel", [{ name: "A", phone: "+91 832 1111111" }, { name: "a", phone: "+91 832 1111111" }])).toEqual(["+918321111111"]);
});

it("leaves hospitals alone, two wings may share a number", () => {
  expect(numbers("hospital", [{ name: "A", phone: "+91 832 1111111" }, { name: "B", phone: "+91 832 1111111" }])).toEqual(["+918321111111", "+918321111111"]);
});

it("writes a number so that people can read it", () => {
  expect(["+918321234567", "9876543210", "08321234567", "18001234567"].map(phoneText)).toEqual(["+91 83212 34567", "98765 43210", "08321234567", "18001234567"]);
});
