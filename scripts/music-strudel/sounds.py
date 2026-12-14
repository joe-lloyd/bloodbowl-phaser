ECHO = ".delay({wet}).delaytime(DOTTED_EIGHTH).delayfeedback(.33)"
CHIP_DUTY = [.27, .18, .36, .13, .48]
GUEST_PART = [47, 39, 4, 6, 130]
SOUNDFONTS = {
    4: "gm_sitar:1", 6: "gm_dulcimer:2", 39: "gm_tenor_sax:0", 42: "gm_flute:2", 46: "gm_pizzicato_strings:2", 47: "gm_violin:3",
    55: "gm_fretless_bass:0", 3: "gm_slap_bass_1:2", 8: "gm_slap_bass_2:1", 91: "gm_marimba:3", 118: "gm_epiano1:1",
    129: "gm_french_horn:1", 130: "gm_church_organ:3",
}
SUSTAINED = {39, 42, 47, 55, 129, 130}
VOICES = [
    '.s("sine").fm(2.4).fmh(2.003).fmdecay(.12).fmsustain(.2).vib(6.4).vibmod(.29)',
    '.s("sawtooth").vowel("<a o>").vib(5.3).vibmod(.19)',
    '.s("sine").fm(1.6).fmh(1.5).fmdecay(.2).fmsustain(.4).vib(6.8).vibmod(.36)',
    '.s("square").fm(.8).fmh(2).crush(6).vib(9.3).vibmod(.16)',
    '.s("sawtooth").lpf(1700).vib(4.7).vibmod(.41)',
]
PRISM = '.s("sine").fm(1.2).fmh(2).fmdecay(.06).fmsustain(.15).decay(.25).sustain(.55)'
VOICE_SHAPE = ".attack(.004).release(.03).hpf(185).lpf(6800)"


def chip(v):
    return {"kind": "note", "hold": True, "level": 2.0, "chain": f'.s("pulse").pw({CHIP_DUTY[v]}).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02)' + ECHO.format(wet=.15)}


def voice(v, scream=False):
    tone = VOICES[v] + VOICE_SHAPE
    if scream:
        return {"kind": "note", "hold": True, "level": 1.4, "chain": tone + ".penv(-7).pdecay(.03)" + ECHO.format(wet=.15)}
    return {"kind": "note", "hold": True, "glide": True, "level": 1.4, "chain": tone + ".pdecay(.03)" + ECHO.format(wet=.25)}


def soundfont(part, wet=.15):
    hold = part in SUSTAINED
    return {"kind": "note", "hold": hold, "level": 2.5, "chain": f'.s("{SOUNDFONTS[part]}")' + ECHO.format(wet=wet)}


def guitar(sample, gate, legato=False):
    return {"kind": "note", "hold": True, "mono": True, "legato": legato, "doubled": True, "sample": sample, "chain": f'.s("{sample}"){gate}'}


FIXED = {
    "clean": {"kind": "note", "hold": False, "sample": "cleangtr", "chain": '.s("cleangtr")' + ECHO.format(wet=.25)},
    "pad": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("triangle").lpf(1800).attack(.13).release(.31)'},
    "riff": guitar("bassvi_palm", ".withHap(mute(1.67))", legato=True),
    "ring": guitar("bassvi_ring", ".withHap(mute(7))", legato=True),
    "edge": guitar("bassvi_palm", ".clip(1).release(.021)"),
    "chug": guitar("chug", ".clip(1).release(.024)"),
    "chugHold": guitar("chughold", ".clip(1).release(.034)"),
    "ironRiff": guitar("bassvi_palm", ".clip(1).release(.014)"),
    "ironRing": guitar("bassvi_ring", ".clip(1).release(.014)"),
    "leadGuitar": {"kind": "note", "hold": True, "sample": "leadgtr", "chain": '.s("leadgtr").clip(1).release(.03)' + ECHO.format(wet=.22)},
    "bass": {"kind": "note", "hold": True, "sample": "synthbass", "chain": '.s("synthbass").clip(1).release(.025).lpf(1300)'},
    "kit": {"kind": "token", "hold": False, "chain": ""},
    "chip25": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("pulse").pw(.25).clip(.9).attack(.002).decay(.6).sustain(.3).release(.02)' + ECHO.format(wet=.2)},
    "chip48": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("pulse").pw(.48).clip(.9).attack(.002).decay(.3).sustain(.2).release(.02)' + ECHO.format(wet=.2)},
    "chip50": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("square").clip(.9).attack(.002).decay(.2).sustain(.2).release(.02)'},
    "industrial": {"kind": "note", "hold": True, "level": 1.4, "chain": '.s("sawtooth").lpf(2600).lpq(6).shape(.35).attack(.001).decay(.3).sustain(.5).release(.03)' + ECHO.format(wet=.15)},
    "tremolo": guitar("bassvi_palm", ".clip(1).release(.014)"),
    "sub": {"kind": "note", "hold": True, "level": 2.0, "chain": '.s("sine").penv(12).pdecay(.04).attack(.001).decay(.35).sustain(.2).release(.05)'},
    "air": {"kind": "token", "hold": False, "chain": ""},
}


def sound_for(name, v, prism=False):
    if name == "chip":
        return chip(v)
    if name == "lead":
        return {**voice(v), "chain": PRISM + VOICE_SHAPE + ".pdecay(.007)" + ECHO.format(wet=.25)} if prism else voice(v)
    if name == "scream":
        return voice(v, scream=True)
    if name == "guest":
        return soundfont(GUEST_PART[v])
    if name.startswith("part"):
        return soundfont(int(name[4:]), .25)
    return FIXED[name]
