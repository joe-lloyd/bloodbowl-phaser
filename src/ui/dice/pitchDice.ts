import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { faceMaterial } from "./diceFaces";
import { labelling } from "./dicePhysics";
import { clack } from "./diceSound";
import type { DiceRoll, DiceThrow } from "./diceScene";

export interface PitchDie { roll: DiceRoll; value: number; at: { x: number; y: number } }

const FALL = 420, B1 = 260, B2 = 160, LAND = FALL + B1 + B2;
function height(t: number): number {
  if (t < 0) return 1;
  if (t < FALL) return 1 - (t / FALL) ** 2;
  const hop = (from: number, span: number, top: number) => { const u = (t - from) / span; return top * 4 * u * (1 - u); };
  if (t < FALL + B1) return hop(FALL, B1, 0.22);
  if (t < LAND) return hop(FALL + B1, B2, 0.06);
  return 0;
}

export function throwOnPitch(dice: PitchDie[], sound: boolean): DiceThrow {
  const game = document.querySelector<HTMLCanvasElement>("#game-container canvas")!;
  const host = globalThis.__rustMatch!.host;
  const gl = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  gl.setPixelRatio(Math.min(devicePixelRatio, 2));
  const box = game.getBoundingClientRect();
  gl.setSize(box.width, box.height);
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  Object.assign(gl.domElement.style, { position: "fixed", left: `${box.left}px`, top: `${box.top}px`, pointerEvents: "none", zIndex: "90" });
  gl.domElement.dataset["testid"] = "pitch-dice";
  document.body.append(gl.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, box.width, 0, -box.height, -500, 500);
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x1a1020, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.6); sun.position.set(-3, 6, 8); scene.add(sun);
  const geometry = new RoundedBoxGeometry(1, 1, 1, 4, 0.12);
  const made = dice.map((die, index) => {
    const mesh = new THREE.Mesh(geometry, labelling(4, die.value).map((v) => { const m = faceMaterial(die.roll, v); for (const one of [m].flat()) one.transparent = true; return m; }));
    const gold = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xffd34d, side: THREE.BackSide, toneMapped: false, transparent: true }));
    gold.scale.setScalar(1.18); gold.visible = false; mesh.add(gold);
    const shade = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
    scene.add(shade, mesh);
    const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    return { ...die, mesh, gold, shade, spin, late: (index % 7) * 45 + Math.random() * 40, heard: 0 };
  });
  const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, -0.26, 0));
  const began = performance.now();
  let on = true, done: (v: number[]) => void = () => undefined;
  const landed = new Promise<number[]>((resolve) => { done = resolve; });
  const last = Math.max(...made.map((d) => d.late)) + LAND;
  const spot = (x: number, y: number) => { const [px = 0, py = 0] = host.squareToCanvas(x, y); return { x: (px * box.width) / game.width, y: (py * box.height) / game.height }; };
  const fade = (m: THREE.Mesh, opacity: number) => { for (const one of [m.material].flat()) one.opacity = opacity; };
  const frame = () => {
    if (!on) return;
    const now = performance.now() - began;
    for (const d of made) {
      const a = spot(d.at.x, d.at.y), b = spot(d.at.x + 1, d.at.y), c = spot(d.at.x, d.at.y + 1);
      const tile = Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - a.x, c.y - a.y));
      const size = Math.max(15, tile * 0.46), t = now - d.late, up = height(t);
      const hit = d.value === 6, after = Math.max(0, now - last - 250);
      const pop = hit ? 1 + 0.45 * Math.min(1, after / 180) : 1;
      const shown = t < 0 ? 0 : hit ? 1 : 1 - Math.min(1, Math.max(0, after - 200) / 260) ;
      const y = a.y - tile * 0.95;
      d.mesh.position.set(a.x, -(y - up * 170), 100 - a.y * -0.1);
      d.mesh.scale.setScalar(Math.max(0.001, size * pop));
      const turn = 15 * (1 - Math.min(1, Math.max(0, t) / LAND)) ** 2;
      d.mesh.quaternion.setFromAxisAngle(d.spin, turn).multiply(rest);
      fade(d.mesh, shown); d.mesh.visible = shown > 0; d.gold.visible = hit && after > 0;
      d.shade.position.set(a.x, -(y + size * 0.6), 1); d.shade.scale.set(size * (1 - up * 0.5), size * 0.35 * (1 - up * 0.5), 1); fade(d.shade, 0.35 * shown * (1 - up * 0.6));
      const knocks = t > FALL + B1 ? 2 : t > FALL ? 1 : 0;
      if (knocks > d.heard) { d.heard = knocks; if (sound) clack({ frame: 0, die: 0, strength: knocks === 1 ? 0.6 : 0.25 }, made.length); }
    }
    gl.render(scene, camera);
    if (now > last) done(made.map((d) => d.value));
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  const stop = () => { if (!on) return; on = false; done(made.map((d) => d.value)); gl.dispose(); gl.forceContextLoss(); gl.domElement.remove(); };
  return { landed, stop, onPick: () => undefined, mark: () => undefined, hurry: () => undefined, still: () => null };
}
