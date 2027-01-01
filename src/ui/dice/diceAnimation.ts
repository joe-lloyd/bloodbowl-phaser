import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { DiceRoll, DiceThrow } from "./diceScene";
import { bipyramid, bipyramidGeometry, bipyramidLabelling } from "./bipyramid";
import { faceMaterial } from "./diceFaces";
import { labelling, type Throw as Simulation, upFace } from "./dicePhysics";
import { clack } from "./diceSound";
import {
  createStage,
  drawStage,
  faceForward,
  liftEase,
  releaseStage,
  resultSpot,
} from "./diceStage";
import { indexed } from "./diceValues";
import { addPickOutline, easePick, pickOf } from "./pickMark";
import type { Stage } from "./diceStage";
import { resultRows } from "./resultRows";

type Control = Pick<DiceThrow, "mark" | "strike" | "stop" | "hurry" | "still">;
type Pose = Pick<THREE.Object3D, "position" | "quaternion">;

function snapshot(mesh: THREE.Mesh): Pose {
  return {
    position: mesh.position.clone(),
    quaternion: mesh.quaternion.clone(),
  };
}

const SPREAD = 1.35;
const ROW_GAP = 1.25;
const TWO_ROWS = 1.55;
const LONGEST_TUMBLE = 100;

interface ThrownDie {
  roll: DiceRoll;
  value: number;
}

function thrownDice(rolls: readonly DiceRoll[]): ThrownDie[] {
  return rolls.flatMap((roll) => roll.values.map((value) => ({ roll, value })));
}

function solidGeometry(kind: DiceRoll["kind"]): THREE.BufferGeometry {
  const solid = bipyramid(kind);
  return solid ? bipyramidGeometry(solid) : new RoundedBoxGeometry(1, 1, 1, 4, 0.12);
}

function createDice(input: {
  thrown: ThrownDie[];
  sim: Simulation;
  stage: Stage;
  geometry: (kind: DiceRoll["kind"]) => THREE.BufferGeometry;
}) {
  const { thrown, sim, stage, geometry } = input;
  return thrown.map(({ roll, value }, i) => {
    const solid = bipyramid(roll.kind);
    const up = indexed(sim.ups, i);
    const labels = solid
      ? bipyramidLabelling(solid, up, value)
      : labelling(up, value);
    const mesh = new THREE.Mesh(
      geometry(roll.kind),
      labels.map((v) => faceMaterial(roll, v))
    );
    mesh.castShadow = true;
    mesh.userData["labels"] = labels;
    stage.scene.add(mesh);
    const position = new THREE.Vector3();
    return {
      mesh,
      outline: addPickOutline(mesh),
      kind: roll.kind,
      team: roll.team.key,
      labels,
      lifted: { position, quaternion: new THREE.Quaternion() },
      settled: snapshot(mesh),
    };
  });
}

class DiceAnimation implements Control {
  private readonly input;
  private readonly sim;
  private readonly stage;
  private readonly geometries = new Map<DiceRoll["kind"], THREE.BufferGeometry>();
  private readonly thrown;
  private readonly dice;
  private readonly raycaster = new THREE.Raycaster();
  private running = true;
  private marked: readonly number[] | null = null;
  private liftedAt: number | null = null;
  private rate = 1;
  private tumbleMs = 0;
  private lastFrame = 0;
  private played = 0;

  constructor(input: {
    host: HTMLElement;
    rolls: readonly DiceRoll[];
    simulation: Simulation;
    sound: boolean;
    pick: (index: number) => void;
    resolve: (values: number[]) => void;
  }) {
    this.input = input;
    this.thrown = thrownDice(input.rolls);
    this.sim = input.simulation;
    this.rate = Math.max(1, this.sim.frames.length / LONGEST_TUMBLE);
    this.stage = createStage(input.host);
    this.dice = createDice({
      thrown: this.thrown,
      sim: this.sim,
      stage: this.stage,
      geometry: (kind) => this.geometryFor(kind),
    });
    this.stage.gl.domElement.addEventListener(
      "pointerdown",
      this.onPointerDown
    );
    this.stage.gl.domElement.addEventListener(
      "pointermove",
      this.onPointerMove
    );
  }

  private geometryFor(kind: DiceRoll["kind"]): THREE.BufferGeometry {
    const made = this.geometries.get(kind) ?? solidGeometry(kind);
    this.geometries.set(kind, made);
    return made;
  }

  private forward(die: (typeof this.dice)[number]): THREE.Quaternion {
    return faceForward({
      mesh: die.mesh,
      kind: die.kind,
      camera: this.stage.camera,
      at: die.lifted.position,
    });
  }

  private render(): void {
    drawStage(this.stage);
  }

  private applyFrame(frame: Simulation["frames"][number]): void {
    for (const [index, { mesh }] of this.dice.entries()) {
      const [x, y, z, qx, qy, qz, qw] = indexed(frame, index);
      mesh.position.set(x, y, z);
      mesh.quaternion.set(qx, qy, qz, qw);
    }
  }

  private placeResults(): void {
    const rows = resultRows(this.dice.map(({ team }) => team));
    const columns = Math.max(...rows.map(({ length }) => length));
    const height = rows.length === 1 ? 1 : TWO_ROWS;
    const spot = resultSpot(this.stage, { width: columns * SPREAD, height });
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.stage.camera.quaternion);
    for (const [row, dice] of rows.entries())
      for (const [column, index] of dice.entries())
        indexed(this.dice, index)
          .lifted.position.copy(spot)
          .add(new THREE.Vector3((column - (dice.length - 1) / 2) * SPREAD, 0, 0))
          .addScaledVector(up, ((rows.length - 1) / 2 - row) * ROW_GAP);
  }

  private showResult(): void {
    this.placeResults();
    this.applyFrame(indexed(this.sim.frames, this.sim.frames.length - 1));
    for (const die of this.dice) {
      die.mesh.castShadow = false;
      die.mesh.quaternion.copy(this.forward(die));
      die.mesh.position.copy(die.lifted.position);
    }
    this.render();
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.liftedAt === null) this.showResult();
    const element = this.stage.gl.domElement;
    element.removeEventListener("pointerdown", this.onPointerDown);
    element.removeEventListener("pointermove", this.onPointerMove);
    element.style.cursor = "";
    releaseStage(this.stage);
    this.input.resolve(this.thrown.map(({ value }) => value));
  }

  still(): string {
    this.render();
    return this.stage.gl.domElement.toDataURL();
  }

  mark(index: number | null): void {
    this.marked = index === null ? null : [index];
  }

  strike(indexes: readonly number[]): void {
    this.marked = indexes;
  }

  hurry(): void {
    const left = (this.sim.frames.length / 60) * 1000 - this.tumbleMs;
    this.rate = Math.max(this.rate, 2.2, left / 700);
  }

  private dieAt(event: PointerEvent): number {
    if (this.liftedAt === null) return -1;
    const box = this.stage.gl.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1
    );
    this.raycaster.setFromCamera(pointer, this.stage.camera);
    const hit = this.raycaster.intersectObjects(
      this.dice.map((die) => die.mesh)
    )[0];
    return hit ? this.dice.findIndex((die) => die.mesh === hit.object) : -1;
  }

  private onPointerDown = (event: PointerEvent): void => {
    const index = this.dieAt(event);
    if (index >= 0) this.input.pick(index);
  };

  private onPointerMove = (event: PointerEvent): void => {
    this.stage.gl.domElement.style.cursor =
      this.dieAt(event) >= 0 ? "pointer" : "";
  };

  private playImpacts(frame: number): void {
    for (
      let impact = this.sim.impacts[this.played];
      impact && impact.frame <= frame;
      impact = this.sim.impacts[this.played]
    ) {
      if (this.input.sound) clack(impact, this.dice.length);
      this.played++;
    }
  }

  private settle(): void {
    this.placeResults();
    for (const die of this.dice) {
      die.mesh.castShadow = false;
      die.settled = snapshot(die.mesh);
      die.lifted.quaternion = this.forward(die);
    }
    this.liftedAt = performance.now();
    this.input.resolve(
      this.dice.map(({ mesh, labels, kind }) =>
        indexed(labels, upFace(mesh.quaternion, kind).face)
      )
    );
  }

  private tumble(): void {
    const frame = Math.min(
      this.sim.frames.length - 1,
      Math.floor((this.tumbleMs / 1000) * 60)
    );
    this.playImpacts(frame);
    this.applyFrame(indexed(this.sim.frames, frame));
    if (frame === this.sim.frames.length - 1) this.settle();
  }

  private lift(liftedAt: number): void {
    this.placeResults();
    const ease = liftEase(performance.now() - liftedAt);
    for (const [index, die] of this.dice.entries()) {
      const { mesh, settled, lifted } = die;
      mesh.position.lerpVectors(settled.position, lifted.position, ease);
      mesh.quaternion.slerpQuaternions(
        settled.quaternion,
        lifted.quaternion,
        ease
      );
      easePick(die, pickOf(this.marked, index));
    }
  }

  start(): void {
    this.lastFrame = performance.now();
    this.tick();
  }

  private tick = (): void => {
    if (!this.running) return;
    const now = performance.now();
    this.tumbleMs += (now - this.lastFrame) * this.rate;
    this.lastFrame = now;
    if (this.liftedAt === null) this.tumble();
    else this.lift(this.liftedAt);
    this.render();
    requestAnimationFrame(this.tick);
  };
}

export function throwDice(input: {
  host: HTMLElement;
  rolls: readonly DiceRoll[];
  simulation: Simulation;
  sound: boolean;
  pick: (index: number) => void;
  ready: (control: Control) => void;
}): Promise<number[]> {
  return new Promise((resolve) => {
    const animation = new DiceAnimation({ ...input, resolve });
    input.ready(animation);
    animation.start();
  });
}
