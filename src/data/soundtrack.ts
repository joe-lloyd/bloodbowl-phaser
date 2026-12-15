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
    waveform: "uustsqststtmststvqturrzrsqmqqktspqqhsplrqlpqmqrmrrprsnrqopqnsqosspponprrvtrurrvssuvlstqstrsvpszpmlenkjpnnmojomgnijrplmolturuvrsuqttnssquustwspuq",
  },
  "petal-slipstream": {
    bars: 64,
    waveform: "hehdhcjkcmompllolpuotoupqqpxptqsstr4yptospuwjzxwuwtvwrmpmpllolqmgjelfgn8ocpaifkjgnhmfqomnhnmpnttum3ksislkpmoypuqtsus3xpsptqtujwquuuqtuqpkriodgg9",
  },
  "slag-and-thunder": {
    bars: 48,
    waveform: "qc9oc8pdapbblmmlmmmlnnlkkllkmlmlnmnjxuovtowtoyunyonzppzppyomhgafe9hgbjh7llmkklmlmllkki9snivutxqdjohhnijohlqgn92n92ninsb3wooyppzppxnmypvxqsxqvyrt",
  },
  "hollow-moon": {
    bars: 48,
    waveform: "fcahc8idaic7ooqppoqrqpqourqtrrwppwrswqpvtnzrovrrhdbee9febge9nnhnsnqspuojpnlpmmstpvpnkrjjsikqjkuigfgkijprowshxpowrmypmwsqwtsutrvvuwwsecaicbjd8hd6",
  },
  "tuskhold-march": {
    bars: 48,
    waveform: "rgjogjtgjqhiomppporosoqqpmnplmrlmrmlxqpyqrxsoxqnplmmknokmlkkpklrkksjksomssprsosstusphdedeekfihdeoo9trauqlvrawuowtqwroyrqzqqyqrxslwpntqpwrrsmpupp",
  },
  "last-orders": {
    bars: 48,
    waveform: "ghijjighilliqoqpnqpoqqnqwmpvjnwkpwlpqopnlqqpqrmqynrzppwoqwoqghlfdhhjkhikifhighhghlpftkprjouloslqonioqoststnhxnrzprwnpvnqvtqvrrwuswvphgghihihiljh",
  },
  "low-tide-larceny": {
    bars: 56,
    waveform: "c9ddeffjednnvmsssvqstnjxkpqnulkurusqvqwpevwwuxzvttuutrvvtsqwrpprpqtpwssrfggggegheiikhnqqttxgjmclploepoltrvsqvqwpevwwvwywtstutvxxzuwwuzicpfffaj77",
  },
  "copper-serpent": {
    bars: 64,
    waveform: "fddegeg7fnpoppoqlpvrtqusuwqvuvswsvsruoxqspswoyvvvuuuxsopopqoplpljimmjnjheafchdge9oopmmpnoonjpnssszfnqjqnorimxoupttrvrtoxrspryousuuvttttmbgdh932d",
  },
  "negative-voltage-original": {
    bars: 80,
    waveform: "pigmmnntptrpqxwturvttystrswultuvwuvuwvutvwstqrwrrqvrrqsxgh77ck8gngneomrduqrqttwurwtwyhquvtwuwutvtuuwqusprtnouurvrzftuwwvvvtuvuwuwvvwwwvspsoll6h5",
  },
  "negative-voltage-drone": {
    bars: 80,
    waveform: "slkonoquqsqprwuttqwttxrssswvmvuvwtwtvuttvwmtpqtqrqvtstsylopmqsqsrntottwlwrsrtsvtqutvznuuutvtvututwuvrtsrrqsoturssyjtuvwvwutuutwuvvvvwxxurtpmoenf",
  },
  "negative-voltage": {
    bars: 80,
    waveform: "sjinlmptorppouwrsouutyqvrwwtmwuvzwvutuvyvtmqpoqorrtrsrswpmnkoqnqplrmrqtkumsprtvurvuxxkuvxuzwwxvwuzvsuqsqpoqpsspqqxhwsuwwwvxxyvyvuyxvxxxrqvnknfle",
  },
};

export function trackFor(song: Song) {
  const { bars, waveform } = tracks[song.folder];
  return { waveform, duration: (bars * 240) / song.bpm };
}

export function clock(seconds: number) {
  return String(Math.floor(seconds / 60)) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}
