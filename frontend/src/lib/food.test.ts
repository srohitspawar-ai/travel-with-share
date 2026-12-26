import { describe, expect, it } from "vitest";
import cases from "@/lib/food_labels.json";
import { fits, googleFood, matchesFood, vegLabel } from "@/lib/food";
import { countText, parseHelp, toKm, widerThan } from "@/lib/roadHelp";

describe("veg or non-veg", () => {
  for (const { tags, veg } of cases) it(`${JSON.stringify(tags)} is ${veg}`, () => expect(vegLabel(tags as Record<string, string>)).toBe(veg));
  it("shows a mixed place in both lists and an unknown one only in All", () => {
    expect([fits("both", "veg"), fits("both", "non"), fits("pure", "non"), fits("non", "veg"), fits(null, "veg"), fits(null, "non"), fits(null, "all")]).toEqual([true, true, false, false, false, false, true]);
  });
});

describe("food search", () => {
  const find = (typed: string, name: string, foods = "") => matchesFood({ name, foods }, typed);
  it("finds by name, by food and in Marathi", () => {
    expect(find("sagar", "Hotel Sagar")).toBe(true);
    expect(find("Biryani", "Blue Nile", "biryani")).toBe(true);
    expect(find("Dosa, idli", "Udupi Palace")).toBe(true);
    expect(find("Dosa, idli", "Anand", "south indian")).toBe(true);
    expect(find("misal", "काटाकिर्र मिसळ")).toBe(true);
    expect(find("Tea, snacks", "Good Luck", "cafe")).toBe(true);
    expect(find("", "Anything")).toBe(true);
  });
  it("does not mix up words", () => {
    expect(find("Tea, snacks", "Prime Steak House")).toBe(false);
    expect(find("tea", "Steamy Kitchen")).toBe(false);
    expect(find("Chinese", "Hotel Sai", "indian")).toBe(false);
  });
  it("tells Google what was chosen", () => {
    expect(googleFood("", "all")).toBe("restaurant near me");
    expect(googleFood("Biryani", "non")).toBe("non veg Biryani near me");
    expect(googleFood("", "veg", "Kharadi, Pune")).toBe("veg restaurant near Kharadi, Pune");
  });
});

describe("places", () => {
  const at = (id: number, lat: number, type = "node", tags = {}) => ({ type, id, lat, lon: 73.85, tags: { name: "Sagar", ...tags } });
  it("keeps one number for a place that is on the map twice", () => {
    const list = [at(9, 18.5201, "way"), at(5, 18.5202)];
    expect(parseHelp("food", 18.52, 73.85, list).map((p) => p.id)).toEqual(["node/5"]);
    expect(parseHelp("food", 18.53, 73.85, list).map((p) => p.id)).toEqual(["node/5"]);
  });
  it("adds veg only for food", () => {
    expect(parseHelp("food", 18.52, 73.85, [at(1, 18.52, "node", { name: "Sai Pure Veg" })])[0].veg).toBe("pure");
    expect(parseHelp("petrol", 18.52, 73.85, [at(1, 18.52)])[0]).not.toHaveProperty("veg");
  });
});

describe("how far", () => {
  it("reads the km box", () => expect(["8", "0", "", "50", "51", "999"].map(toKm)).toEqual([8, null, null, 50, 50, 50]));
  it("offers the next bigger distance", () => expect([widerThan(5), widerThan(10), widerThan(30), widerThan(50)]).toEqual([10, 25, 50, null]));
  it("says how many", () => {
    expect(countText(1, 5)).toBe("1 place within 5 km");
    expect(countText(12, 8, "Kharadi")).toBe("12 places within 8 km of Kharadi");
    expect(countText(200, 50)).toBe("The nearest 200 places within 50 km");
  });
});
