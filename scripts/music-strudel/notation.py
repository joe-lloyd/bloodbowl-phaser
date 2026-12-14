UNITS = 48
GRIDS = (1, 2, 4, 8, 16, 12, 24, 48)
FLATS = ["c", "db", "d", "eb", "e", "f", "gb", "g", "ab", "a", "bb", "b"]
SHARPS = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"]
WIDE = 96


def note_name(midi, flats):
    names = FLATS if flats else SHARPS
    return f"{names[midi % 12]}{midi // 12 - 1}"


def token_text(token, sound, flats):
    if sound["kind"] == "note":
        return note_name(int(round(token)), flats)
    return str(token)


def note_length(n, sound):
    if sound.get("legato"):
        return UNITS
    return max(1, round(n["len"] * 3)) if sound.get("hold") else 1


def placed(notes, bar_start, sound, flats):
    mono = sound.get("mono")
    groups = {}
    for n in notes:
        pos = min(UNITS - 1, max(0, round((n["t"] - bar_start) * 3)))
        length = note_length(n, sound)
        text = token_text(n["token"], sound, flats)
        if sound.get("variants") and n.get("variant"):
            text = f"{text}:{n['variant']}"
        key = (pos, length) if sound.get("hold") and not mono else pos
        group = groups.setdefault(key, {"pos": pos, "len": length, "texts": []})
        group["len"] = max(group["len"], length)
        if text not in group["texts"]:
            group["texts"].append(text)
    ordered = sorted(groups.values(), key=lambda g: (g["pos"], -g["len"]))
    if mono:
        for group, after in zip(ordered, [*ordered[1:], {"pos": UNITS}]):
            group["len"] = min(group["len"], after["pos"] - group["pos"])
    return ordered


def voices_of(groups, hold):
    voices = []
    for group in groups:
        free = next((v for v in voices if v["end"] <= group["pos"]), None) if hold else (voices[0] if voices else None)
        if free is None:
            free = {"end": 0, "items": []}
            voices.append(free)
        free["items"].append(group)
        free["end"] = group["pos"] + group["len"]
    return [v["items"] for v in voices]


def clipped(items):
    out = []
    for i, item in enumerate(items):
        stop = items[i + 1]["pos"] if i + 1 < len(items) else UNITS
        out.append({**item, "len": max(1, min(item["len"], stop - item["pos"]))})
    return out


def grid_for(items, exact=False):
    edges = [i["pos"] for i in items] + ([i["pos"] + i["len"] for i in items] if exact else [])
    for grid in GRIDS:
        unit = UNITS // grid
        if all(e % unit == 0 for e in edges):
            return grid
    return UNITS


def chord(texts):
    return texts[0] if len(texts) == 1 else "[" + ",".join(texts) + "]"


def weighted(text, units):
    return text if units == 1 else f"{text}@{units}"


def voice_string(items, hold, exact=False):
    items = clipped(items)
    grid = grid_for(items, exact)
    unit = UNITS // grid
    words, cursor = [], 0
    for item in items:
        start = item["pos"] // unit
        if start > cursor:
            words.extend(rests(start - cursor, grid))
        length = max(1, round(item["len"] / unit)) if hold else 1
        words.append(weighted(chord(item["texts"]), length))
        cursor = start + length
    if cursor < grid:
        words.extend(rests(grid - cursor, grid))
    return repeated(words)


def rests(count, grid):
    return ["~"] * count if grid <= 8 else [weighted("~", count)]


def repeated(words):
    if len(words) > 1 and len(set(words)) == 1 and "@" not in words[0] and words[0] != "~":
        return f"{words[0]}*{len(words)}"
    return " ".join(words)


def bar_string(notes, bar_start, sound, flats):
    if not notes:
        return "~"
    hold = bool(sound.get("hold"))
    voices = voices_of(placed(notes, bar_start, sound, flats), hold)
    return ", ".join(voice_string(v, hold, bool(sound.get("exact"))) for v in voices)


def runs(bars):
    out = []
    for bar in bars:
        if out and out[-1][0] == bar:
            out[-1][1] += 1
        else:
            out.append([bar, 1])
    return out


def bracket(bar):
    return bar if " " not in bar and "," not in bar else f"[{bar}]"


def section_string(bars):
    if len(set(bars)) == 1:
        return quoted([bars[0]], single=True)
    if bars[:2] == bars[2:]:
        bars = bars[:2]
    pieces = [bracket(bar) + (f"!{count}" if count > 1 else "") for bar, count in runs(bars)]
    return quoted(pieces, single=False)


def quoted(pieces, single):
    if single:
        text = pieces[0]
        return f'"{text}"' if len(text) <= WIDE else "`\n    " + text + "\n  `"
    flat = "<" + " ".join(pieces) + ">"
    if len(flat) <= WIDE:
        return f'"{flat}"'
    inner = "\n".join(f"    {p}" for p in pieces)
    return f"`<\n{inner}\n  >`"
