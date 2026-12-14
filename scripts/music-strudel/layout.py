A = "Overtime/arrange.py:"
GUEST_NAMES = ["violin", "sax", "sitar", "dulcimer", "organ"]
INSTRUMENT_NAMES = {4: "sitar", 6: "dulcimer", 42: "flute", 46: "pizzicato", 47: "violin", 55: "fretless", 3: "slap", 8: "pop", 91: "marimba", 118: "rhodes", 129: "horns", 130: "organ"}
DRUM_BUSES = {"drums": ["kit", "pulse"], "cymbals": ["cym"], "blast": ["blast"]}
PALM = ["palm", "clamp", "rake"]
RING = ["ring", "open", "fall"]
DEAD = ["third/score.py:40", "third/score.py:41", "third/score.py:43"]
HELD = ["fourth/session.py:47", "fourth/session.py:48", "fourth/session.py:50"]


def melodic(v):
    return [
        {"name": "chip", "sites": [A + "91", "revision/recut.py:98"], "sound": "chip"},
        {"name": "chipEcho", "sites": [A + "93"], "sound": "chip"},
        {"name": "chipLow", "sites": [A + "95"], "sound": "chip"},
        {"name": "chipArp", "sites": [A + "99"], "sound": "chip"},
        {"name": "lead", "sites": [A + "52"], "sound": "lead"},
        {"name": "scream", "sites": [A + "159"], "sound": "scream"},
        {"name": GUEST_NAMES[v], "sites": [A + "47"], "sound": "guest"},
        {"name": "clean", "sites": [A + "45"], "sound": "clean"},
        {"name": "pad", "sites": [A + "71"], "sound": "pad"},
    ]


def instruments(parts):
    return [{"name": INSTRUMENT_NAMES[part], "tone": "instrument", "part": part, "sound": f"part{part}"} for part in parts]


def guitars():
    return [
        {"name": "riff", "buses": ["guitar", "pulse"], "tone": ["guitar", "takes"], "art": PALM, "sound": "riff"},
        {"name": "ring", "buses": ["guitar", "pulse"], "tone": ["guitar", "takes"], "art": RING, "sound": "ring"},
        {"name": "edge", "buses": ["edge"], "tone": ["guitar", "takes"], "sound": "edge"},
        {"name": "chug", "sites": DEAD, "sound": "chug"},
        {"name": "chugHold", "sites": HELD, "sound": "chugHold"},
        {"name": "bass", "any": [{"tone": "bass"}, {"sites": ["revision/recut.py:79", "revision/recut.py:80"]}], "sound": "bass"},
    ]


def rhythm(bpm):
    lanes = [{"name": name, "buses": buses, "tone": "drum", "sound": "kit"} for name, buses in DRUM_BUSES.items()]
    air_tokens = {A + "250": "subdrop", A + "255": f"swell{bpm}", "fourth/session.py:129": "subdrop"}
    lanes.append({"name": "air", "buses": ["air"], "sound": "air", "tokens": air_tokens})
    lanes.append({"name": "screamFx", "sites": [A + "259"], "sound": "air", "tokens": {A + "259": f"chirp{bpm}"}})
    return lanes


EXTRAS = {
    0: instruments([46, 118, 42]),
    2: instruments([4, 118, 42, 46, 55, 3, 8]),
    3: instruments([91, 118, 46, 3, 8, 55]),
    4: instruments([118, 129]) + [{"name": "leadGuitar", "sites": ["fourth/session.py:31"], "sound": "leadGuitar"}],
}


def merged(lanes):
    named = {}
    for lane in lanes:
        twin = named.get(lane["name"])
        if twin is None:
            named[lane["name"]] = lane
            continue
        twin["any"] = [*twin.pop("any", [{k: v for k, v in twin.items() if k in MATCH_KEYS}]), {k: v for k, v in lane.items() if k in MATCH_KEYS}]
        for key in MATCH_KEYS:
            twin.pop(key, None)
    return list(named.values())


MATCH_KEYS = ("sites", "buses", "art", "part", "tone")


IRON = [
    {"name": "chip", "sites": ["iron:chip"], "sound": "chip25"},
    {"name": "chipEcho", "sites": ["iron:echo"], "sound": "chip48"},
    {"name": "chipRun", "sites": ["iron:run"], "sound": "chip50"},
    {"name": "industrial", "sites": ["iron:industrial"], "sound": "industrial"},
    {"name": "leadGuitar", "sites": ["iron:electric"], "sound": "leadGuitar"},
    {"name": "riff", "sites": ["iron:riff"], "art": "palm", "sound": "ironRiff"},
    {"name": "ring", "sites": ["iron:riff"], "art": "ring", "sound": "ironRing"},
    {"name": "tremolo", "sites": ["iron:tremolo"], "sound": "tremolo"},
    {"name": "bass", "sites": ["iron:bass"], "sound": "bass"},
    {"name": "sub", "sites": ["iron:sub", "iron:pulse"], "sound": "sub"},
    {"name": "drums", "sites": ["iron:drums"], "buses": ["kit"], "sound": "kit"},
    {"name": "blast", "sites": ["iron:drums"], "buses": ["blast"], "sound": "kit"},
]


def lanes_for(song, bpm):
    if song == "iron":
        return IRON
    return merged(melodic(song) + EXTRAS[song] + guitars() + rhythm(bpm))
