import type { Song } from "./songs";

const tracks = {
  "red-card-requiem": {
    bars: 64,
    waveform: "ffdefgfijjiihihhhiihiiihhhgfgjhghhihiikjkjiiklhjjihihikjllllkmm868777788jhiiihhhhjejihhhc5xoxstxuprzlurpvrtukiijljiijffjhggihhkjjikiilkjjjiliilj",
  },
  "mirage-engine": {
    bars: 64,
    waveform: "higjjiloqfbbcbbcbbhiikiilkmmjlllmmoqmmkklkmmkjhgiiiihjpmmnpoolmrnmopoonoobbcbbcbcpsutyrqwrssvyuvssototzzuttsklmkllmpqlklknkklnnlmpoomorolloonnnm",
  },
  "pinball-wizardry": {
    bars: 64,
    waveform: "mommmilopmmomnmjmoonmmmqoowjihgfghgkkkkkihjjnnnpomkonqllkkkilkndccdabcccdbbdabbccolmmkkkkmkghihihhjpsrlporrsqnmmpoooxqponqootzwqpoonoruqpnmqqpux",
  },
  "cathedral-end": {
    bars: 64,
    waveform: "iihilmlkma7889789cljkkplplnnjlnkklmjomnnnjkknjlkkonnlmnmoorrqqqonnoonlmkheeffggfhrrtqwsztoxqtrvqwotyossqptweomnpummmmmknnlkmkkqoopqnnoppopppmlqq",
  },
  "iron-drive": {
    bars: 48,
    waveform: "zxvxvuzxvxxryxvvxsyxurxtvtnsumsvqstjvulutmssnsrltupuuouuputpvtpvuqqrnsrrywsxvuxvvwypxvsuwtxyrsxqqqjqpqvuoosnuqjonntspprowwswvstvsvupwvsxzvxyssut",
  },
};

export function trackFor(song: Song) {
  const { bars, waveform } = tracks[song.folder];
  return { waveform, duration: (bars * 240) / song.bpm };
}
