import statistics
from collections import Counter, defaultdict

STEP = .05
NEAR_ONE = .07


def main_gain(note, main_bus):
    return note["gains"].get(main_bus) or max(note["gains"].values())


def snap(value):
    snapped = round(value / STEP) * STEP
    return 1.0 if abs(snapped - 1) < NEAR_ONE else round(snapped, 2)


def common(values):
    counts = Counter(round(v, 3) for v in values)
    return max(counts, key=lambda v: (counts[v], v))


def token_levels(notes, main_bus, sample_levels):
    per = defaultdict(list)
    for n in notes:
        per[n["token"]].append(main_gain(n, main_bus))
    medians = {t: statistics.median(g) for t, g in per.items()}
    reference = max(per, key=lambda t: (len(per[t]), medians[t]))
    loudness = {t: medians[t] / sample_levels[t] for t in per}
    relative = {t: round(loudness[t] / loudness[reference], 2) for t in sorted(per)}
    return medians, loudness[reference], relative


def unit_gains(notes, main_bus, medians=None):
    if medians:
        return [main_gain(n, main_bus) / medians[n["token"]] for n in notes]
    base = common(main_gain(n, main_bus) for n in notes)
    return [main_gain(n, main_bus) / base for n in notes]


def section_factors(notes, gains, labels):
    per = defaultdict(list)
    for n, g in zip(notes, gains):
        per[labels[int(n["t"] // 64) % len(labels)]].append(g)
    factors = {label: snap(statistics.median(v)) for label, v in per.items()}
    kept = {}
    for label, factor in sorted(factors.items()):
        letter = label.rstrip("0123456789")
        if factor != 1.0 and not (label != letter and factors.get(letter) == factor):
            kept[label] = factor
    return kept, factors


def velocity_pattern(notes, gains, labels, factors):
    slots = defaultdict(list)
    for n, g in zip(notes, gains):
        slots[round(n["t"]) % 16].append(g / factors.get(labels[int(n["t"] // 64) % len(labels)], 1))
    filled = {s: statistics.median(v) for s, v in slots.items() if len(v) >= 3}
    if len(filled) < 2:
        return None
    mean = statistics.mean(filled.values())
    values = [snap(filled.get(s, mean) / mean) for s in range(16)]
    return None if set(values) == {1.0} else compress(values)


def compress(values):
    for period in (1, 2, 4, 8, 16):
        if all(values[i] == values[i % period] for i in range(16)):
            body = " ".join(f"{v:g}" for v in values[:period])
            return f"[{body}]*{16 // period}" if period < 16 else f"[{body}]"
    return None
