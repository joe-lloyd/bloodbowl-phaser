import type { Song } from "./songs";

const tracks = {
  "red-card-requiem": {
    bars: 64,
    waveform: "hghjlnpqqtrssqqrqstrstqrqrrqrupqorsrwutuurrrsvqttrrrpqvtvuttvtuecebccdefqpssrqqqrumrsoote5wmzuxvvttymztxuvrwurtutrsqrpruooprsstrsuuqrsrwttuvruus",
  },
  "mirage-engine": {
    bars: 64,
    waveform: "ljkkqtuvwigggifjefrrqrsqtrrvtvsvuuwwwuvuututuponqrnnpoxwuxxvuxvyxvyxvwyxjeeihfheeoopuvuturrlqswtsvropquvvuusvvvvutvxwvvvuutuuuzwvzyvvxxywvyzvwyx",
  },
  "pinball-wizardry": {
    bars: 64,
    waveform: "vttsvusturtprtsrttzssuutuuvkllklnklmoopnonopprqsrrqrrrpppnppoophffhdefggjdegddfffpprrqpqrrmjmllmjmovuuvvuuttxtuuwsutvwsuvvusvvrrrrrsqsszuuuutuvw",
  },
  "cathedral-end": {
    bars: 64,
    waveform: "kijknqrrseaeadbcdgssrrursrsqpuvrstsrvtssvrsrtsrqrvrtrsutvtwwvvtzvtvvtsuqthnjnnnolxusrrsvsoxqvqswvvsvrvsvtwqhttstwsssssptvqrtsqyuuwvttuwyuvywttvv",
  },
  "iron-drive": {
    bars: 48,
    waveform: "uustsqststtmststvqturrzrsqmqqktspqqhsplrqlpqmqrmrrprsnrqopqnsqosspponprrvtrurrvssuvlstqstrsvpszpmlenkjpnnmojomgnijrplmolturuvrsuqttnssquustwspuq",
  },
};

export function trackFor(song: Song) {
  const { bars, waveform } = tracks[song.folder];
  return { waveform, duration: (bars * 240) / song.bpm };
}
