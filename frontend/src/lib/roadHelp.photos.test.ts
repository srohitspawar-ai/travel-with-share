import { describe, expect, it } from "vitest";
import { photosUrl } from "@/lib/roadHelp";

describe("photosUrl", () => {
  it("opens the hotel by name at its own place on the map", () => {
    expect(photosUrl({ name: "Hotel Sai & Sons / Lodge", lat: 18.55, lng: 73.94 })).toBe("https://www.google.com/maps/search/Hotel%20Sai%20%26%20Sons%20%2F%20Lodge/@18.55,73.94,17z");
  });
});
