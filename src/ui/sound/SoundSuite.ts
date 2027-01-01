import { pitchSpeed, watchPitchSpeed } from "../../game/presentation/pitchSpeed";
import { DiceWatch } from "../../game/presentation/diceWatch";
import { songForPitch } from "../../data/songs";
import { activeRules } from "../../game/variants/activeMatch";
import { type IEventBus } from "../../services/EventBus";
import { type AllEvents, GameEventNames } from "../../types/events";
import { GamePhase } from "../../types/GameState";
import { PlayerStatus } from "../../types/Player";
import { CATALOG, type SoundName } from "./catalog";
import { SoundManager } from "./SoundManager";
import { soundSettings } from "./settings";
import { isThrownIn3D } from "../dice/thrownDice";
import { FollowUpAnswer } from "../../game/presentation/followUpAnswer";

type Unsubscribe = () => void;

const PITCH_RESULTS = new Set<SoundName>([
  "koInjury", "casualty", "foul", "sendOff", "turnoverWhistle", "catch", "interception", "fumble",
]);

const PITCH_SOUNDS = {
  contact: "blockImpact", land: "knockdown", longThrow: "pass", bounce: "fumble", whistle: "foul",
} as const;

const PRIORITY_LOCK_MS = 600;

export class SoundSuite {
  private unsubs: Unsubscribe[] = [];
  private lastPlayedAt = new Map<SoundName, number>();
  private priorityLockUntil = 0;
  private priorityLockLevel = -Infinity;
  private followUp: FollowUpAnswer | undefined;

  private readonly pending = new Set<SoundName>();
  private readonly eventBus: IEventBus;
  private readonly manager: SoundManager;
  constructor(eventBus: IEventBus, manager: SoundManager) {
    this.eventBus = eventBus;
    this.manager = manager;
  }

  mount(): void {
    this.followUp = new FollowUpAnswer({
      on: (event, handler) => {
        this.listen(event, handler);
      },
    });
    this.bind(GameEventNames.DiceRoll, ({ diceType, value }) => {
      if (isThrownIn3D(diceType)) return null;
      if (!Array.isArray(value) || value.length < 2) return "diceRoll";
      return value.length === 2 ? "twoDice" : "threeDice";
    });
    const playPending = () => {
      if (this.waitingForPlay()) return;
      if (this.pending.has("casualty") && soundSettings.get().musicalPlays) {
        this.pending.delete("koInjury");
      }
      for (const name of this.pending) this.trigger(name);
      this.pending.clear();
    };
    this.unsubs.push(watchPitchSpeed(playPending));
    this.listen(GameEventNames.UI_DiceInAir, playPending);
    this.bindMovement();
    this.bindScore();
    this.bind(GameEventNames.UI_PitchReady, ({ pitch }) => {
      this.manager.setPitchSong(songForPitch(pitch));
      return null;
    });
    this.listen(GameEventNames.UI_PitchCue, (cue) => {
      if (soundSettings.get().muted) return;
      if (cue === "throw") this.play("pass", "plain");
      else this.play(PITCH_SOUNDS[cue]);
    });
    this.bind(GameEventNames.PlayerPushedIntoCrowd, (push) =>
      this.withThePush(push, "pushback")
    );
    this.bind(GameEventNames.PlayerPushedIntoWall, () => "blockImpact");
    this.bind(GameEventNames.BombExploded, () => "knockdown");
    this.bindBall();
    this.bind(GameEventNames.Turnover, () => "turnoverWhistle");
    this.bind(GameEventNames.Touchdown, () => "touchdown");
    this.bind(GameEventNames.PlayerStatusChanged, (player) => {
      if (player.status === PlayerStatus.REMOVED) return "sendOff";
      if (
        player.status === PlayerStatus.KO ||
        player.status === PlayerStatus.INJURED
      ) {
        return "koInjury";
      }
      return null;
    });
    this.bind(GameEventNames.PlayerCasualtyInflicted, (data) =>
      data.cause === "special" || data.cause === "foul" ? "foul" : "koInjury"
    );
    this.bind(GameEventNames.PlayerCasualtyInflicted, () => "casualty");
  }

  private bindBall() {
    this.bind(GameEventNames.BallKicked, () => "kickoff");
    this.bind(GameEventNames.BallScattered, () => "ballBounce");
    this.bind(GameEventNames.BallHitWall, () => "ballBounce");
    this.bind(GameEventNames.PassIntercepted, () => "interception");
    this.bind(GameEventNames.CatchSucceeded, () => "catch");
    this.bind(GameEventNames.CatchFailed, () => "fumble");
    this.bind(GameEventNames.BallPickup, (data) =>
      data.success ? "catch" : "fumble"
    );
  }

  private bindMovement() {
    this.bind(GameEventNames.PlayerSelected, ({ player }) =>
      player ? "select" : null
    );
    this.bind(GameEventNames.PlayerPlaced, () => "step");
    this.bind(GameEventNames.PlayerStoodUp, () => "step");
    this.bind(GameEventNames.PlayerMoved, (moved) => {
      if (moved.pushed) return null;
      if (!moved.thrown && !moved.jumped) return this.withThePush(moved, "step");
      this.trigger("pass", "plain");
      return null;
    });
    this.bind(GameEventNames.PlacementInvalid, () => "invalid");
    this.bind(GameEventNames.RerollUsed, () => "reroll");
    this.bind(GameEventNames.SkillTriggered, ({ outcome }) =>
      outcome === "failed" ? "invalid" : "skill"
    );
  }

  private bindScore() {
    let previous: GamePhase = GamePhase.SETUP;
    let turn = 0;
    let scores = new Map<string, number>();
    const close = () => {
      const values = [...scores.values()];
      if (values.length < 2) values.push(0);
      return Math.max(...values) - Math.min(...values) <= 1;
    };
    const score = (phase: GamePhase) => {
      previous = phase;
      if (phase === GamePhase.HALFTIME || phase === GamePhase.GAME_OVER) {
        this.manager.setScene("break");
      } else if (phase === GamePhase.PLAY && turn >= activeRules().turnsPerHalf - 1 && close()) {
        this.manager.setScene("pressure");
      } else if (phase === GamePhase.PLAY || phase === GamePhase.KICKOFF) {
        this.manager.setScene("drive");
      } else {
        this.manager.setScene("menu");
      }
    };
    score(GamePhase.SETUP);
    this.bind(GameEventNames.Touchdown, ({ teamId, score: total }) => {
      scores.set(teamId, total);
      return null;
    });
    this.bind(GameEventNames.GameStateRestored, (state) => {
      scores = new Map(Object.entries(state.score));
      turn = state.turn.turnNumber;
      score(state.phase);
      return null;
    });
    this.bind(GameEventNames.TurnStarted, ({ turnNumber }) => {
      turn = turnNumber;
      score(GamePhase.PLAY);
      return "turn";
    });
    this.bind(GameEventNames.PhaseChanged, ({ phase }) => {
      if (phase !== previous) {
        if (phase === GamePhase.HALFTIME) this.trigger("endOfHalf");
        if (phase === GamePhase.GAME_OVER) this.trigger("fullTime");
      }
      score(phase);
      return null;
    });
  }

  dispose(): void {
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs = [];
    this.pending.clear();
    this.followUp = undefined;
    this.manager.setPitchSong(undefined);
  }

  private withThePush(
    push: { awaitsFollowUp?: true },
    name: SoundName
  ): SoundName | null {
    if (!push.awaitsFollowUp || !this.followUp) return name;
    void this.followUp.playsAfter(push).then(() => {
      this.trigger(name);
    });
    return null;
  }

  private bind<K extends keyof AllEvents>(
    event: K,
    resolve: (data: AllEvents[K]) => SoundName | null
  ): void {
    this.listen(event, (data) => {
      const name = resolve(data);
      if (name) this.trigger(name);
    });
  }

  private listen<K extends keyof AllEvents>(
    event: K,
    handler: (data: AllEvents[K]) => void
  ): void {
    this.eventBus.on(event, handler);
    this.unsubs.push(() => {
      this.eventBus.off(event, handler);
    });
  }

  private waitingForPlay(): boolean {
    return pitchSpeed() !== 1 || DiceWatch.shared(this.eventBus).inAir();
  }

  private trigger(name: SoundName, mode: "plain" | "musical" = "musical"): void {
    const settings = soundSettings.get();
    if (settings.muted) return;

    if (PITCH_RESULTS.has(name) && this.waitingForPlay()) {
      this.pending.add(name);
      return;
    }
    const entry = CATALOG[name];
    const now = Date.now();

    const last = this.lastPlayedAt.get(name) ?? 0;
    if (now - last < entry.minRetriggerMs) return;

    if (
      now < this.priorityLockUntil &&
      entry.priority < this.priorityLockLevel
    ) {
      return;
    }

    this.lastPlayedAt.set(name, now);
    this.priorityLockUntil =
      now + (entry.priority >= 45 ? PRIORITY_LOCK_MS : 80);
    this.priorityLockLevel = entry.priority;

    this.play(name, mode);
  }

  play(name: SoundName, mode: "plain" | "musical" = "musical") {
    const entry = CATALOG[name];
    if (mode === "musical" && this.manager.playCue(entry)) return;
    if (name === "touchdown") this.manager.accent(3.4);
    else if (entry.priority >= 45 || name === "kickoff")
      this.manager.accent(0.35);

    const variant =
      entry.samples[Math.floor(Math.random() * entry.samples.length)] ??
      entry.samples[0];
    this.manager.playSample(variant, { fallback: entry });
  }
}
