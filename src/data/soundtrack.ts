import type { Song } from "./songs";

const doubleKick = "Double kick";
const cleanGuitar = "Clean guitar";
const finalRush = "Final rush";
const leadGuitar = "Lead guitar";
const blastBeats = "Blast beats";
const breakdown = "Breakdown";
const mainRiff = "Main riff";

const tracks = {
  "red-card-requiem": {
    note: "The violin shares the lead with the glassy synth that cuts through just before the blast beats.",
    lead: "Violin",
    sections: ["Intro", mainRiff, "Verse", doubleKick, "Hook", "Glass siren", blastBeats, cleanGuitar, mainRiff, "Build", breakdown, breakdown, "Hook", doubleKick, finalRush, "Finale"],
    waveform: "hghjlnpqqtrssqqrqstrstqrqrrqrupqorsrwutuurrrsvqttrrrpqvtvuttvtuecebccdefqpssrqqqrumrsoote5wmzuxvvttymztxuvrwurtutrsqrpruooprsstrsuuqrsrwttuvruus",
  },
  "mirage-engine": {
    note: "The sitar answers the guitar for twelve bars, then the main riff comes straight back in.",
    lead: "Sitar",
    sections: ["Intro", cleanGuitar, "Verse", mainRiff, "Synth", "Hook I", "Hook II", "Hook", "Sitar", "Build", "Build", "Build", mainRiff, "Synth", finalRush, "Finale"],
    waveform: "ljkkqtuvwigggifjefrrqrsqtrrvtvsvuuwwwuvuututuponqrnnpoxwuxxvuxvyxvyxvwyxjeeihfheeoopuvuturrlqswtsvropquvvuusvvvvutvxwvvvuutuuuzwvzyvvxxywvyzvwyx",
  },
  "pinball-wizardry": {
    note: "The marimba takes the first solo. Listen for its return after the clean guitar, just before the slap bass.",
    lead: "Marimba",
    sections: [mainRiff, "Intro", "Hook", "Marimba", "Duet", "Duet", "Backbeat", "Interlude", cleanGuitar, "Marimba", "Slap bass", "Synth", "Hook", finalRush, "Final run", "Finale"],
    waveform: "vttsvusturtprtsrttzssuutuuvkllklnklmoopnonopprqsrrqrrrpppnppoophffhdefggjdegddfffpprrqpqrrmjmllmjmovuuvvuuttxtuuwsutvwsuvvusvvrrrrrsqsszuuuutuvw",
  },
  "cathedral-end": {
    note: "The lead guitar picks out the accents of the breakdown a full four bars before it hits.",
    lead: leadGuitar,
    sections: ["Intro", cleanGuitar, mainRiff, doubleKick, "Synth", "Verse", blastBeats, "Hook", "Bridge", "Build", breakdown, breakdown, leadGuitar, doubleKick, "Hook", "Finale"],
    waveform: "kijknqrrseaeadbcdgssrrursrsqpuvrstsrvtssvrsrtsrqrvrtrsutvtwwvvtzvtvvtsuqthnjnnnolxusrrsvsoxqvqswvvsvrvsvtwqhttstwsssssptvqrtsqyuuwvttuwyuvywttvv",
  },
  "iron-drive": {
    note: "The opening guitar figure runs through all three mixes. Switch from Menu to Final turns to hear the layers build.",
    lead: "Fender lead",
    sections: ["Menu", "Menu", "Kickoff", "Synth", mainRiff, "Synth", leadGuitar, "Drive", "Bridge", "Drive", "Final turns", "Finale"],
    waveform: "uustsqststtmststvqturrzrsqmqqktspqqhsplrqlpqmqrmrrprsnrqopqnsqosspponprrvtrurrvssuvlstqstrsvpszpmlenkjpnnmojomgnijrplmolturuvrsuqttnssquustwspuq",
  },
};

export function trackFor(song: Song) {
  const track = tracks[song.folder];
  const sectionTime = (16 * 60) / song.bpm;
  return { ...track, sectionTime, duration: sectionTime * track.sections.length };
}
