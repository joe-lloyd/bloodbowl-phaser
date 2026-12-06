import { describe, it, expect, vi, beforeEach } from "vitest";
import { GameFlowManager } from "@/game/core/GameFlowManager";
import { GameOperation } from "@/game/core/GameOperation";

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const ignore = () => {};

class MockOperation extends GameOperation {
  public name: string;
  private action: (context: any) => void | Promise<void>;
  constructor(name: string, action: (context: any) => void | Promise<void>) {
    super();
    this.name = name;
    this.action = action;
  }

  async execute(context: any): Promise<void> {
    await this.action(context);
  }
}

describe("GameFlowManager", () => {
  let flowManager: GameFlowManager;
  let context: any;

  beforeEach(() => {
    context = { eventBus: { emit: vi.fn<unknown[], undefined>() } };
    flowManager = new GameFlowManager(context);
  });

  it("should execute operations sequentially", async () => {
    const sequence: string[] = [];

    const op1 = new MockOperation("Op1", async () => {
      sequence.push("Op1 Start");
      await new Promise((resolve) => setTimeout(resolve, 10));
      sequence.push("Op1 End");
    });

    const op2 = new MockOperation("Op2", () => {
      sequence.push("Op2 Start", "Op2 End");
    });

    flowManager.add(op1);
    flowManager.add(op2);

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(sequence).toEqual(["Op1 Start", "Op1 End", "Op2 Start", "Op2 End"]);
  });

  it("should support recursive reactions (adding to front)", async () => {
    const sequence: string[] = [];

    const reactionOp = new MockOperation("Reaction", () => {
      sequence.push("Reaction Executed");
    });

    const triggerOp = new MockOperation("Trigger", () => {
      sequence.push("Trigger Start");

      flowManager.add(reactionOp, true);
      sequence.push("Trigger End");
    });

    const followUpOp = new MockOperation("FollowUp", () => {
      sequence.push("FollowUp Executed");
    });

    flowManager.add(triggerOp);
    flowManager.add(followUpOp);

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(sequence).toEqual([
      "Trigger Start",
      "Trigger End",
      "Reaction Executed",
      "FollowUp Executed",
    ]);
  });

  it("should clear queue on error", async () => {
    const ran: string[] = [];
    const op1 = new MockOperation("ErrorOp", () => {
      throw new Error("Failure");
    });

    const op2 = new MockOperation("Survivor", () => {
      ran.push("Survivor");
    });

    flowManager.add(op1);
    flowManager.add(op2);

    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(ran).toEqual([]);
  });

  it("running a chain to rest runs the chain, and what it queues, before the caller goes on", async () => {
    const ran: string[] = [];
    flowManager.add(
      new MockOperation("Block", async () => {
        await tick();
        await flowManager.runToRest(
          new MockOperation("Bounce", () => {
            ran.push("Bounce");
            flowManager.add(
              new MockOperation("Catch", async () => {
                await tick();
                ran.push("Catch");
              }),
              true
            );
          })
        );
        ran.push("Block dice");
      })
    );
    flowManager.add(
      new MockOperation("Later", () => {
        ran.push("Later");
      })
    );
    await tick();
    await flowManager.whenIdle();

    expect(ran).toEqual(["Bounce", "Catch", "Block dice", "Later"]);
  });

  it("running a chain to rest drops what was queued behind it when the chain clears the flow", async () => {
    const ran: string[] = [];
    flowManager.add(
      new MockOperation("Block", async () => {
        await tick();
        await flowManager.runToRest(
          new MockOperation("Turnover", () => {
            ran.push("Turnover");
            flowManager.clear();
          })
        );
      })
    );
    flowManager.add(
      new MockOperation("Later", () => {
        ran.push("Later");
      })
    );
    await tick();
    await flowManager.whenIdle();

    expect(ran).toEqual(["Turnover"]);
  });

  it("running a chain to rest leaves a flow that was abandoned under it alone", async () => {
    const ran: string[] = [];
    let resume = ignore;
    flowManager.add(
      new MockOperation("Block", async () => {
        await tick();
        await flowManager.runToRest(
          new MockOperation(
            "Paused",
            () => new Promise<void>((resolve) => (resume = resolve))
          )
        );
      })
    );
    flowManager.add(
      new MockOperation("Later", () => {
        ran.push("Later");
      })
    );
    await tick();

    flowManager.abandon();
    flowManager.add(
      new MockOperation("Fresh", () => {
        ran.push("Fresh");
      })
    );
    await flowManager.whenIdle();

    resume();
    await tick();
    await tick();

    expect(ran).toEqual(["Fresh"]);
    await flowManager.whenIdle();
  });

  it("running a chain to rest lets an abandoned operation fail without clearing the fresh flow", async () => {
    const ran: string[] = [];
    let fail = (_error: Error) => {};
    flowManager.add(
      new MockOperation(
        "Paused",
        () => new Promise<void>((_resolve, reject) => (fail = reject))
      )
    );
    await tick();
    flowManager.abandon();

    let finish = ignore;
    flowManager.add(
      new MockOperation(
        "Fresh",
        () =>
          new Promise<void>((resolve) => {
            finish = () => {
              ran.push("Fresh");
              resolve();
            };
          })
      )
    );
    flowManager.add(
      new MockOperation("Queued behind it", () => {
        ran.push("Queued behind it");
      })
    );

    fail(new Error("abandoned"));
    await tick();
    finish();
    await flowManager.whenIdle();

    expect(ran).toEqual(["Fresh", "Queued behind it"]);
  });

  it("runs an operation added while the queue is finishing", async () => {
    const ranLate: boolean[] = [];
    for (let hops = 0; hops < 8; hops++) {
      let late = false;
      flowManager.add(new MockOperation("First", () => Promise.resolve()));
      for (let hop = 0; hop < hops; hop++) await Promise.resolve();
      flowManager.add(
        new MockOperation("Late", () => {
          late = true;
          return Promise.resolve();
        })
      );
      await Promise.race([flowManager.whenIdle(), tick()]);
      ranLate.push(late);
    }

    expect(ranLate).toEqual(Array.from({ length: 8 }, () => true));
  });
});
