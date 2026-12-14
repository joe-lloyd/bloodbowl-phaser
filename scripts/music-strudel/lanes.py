from collections import defaultdict

from pack import DRUMS as PACK_DRUMS

SAME_NOTE = .07
GRID = 3
DRUM_NAMES = {"k": "powerkick", "s": "powersnare", "g": "snare", "h": "hat", "o": "halfhat", "r": "ride", "b": "ridebell", "c": "crash", "a": "crash2", "z": "china", "1": "tomhi", "2": "tommid", "3": "tomlow"}


def midi_of(event):
    src = event["src"]
    if "midi" in src:
        return max(23, min(42, src["midi"])) if src["tone"] == "guitar" else src["midi"]
    if "key" in src:
        return int(src["key"].split("-")[0])
    return src.get("locals", {}).get("n") or src.get("locals", {}).get("m")


def art_of(event):
    src = event["src"]
    if "art" in src:
        return src["art"]
    parts = src.get("key", "").split("-")
    return parts[1] if len(parts) == 3 else None


def variant_of(event):
    parts = event["src"].get("key", "").split("-")
    return int(parts[1]) if len(parts) == 2 else 0


def one_of(value, allowed):
    return value in allowed if isinstance(allowed, list) else value == allowed


def matches(lane, event):
    if "any" in lane:
        return any(matches(alt, event) for alt in lane["any"])
    checks = {
        "sites": lambda v: event["site"] in v,
        "buses": lambda v: event["bus"] in v,
        "art": lambda v: one_of(art_of(event), v),
        "part": lambda v: event["src"].get("part") == v,
        "tone": lambda v: one_of(event["src"]["tone"], v),
    }
    return all(test(lane[key]) for key, test in checks.items() if key in lane)


def assign(specs, events):
    claimed = defaultdict(list)
    for event in events:
        if event["gain"] <= 0:
            continue
        spec = next((s for s in specs if matches(s, event)), None)
        claimed[spec["name"] if spec else None].append(event)
    return claimed


def token_of(spec, sound, event):
    if sound["kind"] == "token":
        names = PACK_DRUMS if sound.get("pack") else DRUM_NAMES
        return spec.get("tokens", {}).get(event["site"]) or names[event["src"]["kind"]]
    return midi_of(event)


def collapse(spec, sound, events, main_bus):
    notes = []
    for event in sorted(events, key=lambda e: e["t"]):
        event = {**event, "t": round(event["t"] * GRID) / GRID}
        token = token_of(spec, sound, event)
        twin = next((n for n in reversed(notes[-12:]) if n["token"] == token and abs(n["t"] - event["t"]) <= SAME_NOTE), None)
        if twin is None:
            notes.append({"t": event["t"], "len": event["len"], "token": token, "variant": variant_of(event), "gains": defaultdict(float), "counts": defaultdict(int), "pans": [], "main_pans": [], "event": event})
            twin = notes[-1]
        twin["gains"][event["bus"]] += event["gain"]
        twin["counts"][event["bus"]] += 1
        twin["pans"].append(event["pan"])
        if event["bus"] == main_bus:
            twin["len"] = max(twin["len"], event["len"])
            twin["main_pans"].append(event["pan"])
    return [per_take(n) for n in notes] if sound.get("doubled") and sound.get("pack") else notes


def per_take(note):
    return {**note, "gains": defaultdict(float, {bus: gain / note["counts"][bus] for bus, gain in note["gains"].items()})}


def main_bus_of(spec, events):
    present = {e["bus"] for e in events}
    preferred = [b for b in spec.get("buses", []) if b in present]
    if preferred:
        return preferred[0]
    return max(present, key=lambda b: sum(e["gain"] for e in events if e["bus"] == b))
