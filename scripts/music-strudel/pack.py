"""Lane sounds from the Overtime instrument pack in Strudel Desk.

Each pack sound renders the composer's own instrument, so lane gains are the
composer's gains and no sample scaling applies.
"""

INSTRUMENT_NAMES = {46: "pizzicato", 118: "rhodes", 42: "flute", 4: "sitar", 55: "fretless", 3: "slap", 8: "pop", 91: "marimba", 129: "horns", 130: "organ", 47: "violin", 39: "sax", 6: "dulcimer"}
DRUMS = {"k": "ot_kick", "s": "ot_snare", "g": "ot_rimsnare", "h": "ot_hat", "o": "ot_halfhat", "r": "ot_ride", "b": "ot_bell", "c": "ot_crash", "a": "ot_crash2", "z": "ot_china", "1": "ot_tomhi", "2": "ot_tommid", "3": "ot_tomlow"}
SOLO_ECHO = ".delay(.15).delaytime(DOTTED_EIGHTH).delayfeedback(.55)"
LONG_ECHO = ".delay(.25).delaytime(DOTTED_EIGHTH).delayfeedback(.33)"


def note(chain, **extra):
    return {"kind": "note", "hold": True, "pack": True, "level": 1.0, "chain": chain, **extra}


def guitar(sound, gate="", legato=False, takes=3):
    return note(f'.s("{sound}"){gate}', mono=True, legato=legato, doubled=True, takes=takes)


FIXED = {
    "clean": note('.s("ot_clean").n(irand(3))' + LONG_ECHO, hold=False),
    "pad": note('.s("ot_pad")'),
    "riff": guitar("ot_palm", ".withHap(mute(1.67))", legato=True),
    "ring": guitar("ot_ring", ".withHap(mute(7))", legato=True),
    "edge": guitar("ot_palm"),
    "chug": guitar("ot_dead", takes=6),
    "chugHold": guitar("ot_held", takes=6),
    "leadGuitar": note('.s("ot_lead")' + LONG_ECHO, variants=True),
    "bass": note('.s("ot_bass").lpf(1300)'),
    "kit": {"kind": "token", "hold": False, "pack": True, "chain": ""},
    "air": {"kind": "token", "hold": False, "chain": ""},
}


def lead(v, prism):
    sound = '.s("ot_prism")' if prism else f'.s("ot_voice").n({v})'
    return note(sound + LONG_ECHO, glide=True, accent=True)


def scream(v, prism):
    sound = '.s("ot_prism")' if prism else f'.s("ot_voice").n({v})'
    return note(sound + ".glide(-7).accent(1)" + SOLO_ECHO)


def part(number, fret):
    if fret:
        return note(f'.s("ot_{INSTRUMENT_NAMES[number]}_fret")', glide=True)
    return note(f'.s("ot_{INSTRUMENT_NAMES[number]}")' + LONG_ECHO)


def pack_sound(name, v, prism=False, fret=False):
    if name == "chip":
        return note(f'.s("ot_chip").n({v})' + SOLO_ECHO)
    if name == "lead":
        return lead(v, prism)
    if name == "scream":
        return scream(v, prism)
    if name == "guest":
        return note(f'.s("ot_guest{v}")' + SOLO_ECHO)
    if name.startswith("part"):
        return part(int(name[4:]), fret)
    return FIXED[name]
