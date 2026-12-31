"""Fair fare-sharing engine. Money is computed in minor units (paise for INR) so shares
always sum exactly to the total. Currency-agnostic: the code is carried through, and
MINOR_UNITS lists the decimals per currency for future markets."""

from models.fare import FareEstimate, FareInput, FareResult, FareShare

MINOR_UNITS = {"INR": 2, "USD": 2, "EUR": 2, "GBP": 2, "AED": 2, "JPY": 0}
CAB_LABELS = {"ola": "Ola", "uber": "Uber", "rapido": "Rapido", "other": "taxi", "undecided": "cab"}

# Indicative city cab rates (INR) for estimates only — always editable by the user.
EST_BASE = {"ola": 60, "uber": 60, "rapido": 40, "other": 60, "undecided": 60}
EST_PER_KM = {"ola": 18, "uber": 18, "rapido": 14, "other": 18, "undecided": 18}
EST_PER_MIN = 1.5


def estimate_cab_fare(distance_km: float, duration_min: float, provider: str = "undecided", rate_per_km: float | None = None, currency: str = "INR") -> FareEstimate:
    base = EST_BASE.get(provider, 60)
    per_km = rate_per_km if rate_per_km is not None else EST_PER_KM.get(provider, 18)
    total = round(base + per_km * distance_km + EST_PER_MIN * duration_min)
    return FareEstimate(distance_km=distance_km, duration_min=duration_min, base_fare=base, rate_per_km=per_km, rate_per_min=EST_PER_MIN, estimated_fare=total, currency=currency,
                        note="Estimate only - the real fare is what the cab app shows when you book. Surge pricing is not included.")


def _split(total_minor: int, weights: list[float]) -> list[int]:
    """Largest-remainder split of an integer amount by weights."""
    if total_minor == 0 or not weights:
        return [0] * len(weights)
    s = sum(weights)
    if s <= 0:
        weights, s = [1.0] * len(weights), float(len(weights))
    raw = [total_minor * w / s for w in weights]
    floors = [int(r) for r in raw]
    remainder = total_minor - sum(floors)
    order = sorted(range(len(raw)), key=lambda i: raw[i] - floors[i], reverse=True)
    for i in order[:remainder]:
        floors[i] += 1
    return floors


def calculate(inp: FareInput) -> FareResult:
    scale = 10 ** MINOR_UNITS.get(inp.currency, 2)
    to_minor = lambda v: int(round(v * scale))  # noqa: E731
    notes: list[str] = []

    if inp.mode == "own_car":
        base = inp.trip_distance_km * (inp.fuel_cost_per_km or 0)
        base_source = f"Fuel: {inp.trip_distance_km:g} km × {inp.fuel_cost_per_km or 0:g}/km"
    else:
        base = inp.booked_fare or 0
        label = CAB_LABELS.get(inp.mode, inp.mode)
        base_source = f"Estimated {label} fare (not booked yet)" if inp.fare_is_estimate else f"Booked {label} fare"
        if inp.fare_is_estimate:
            notes.append("This is an estimated fare - the cab has not been booked yet. Final shares change if the booked fare differs.")

    base_m = to_minor(base)
    tolls_m = to_minor(inp.tolls)
    detour_m = to_minor(inp.extra_distance_km * inp.extra_rate_per_km)
    waiting_m = to_minor(inp.waiting_minutes * inp.waiting_rate_per_min)

    n = len(inp.passengers)
    if inp.split_method == "distance" and any(p.distance_km > 0 for p in inp.passengers):
        weights = [p.distance_km for p in inp.passengers]
        notes.append("Trip fare and tolls split in proportion to each person's distance.")
    else:
        weights = [1.0] * n
        notes.append("Trip fare and tolls split equally.")

    trip = _split(base_m, weights)
    tolls = _split(tolls_m, weights)

    detour_payers = [1.0 if p.pays_detour else 0.0 for p in inp.passengers]
    if detour_m and not any(detour_payers):
        detour_payers = [1.0] * n
    elif detour_m:
        notes.append("Extra route distance is paid by the person who caused the detour.")
    detour = _split(detour_m, detour_payers)

    wait_payers = [1.0 if p.pays_waiting else 0.0 for p in inp.passengers]
    if waiting_m and not any(wait_payers):
        wait_payers = [1.0] * n
    elif waiting_m:
        notes.append("Waiting charges are paid by the person the vehicle waited for.")
    waiting = _split(waiting_m, wait_payers)

    shares = [
        FareShare(
            name=p.name,
            distance_km=p.distance_km,
            trip_share=trip[i] / scale,
            toll_share=tolls[i] / scale,
            detour_charge=detour[i] / scale,
            waiting_charge=waiting[i] / scale,
            total=(trip[i] + tolls[i] + detour[i] + waiting[i]) / scale,
        )
        for i, p in enumerate(inp.passengers)
    ]
    total_m = base_m + tolls_m + detour_m + waiting_m
    return FareResult(
        currency=inp.currency,
        base_cost=base_m / scale,
        base_source=base_source,
        tolls=tolls_m / scale,
        detour_cost=detour_m / scale,
        waiting_cost=waiting_m / scale,
        total=total_m / scale,
        per_person_equal=_split(total_m, [1.0] * n)[0] / scale,
        shares=shares,
        notes=notes,
    )
