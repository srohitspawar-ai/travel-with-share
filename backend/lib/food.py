"""Is a place veg or non-veg, from what the map says or from words in its name. Never guessed from anything else.

Mirrored in frontend/src/lib/food.ts. Both are tested with frontend/src/lib/food_labels.json."""

import re

NON_VEG = re.compile(r"\bnon[\s-]*veg|\b(?:chicken|mutton|biryani|biriyani|kebabs?|kababs?|seafood|sea food|fish|prawns?)\b|मटण|मटन|चिकन|बिर्याणी|बिरयानी|मांसाहारी", re.I)
PURE = re.compile(r"\bpure[\s-]*veg|\bshuddh?a?\s+(?:shakahari|veg)|\bshakahari\b|शाकाहारी", re.I)
VEG = re.compile(r"\bveg\b|\bvegetarian\b", re.I)
NON_WORD = re.compile(r"\bnon[\s-]*veg(?:etarian)?\b", re.I)


def veg_label(tags: dict) -> str | None:
    """pure: only veg. both: veg and non-veg. some: has veg food, the rest is not known. non: non-veg. None: not known."""
    name = " ".join(str(tags.get(k) or "") for k in ("name", "name:en"))
    text = f"{name} {str(tags.get('cuisine') or '').replace('_', ' ').replace(';', ' ')}"
    diet, vegan = tags.get("diet:vegetarian"), tags.get("diet:vegan")
    if diet == "only" or vegan == "only":
        return "pure"
    if diet == "no":
        return "non"
    rest = NON_WORD.sub(" ", text)
    says_non = bool(NON_WORD.search(text))
    veg = diet in ("yes", "limited") or bool(VEG.search(rest) or PURE.search(rest))
    if says_non:
        return "both" if veg else "non"
    if PURE.search(rest):
        return "pure"
    if VEG.search(name):  # "Veg Biryani" is not a sign of meat
        return "some"
    if NON_VEG.search(text):
        return "both" if veg else "non"
    return "some" if veg else None


def foods(tags: dict) -> str:
    """Words the food search looks at, beside the name."""
    parts = [str(tags.get("cuisine") or ""), "cafe" if tags.get("amenity") == "cafe" else "", str(tags.get("name") or "")]
    return re.sub(r"[_;,\s]+", " ", " ".join(parts)).strip().lower()[:200]


def place_id(element: dict) -> str | None:
    """The map's own number for the place, the same for everyone, so stars stay with it."""
    tags = element.get("tags") or {}
    kind, number = element.get("type") or tags.get("osm_type"), element.get("id") or tags.get("osm_id")
    kind = {"n": "node", "w": "way", "r": "relation"}.get(str(kind).lower(), kind)
    return f"{kind}/{number}" if kind in ("node", "way", "relation") and str(number).isdigit() else None
