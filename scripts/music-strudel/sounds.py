from pack import pack_sound

ECHO = ".delay({wet}).delaytime(DOTTED_EIGHTH).delayfeedback(.33)"


def guitar(sample, gate):
    return {"kind": "note", "hold": True, "mono": True, "doubled": True, "takes": 3, "sample": sample, "chain": f'.s("{sample}"){gate}'}


IRON = {
    "ironRiff": guitar("bassvi_palm", ".clip(1).release(.014)"),
    "ironRing": guitar("bassvi_ring", ".clip(1).release(.014)"),
    "tremolo": guitar("bassvi_palm", ".clip(1).release(.014)"),
    "leadGuitar": {"kind": "note", "hold": True, "sample": "leadgtr", "variants": True, "chain": '.s("leadgtr").clip(1).release(.03)' + ECHO.format(wet=.22)},
    "bass": {"kind": "note", "hold": True, "sample": "synthbass", "chain": '.s("synthbass").clip(1).release(.025).lpf(1300)'},
    "kit": {"kind": "token", "hold": False, "chain": ""},
    "chip25": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("pulse").pw(.25).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02)' + ECHO.format(wet=.2)},
    "chip48": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("pulse").pw(.48).clip(.9).attack(.002).decay(.3).sustain(.2).release(.02)' + ECHO.format(wet=.2)},
    "chip50": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("square").clip(.9).attack(.002).decay(.2).sustain(.2).release(.02)'},
    "industrial": {"kind": "note", "hold": True, "level": 1.4, "chain": '.s("sawtooth").lpf(2600).lpq(6).shape(.35).attack(.001).decay(.3).sustain(.5).release(.03)' + ECHO.format(wet=.15)},
    "sub": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("sine").penv(12).pdecay(.04).attack(.001).decay(.35).sustain(.2).release(.05)'},
}


def sound_for(name, song, prism=False, fret=False):
    return IRON[name] if song == "iron" else pack_sound(name, song, prism, fret)
