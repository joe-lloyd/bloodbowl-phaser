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
    bars: 48,
    waveform: "qjcskbqkcqj9nqnoqprtpnopupoyqpwrrtoowqqwpqzsrwqqnqnoqprsonopgcdcaegabd9drrltststowyrppgophtskqqjuqoxqpxsqupnxqqxqrzsqxppywsyxtxvszxridecaefabc9d",
  },
  "slag-and-thunder": {
    bars: 48,
    waveform: "pc8oc7pc9pballmlmmllnnmkllmkmlllomlkxunvtowtozuoyonyppzpqyonhfafe9jgajg7klnlmmmlonlkki9soivutxrbjoihojioimqhjoihoijpimqhwooyopzppxnmxqvwqsypuyrt",
  },
  "hollow-moon": {
    bars: 48,
    waveform: "edbheajfbie8ooqppoqrqpqourrurrvpourqwqovsoyqpwrqicadeafdafeanohnunqspsnjvrrurrvppurskrjjshkqiltipopqrmqsrppowpowspzqmwrqxtsvtrvvrwvrfdaidbjf9hd7",
  },
  "tuskhold-march": {
    bars: 48,
    waveform: "rgjpgktgkqginmropppouoqrqnnqmmsnlrllxqqzqqxsoxqoomsoqqposnrrqnnrnmrmlsmltsrssoustusqgcfddejehhdepo8travqlwraxupxtrxroysqzqqzqrxsnxqouppwrrtnqupp",
  },
  "last-orders": {
    bars: 48,
    waveform: "ghiikifhikliqprpnqqnqrmrxmpwjowkpxlpqoqpnrrprsmrzorzppxoqworghkfdhhikgilvmpwkmxjowlpvkpskovlotmqqninrotttvoixorypqwoqworxurvsrxvsxwqggghjihhikki",
  },
  "low-tide-larceny": {
    bars: 48,
    waveform: "ggiiihiikjijlnmpoooqnqopuppwpsvssvooxtsxopxqpwpruoqwpryrrvpnhhhohkjhkkgilioqusvwwzzhlnvonsopyposlonponoqnqopxstwppxqqypqwrqyuqvtqwrpgfhihijjjjii",
  },
  "copper-serpent": {
    bars: 64,
    waveform: "fddegeg7fnpoppoqlpvrtqusuwqvuvswsvsruoxqspswoyvvvuuuxsopopqoplpljimmjnjheafchdge9oopmmpnoonjpnssszfnqjqnorimxoupttrvrtoxrspryousuuvttttmbgdh932d",
  },
};

export function trackFor(song: Song) {
  const { bars, waveform } = tracks[song.folder];
  return { waveform, duration: (bars * 240) / song.bpm };
}
