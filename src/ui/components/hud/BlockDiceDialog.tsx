import { useAfterDice } from "../../hooks/useAfterDice";
import { DecisionTeam } from "./DecisionTeam";
import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import type { EventBus } from "../../../services/EventBus";
import {
  blockPreview,
} from "../../../game/rules/rollPreview";
import { type BlockAnalysis } from "../../../types/Actions";
import type { Player } from "../../../types/Player";
import {
  type BlockResult,
  type BlockRollData,
} from "../../../services/BlockResolutionService";
import { GameEventNames } from "@/types/events";
import { getActiveOnlineMatch } from "../../../network/OnlineMatch";
import { ServiceContainer } from "../../../services/ServiceContainer";
import { DialogShell, HudButton } from "../componentWarehouse/HudKit";
import { useHotkey } from "../../hotkeys";
import { BlockSide } from "./BlockSide";
import { useForcedBlockPick } from "./forcedBlockPick";

interface BlockDiceDialogProps {
  eventBus: EventBus;
}

export const BlockDiceDialog: React.FC<BlockDiceDialogProps> = ({
  eventBus,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = isOpen;
  }, [isOpen]);

  const [data, setData] = useState<{
    attackerId: string;
    defenderId: string;
    analysis: BlockAnalysis;
  } | null>(null);
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const [chosen, setChosen] = useState<string | null>(null);

  const [isRolling, setIsRolling] = useState(false);
  const [rollData, setRollData] = useState<BlockRollData | null>(null);

  const pickRef = useRef<((index: number) => void) | null>(null);
  useEffect(() => {
    const onPick = ({ index }: { index: number }) => pickRef.current?.(index);
    eventBus.on(GameEventNames.UI_BlockDieClicked, onPick);
    return () => {
      eventBus.off(GameEventNames.UI_BlockDieClicked, onPick);
    };
  }, [eventBus]);

  const [proMode, setProMode] = useState(false);

  useEffect(() => {
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    const onOpen = (payload: {
      attackerId: string;
      defenderId: string;
      analysis: BlockAnalysis;
    }) => {
      clearTimeout(holdTimer);
      setChosen(null);
      setData(payload);
      setRollData(null);
      setIsRolling(false);
      setProMode(false);
      setIsOpen(true);
    };

    const onDiceRolled = (payload: BlockRollData) => {
      clearTimeout(holdTimer);
      setIsRolling(false);
      setProMode(false);
      setChosen(null);

      const online = getActiveOnlineMatch();
      const current = dataRef.current;
      const sameBlock =
        current?.attackerId === payload.attackerId &&
        current?.defenderId === payload.defenderId;
      if (online && !openRef.current && (!online.mayAct() || !sameBlock)) {
        ServiceContainer.getInstance().gameService.previewBlock(
          payload.attackerId,
          payload.defenderId
        );
      }

      setRollData(payload);
      setIsOpen(true);
    };

    const onRollCancelled = () => {
      clearTimeout(holdTimer);
      setChosen(null);
      setIsOpen(false);
      setIsRolling(false);
      setRollData(null);
    };

    eventBus.on(GameEventNames.TurnEnded, onRollCancelled);
    eventBus.on(GameEventNames.UI_BlockDialog, onOpen);
    const onRollStarted = () => {
      setIsRolling(true);
    };
    eventBus.on(GameEventNames.UI_RollBlockDice, onRollStarted);
    eventBus.on(GameEventNames.BlockDiceRolled, onDiceRolled);
    eventBus.on(GameEventNames.BlockDiceKept, onDiceRolled);
    eventBus.on(GameEventNames.UI_BlockRollCancelled, onRollCancelled);

    const onRejected = ({ commandType }: { commandType: string }) => {
      if (commandType === "block" || commandType === "multiple-block")
        onRollCancelled();
    };
    eventBus.on(GameEventNames.NetworkCommandRejected, onRejected);

    const onResolved = ({
      type,
      result,
    }: {
      type: string;
      result?: string;
    }) => {
      if (type !== "block-dice") return;

      if (result) {
        setIsOpen(true);
        setChosen(result);
        clearTimeout(holdTimer);
        holdTimer = setTimeout(onRollCancelled, 1500);
        return;
      }
      onRollCancelled();
    };
    eventBus.on(GameEventNames.DecisionResolved, onResolved);

    return () => {
      clearTimeout(holdTimer);
      eventBus.off(GameEventNames.TurnEnded, onRollCancelled);
      eventBus.off(GameEventNames.UI_BlockDialog, onOpen);
      eventBus.off(GameEventNames.UI_RollBlockDice, onRollStarted);
      eventBus.off(GameEventNames.BlockDiceRolled, onDiceRolled);
      eventBus.off(GameEventNames.BlockDiceKept, onDiceRolled);
      eventBus.off(GameEventNames.UI_BlockRollCancelled, onRollCancelled);
      eventBus.off(GameEventNames.NetworkCommandRejected, onRejected);
      eventBus.off(GameEventNames.DecisionResolved, onResolved);
    };
  }, [eventBus]);

  const shownRoll = useAfterDice(eventBus, rollData);
  const forced = useForcedBlockPick(
    isOpen && data && !chosen && !proMode ? shownRoll : null,
    pickRef
  );

  useLayoutEffect(() => {
    if (!isOpen || !data || chosen) {
      pickRef.current = null;
      return;
    }
    pickRef.current = (index: number) => {
      const result = shownRoll?.results[index];
      if (!result) return;
      if (proMode) handleProReroll(index);
      else if (!rerollFirst) handleSelectResult(result, index);
    };
    return () => {
      pickRef.current = null;
    };
  });

  if (!isOpen || !data) {
    return null;
  }

  const { analysis } = data;
  const { attackerST, defenderST } = analysis;
  const { diceCount, isUphill } = diceAndPicker(analysis, rollData);

  const canAct = !chosen && getActiveOnlineMatch()?.mayAct() !== false;
  const rerollFirst = rollData?.choiceStage === "attacker-reroll";
  const { attacker, defender, attackingTeamName } = blockSides(data);

  const handleRoll = () => {
    if (getActiveOnlineMatch()?.mayAct() === false) return;

    setIsRolling(true);

    eventBus.emit(GameEventNames.UI_RollBlockDice, {
      attackerId: data.attackerId,
      defenderId: data.defenderId,
      numDice: diceCount,
      isAttackerChoice: !isUphill,
    });
  };

  const handleSelectResult = (result: BlockResult, index: number) => {
    if (getActiveOnlineMatch()?.mayAct() === false) return;

    setIsOpen(false);
    eventBus.emit(GameEventNames.UI_BlockResultSelected, {
      index,
      attackerId: data.attackerId,
      defenderId: data.defenderId,
      result,
    });
  };

  const handleTeamReroll = () => {
    if (getActiveOnlineMatch()?.mayAct() === false) return;
    eventBus.emit(GameEventNames.UI_TeamRerollBlock, {
      attackerId: data.attackerId,
    });
  };

  const handleProReroll = (dieIndex: number) => {
    if (getActiveOnlineMatch()?.mayAct() === false) return;
    setProMode(false);
    eventBus.emit(GameEventNames.UI_ProRerollBlockDie, {
      attackerId: data.attackerId,
      dieIndex,
    });
  };

  const handleBrawlerReroll = () => {
    if (getActiveOnlineMatch()?.mayAct() === false) return;
    eventBus.emit(GameEventNames.UI_BrawlerRerollBlockDie, {
      attackerId: data.attackerId,
    });
  };

  const handleVeteranReroll = () => {
    if (getActiveOnlineMatch()?.mayAct() === false) return;
    eventBus.emit(GameEventNames.UI_VeteranRerollBlock, {
      attackerId: data.attackerId,
    });
  };

  const handleCancel = () => {
    eventBus.emit(GameEventNames.UI_BlockRollCancelled, undefined);
  };

  const defenderPicks = isUphill && !!rollData && !rerollFirst;
  return (
    <DialogShell
      placement="dock"
      eyebrow={
        <DecisionTeam
          playerId={defenderPicks ? data.defenderId : data.attackerId}
          pick={defenderPicks}
        />
      }
      testId="block-dice-dialog"
      tone="blood"
      title="BLOCK!"
      actions={
        !rollData &&
        canAct && (
          <RollActions
            showCancel={!isRolling}
            isRolling={isRolling}
            onCancel={handleCancel}
            onRoll={handleRoll}
          />
        )
      }
    >
      <div className="flex items-stretch gap-2">
        <BlockSide
          side="Attacker"
          strength={attackerST}
          player={attacker}
          opponent={defender}
          roll={shownRoll}
          chosen={chosen}
        />
        <div className="flex items-center px-1 font-hud-display text-hud-xl text-hud-gold">
          VS
        </div>
        <BlockSide
          side="Defender"
          strength={defenderST}
          player={defender}
          opponent={attacker}
          roll={shownRoll}
          chosen={chosen}
        />
      </div>

      {!shownRoll && (
        <BlockMath
          analysis={{ ...analysis, diceCount, isUphill }}
          attacker={attacker}
          defender={defender}
        />
      )}

      {shownRoll ? (
        <BlockChoices
          roll={shownRoll}
          canAct={canAct}
          rerollFirst={rerollFirst}
          proMode={proMode}
          chosen={chosen}
          only={forced === null ? undefined : shownRoll.results[forced]?.label}
          attackingTeamName={attackingTeamName}
          onKeep={() => {
            eventBus.emit(GameEventNames.UI_KeepBlockDice, {
              attackerId: data.attackerId,
            });
          }}
          onPick={(index) => pickRef.current?.(index)}
        >
          <BlockRerolls
            roll={shownRoll}
            proMode={proMode}
            onTeamReroll={handleTeamReroll}
            onTogglePro={() => {
              setProMode((m) => !m);
            }}
            onBrawlerReroll={handleBrawlerReroll}
            onVeteranReroll={handleVeteranReroll}
          />
        </BlockChoices>
      ) : isRolling || rollData ? (
        <div className="mt-4 text-center font-hud-label text-hud-base uppercase tracking-[0.1em] text-hud-dim">
          Rolling…
        </div>
      ) : null}
    </DialogShell>
  );
};

function blockSides({
  attackerId,
  defenderId,
}: {
  attackerId: string;
  defenderId: string;
}) {
  if (!ServiceContainer.isInitialized())
    return {
      attacker: undefined,
      defender: undefined,
      attackingTeamName: undefined,
    };
  const service = ServiceContainer.getInstance().gameService;
  const attacker = service.getPlayerById(attackerId);
  const defender = service.getPlayerById(defenderId);
  const attackingTeamId = attacker?.teamId;
  return {
    attacker,
    defender,
    attackingTeamName: attackingTeamId
      ? service.getTeam(attackingTeamId)?.name
      : undefined,
  };
}

function diceAndPicker(
  analysis: BlockAnalysis,
  rollData: BlockRollData | null
): { diceCount: number; isUphill: boolean } {
  if (!rollData)
    return { diceCount: analysis.diceCount, isUphill: analysis.isUphill };
  return { diceCount: rollData.numDice, isUphill: !rollData.isAttackerChoice };
}

function RollActions({
  showCancel,
  isRolling,
  onCancel,
  onRoll,
}: {
  showCancel: boolean;
  isRolling: boolean;
  onCancel: () => void;
  onRoll: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 [&>button]:whitespace-nowrap [&>button]:px-3">
      {showCancel ? (
        <HudButton variant="ghost" hotkey="Escape" onClick={onCancel}>
          Cancel
        </HudButton>
      ) : (
        <span />
      )}
      <HudButton
        data-testid="block-roll-dice"
        variant="primary"
        hotkey="Enter"
        onClick={onRoll}
        disabled={isRolling}
      >
        ROLL DICE
      </HudButton>
    </div>
  );
}

function BlockMath({
  analysis,
  attacker,
  defender,
}: {
  analysis: BlockAnalysis;
  attacker: Player | undefined;
  defender: Player | undefined;
}) {
  if (!attacker || !defender) return null;
  const { viewerPicks, dice, strength, notes } = blockPreview(
    analysis,
    attacker,
    defender,
    getActiveOnlineMatch()?.myTeamId ?? attacker.teamId
  );
  const lines = strength.includes("+") ? [strength, ...notes] : notes;
  return (
    <div data-testid="block-roll-analysis">
      <p
        className={`mt-3 phone:mt-1 text-center font-hud-label text-hud-xl phone:text-hud-base font-bold uppercase tracking-[0.06em] ${viewerPicks ? "text-hud-bone" : "text-hud-bad"}`}
      >
        {dice}
      </p>
      {lines.length > 0 && (
        <div className="mt-2 font-hud-body text-hud-xs leading-snug">
          {lines.map((line) => (
            <div key={line} className={previewLineClass(line)}>
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BlockChoices({
  roll,
  canAct,
  rerollFirst,
  proMode,
  chosen,
  only,
  attackingTeamName,
  onKeep,
  onPick,
  children,
}: {
  roll: BlockRollData;
  canAct: boolean;
  rerollFirst: boolean;
  proMode: boolean;
  chosen: string | null;
  only: string | undefined;
  attackingTeamName: string | undefined;
  onKeep: () => void;
  onPick: (index: number) => void;
  children: React.ReactNode;
}) {
  const prompt = only ?? choiceStatus({ chosen, proMode, rerollFirst, attackingTeamName });
  return (
    <div className="mt-2">
      {canAct && rerollFirst && (
        <HudButton data-testid="block-keep-dice" block onClick={onKeep}>
          Keep dice
        </HudButton>
      )}
      <div className="flex justify-center gap-2">
        {canAct &&
          (!rerollFirst || proMode) &&
          roll.results.map((result, idx) => (
            <DieChoice
              key={idx}
              index={idx}
              result={result.type}
              onPick={() => {
                onPick(idx);
              }}
            >
              {proMode ? `Re-roll ${result.label}` : result.label}
            </DieChoice>
          ))}
      </div>
      <BlockStatus roll={roll} chosen={chosen} prompt={prompt} />
      {canAct && children}
    </div>
  );
}

function BlockStatus({
  roll,
  chosen,
  prompt,
}: {
  roll: BlockRollData;
  chosen: string | null;
  prompt: string;
}) {
  const selected = roll.results.find((result) => result.type === chosen)?.label;
  return (
    <div
      role="status"
      data-testid="block-roll-analysis"
      className={`block-pick ${chosen ? "resolved" : ""} ${prompt ? "" : "phone:sr-only"}`}
    >
      {selected ? `✓ ${selected}` : prompt || "Pick a die"}
    </div>
  );
}

function previewLineClass(line: string): string {
  if (line.startsWith("Our assists")) return "text-hud-good";
  if (line.startsWith("Their assists")) return "text-hud-bad";
  return "";
}

function choiceStatus({
  chosen,
  proMode,
  rerollFirst,
  attackingTeamName = "Attacking team",
}: {
  chosen: string | null;
  proMode: boolean;
  rerollFirst: boolean;
  attackingTeamName: string | undefined;
}): string {
  if (chosen) return `Chosen: ${chosen.replaceAll("-", " ").toUpperCase()}`;
  if (proMode) return "Pro · pick a die to re-roll on 3+";
  if (getActiveOnlineMatch()?.mayAct() === false)
    return "The other coach is choosing…";
  return rerollFirst ? `${attackingTeamName} · re-roll first?` : "";
}

function BlockRerolls({
  roll,
  proMode,
  onTeamReroll,
  onTogglePro,
  onBrawlerReroll,
  onVeteranReroll,
}: {
  roll: BlockRollData;
  proMode: boolean;
  onTeamReroll: () => void;
  onTogglePro: () => void;
  onBrawlerReroll: () => void;
  onVeteranReroll: () => void;
}) {
  return (
    <div className="mt-2 grid empty:hidden justify-center gap-1.5 phone:flex phone:flex-wrap phone:[&>button]:flex-1 phone:[&>button]:whitespace-nowrap">
      {roll.teamRerollAvailable && (
        <HudButton
          data-testid="block-team-reroll"
          size="sm"
          hotkey="r"
          onClick={onTeamReroll}
        >
          Team · {roll.numDice === 1 ? "One die" : "All dice"}
        </HudButton>
      )}
      {roll.proAvailable && (
        <HudButton
          size="sm"
          variant={proMode ? "selected" : "secondary"}
          onClick={onTogglePro}
        >
          {proMode ? "Cancel Pro" : "Pro · One die"}
        </HudButton>
      )}
      {roll.brawlerAvailable && (
        <HudButton
          data-testid="block-brawler-reroll"
          size="sm"
          onClick={onBrawlerReroll}
        >
          Brawler · Both Down
        </HudButton>
      )}
      {roll.veteranRerollAvailable && (
        <HudButton
          data-testid="block-veteran-reroll"
          size="sm"
          onClick={onVeteranReroll}
        >
          Veteran · Once per game
        </HudButton>
      )}
    </div>
  );
}

function DieChoice({
  index,
  result,
  onPick,
  children,
}: {
  index: number;
  result: string;
  onPick: () => void;
  children: React.ReactNode;
}) {
  const button = useRef<HTMLButtonElement | null>(null);
  useHotkey(String(index + 1), onPick, true, button);
  return (
    <button
      ref={button}
      data-testid={`block-die-${String(index)}`}
      data-block-result={result}
      onClick={onPick}
      className="sr-only phone:not-sr-only phone:min-h-[44px] phone:min-w-0 phone:flex-1 phone:rounded-hud phone:border phone:border-hud-gold/60 phone:bg-hud-raise phone:px-2 phone:font-hud-label phone:text-hud-base phone:font-bold phone:text-hud-bone focus:not-sr-only focus:rounded-hud focus:border focus:border-hud-gold focus:bg-hud-raise focus:px-3 focus:py-1 focus:font-hud-label focus:text-hud-sm focus:font-bold focus:text-hud-bone pad:not-sr-only pad:min-h-[40px] pad:flex-1 pad:rounded-hud pad:border pad:border-hud-gold/60 pad:bg-hud-raise pad:px-2 pad:font-hud-label pad:text-hud-sm pad:font-bold pad:text-hud-bone"
    >
      {children}
    </button>
  );
}
