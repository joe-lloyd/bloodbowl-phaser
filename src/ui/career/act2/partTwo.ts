import { exchange, me, type Scene } from "../story";
import { alf, ida, venn } from "./portraits";

const [pitch, changingRoom] = [3, 5];

export const bakery: Scene = {
  title: "Ida’s shirts", task: "", answers: [],
  words: [
    ...exchange(changingRoom, [ida, alf, me],
      [ida, "Ida Venn. I bake. You had a slice of mine once. I heard it was thin.", { [alf]: "off", [ida]: "nod" }],
      [me, "You’re Kit’s mum.", { [alf]: "off" }],
      [ida, "I am. I’d like my name on your shirts. ‘Ida’s’, on the front. I’ve brought five crowns and a needle.", { [alf]: "off", [ida]: "lean" }],
      [alf, "I’ve got a needle.", { [alf]: "startle" }],
      [ida, "Not a clean one, you haven’t.", { [ida]: "nod" }],
      [me, "Your husband owns this ground. He’ll be up in his box today."],
      [ida, "Yes. That’s why it’s going on the front.", { [ida]: "hop" }],
    ),
    ...exchange(pitch, [ida, venn, me],
      [venn, "What does that say on their shirts? Will somebody read me what that says?", { [me]: "off", [venn]: "startle" }],
      [ida, "It says Ida’s, dear.", { [me]: "off", [ida]: "nod" }],
      [venn, "I paid for this box!", { [me]: "off", [venn]: "lean" }],
      [ida, "Then you’ll have a lovely view of it.", { [ida]: "nod" }],
      [me, "Three more came in at the gate to look. They’re staying for the match.", { [venn]: "off", [me]: "hop" }],
    ),
  ],
};
