/** Veg or non-veg, and food search, for the places in Help on the road. Labels follow the same rules as backend/lib/food.py. */
export type Veg = "pure" | "both" | "some" | "non";
type Tags = Record<string, string | undefined>;

const NON_VEG = /\bnon[\s-]*veg|\b(?:chicken|mutton|biryani|biriyani|kebabs?|kababs?|seafood|sea food|fish|prawns?)\b|मटण|मटन|चिकन|बिर्याणी|बिरयानी|मांसाहारी/i;
const PURE = /\bpure[\s-]*veg|\bshuddh?a?\s+(?:shakahari|veg)|\bshakahari\b|शाकाहारी/i;
const VEG = /\bveg\b|\bvegetarian\b/i;
const NON_WORD = /\bnon[\s-]*veg(?:etarian)?\b/gi;

export function vegLabel(tags: Tags): Veg | null {
  const name = `${tags.name ?? ""} ${tags["name:en"] ?? ""}`;
  const text = `${name} ${(tags.cuisine ?? "").replace(/[_;]/g, " ")}`;
  const diet = tags["diet:vegetarian"];
  if (diet === "only" || tags["diet:vegan"] === "only") return "pure";
  if (diet === "no") return "non";
  const rest = text.replace(NON_WORD, " ");
  const veg = diet === "yes" || diet === "limited" || VEG.test(rest) || PURE.test(rest);
  if (rest !== text) return veg ? "both" : "non";
  if (PURE.test(rest)) return "pure";
  if (VEG.test(name)) return "some";
  if (NON_VEG.test(text)) return veg ? "both" : "non";
  return veg ? "some" : null;
}

export const foodsOf = (tags: Tags) => [tags.cuisine, tags.amenity === "cafe" ? "cafe" : "", tags.name].join(" ").replace(/[_;,\s]+/g, " ").trim().toLowerCase().slice(0, 200);

export const VEG_TEXT: Record<Veg, string> = { pure: "Pure veg", both: "Veg and non-veg", some: "Veg food too", non: "Non-veg" };
export type VegChoice = "all" | "veg" | "non";
export const fits = (veg: Veg | null | undefined, choice: VegChoice) => choice === "all" || (choice === "veg" ? veg === "pure" || veg === "both" || veg === "some" : veg === "non" || veg === "both");

/** The ready buttons, and the words that mean the same on a map or a signboard. */
export const FOODS: { name: string; words: string[] }[] = [
  { name: "Thali", words: ["thali", "bhojnalay", "bhojanalay", "khanaval", "khanawal", "lunch home", "थाळी", "थाली", "भोजनालय", "खानावळ"] },
  { name: "Biryani", words: ["biryani", "biriyani", "बिर्याणी", "बिरयानी"] },
  { name: "Misal, vada pav", words: ["misal", "vada pav", "vadapav", "wada pav", "मिसळ", "वडापाव", "वडा पाव"] },
  { name: "Dosa, idli", words: ["dosa", "idli", "udupi", "udipi", "south indian", "डोसा", "इडली"] },
  { name: "Tea, snacks", words: ["tea", "chai", "chaha", "amruttulya", "snacks", "cafe", "coffee", "coffee shop", "चहा", "चाय"] },
  { name: "Chinese", words: ["chinese", "noodle", "noodles", "momo", "momos"] },
];

const plain = (s: string) => s.toLowerCase().replace(/[_;,.\s]+/g, " ").trim();
/** "tea" must not find "steak". */
const has = (text: string, word: string) => {
  if (!/^[a-z ]+$/.test(word)) return text.includes(word);
  return ` ${text.replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")} `.includes(` ${word}`);
};

export function matchesFood(place: { name: string; foods?: string }, typed: string): boolean {
  const q = plain(typed);
  if (!q) return true;
  const text = plain(`${place.name} ${place.foods ?? ""}`);
  if (text.includes(q) && (q.length > 3 || has(text, q))) return true;
  const group = FOODS.find((f) => plain(f.name) === q || f.words.some((w) => w === q));
  return !!group?.words.some((w) => has(text, w));
}

export function googleFood(typed: string, choice: VegChoice, near = "me"): string {
  const kind = choice === "veg" ? "veg" : choice === "non" ? "non veg" : "";
  return [kind, typed.trim() || "restaurant", `near ${near}`].filter(Boolean).join(" ");
}
