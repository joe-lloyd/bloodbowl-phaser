import * as THREE from "three";
import { faceMaterial } from "./diceFaces";
import { createStage, drawStage } from "./diceStage";
import { addPickOutline } from "./pickMark";

const TEAM = { key: "warm-up", race: "", initial: "", primary: 0xffffff, secondary: 0x000000 };

export async function warmStage(): Promise<void> {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;width:2px;height:1px;opacity:0;pointer-events:none";
  document.body.append(host);
  const stage = createStage(host);
  const die = new THREE.Mesh(new THREE.BoxGeometry(), faceMaterial({ kind: "d6", values: [1], team: TEAM }, 1));
  die.castShadow = true;
  addPickOutline(die).visible = true;
  stage.scene.add(die);
  await stage.gl.compileAsync(stage.scene, stage.camera);
  drawStage(stage);
  host.remove();
}
