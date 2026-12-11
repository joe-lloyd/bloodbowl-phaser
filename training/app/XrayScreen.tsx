import { useCallback, useEffect, useMemo, useState } from "react";
import { HudButton } from "../../src/ui/components/componentWarehouse/HudButton";
import {
  Notice,
  Section,
} from "../../src/ui/components/componentWarehouse/HudPage";
import { errorText } from "../../src/ui/errorText";
import { MATCH_TYPE_LABELS } from "../../src/game/variants/gameTypes";
import { api } from "../boundary/client";
import type {
  HeatCell,
  ToolOutput,
  WeightName,
  XrayParts,
  XrayView,
} from "../boundary/schemas";
import { Choice } from "./choices";
import { Loaded } from "./Loaded";
import { useLoad } from "./useLoad";
import { XrayPitch } from "./XrayPitch";
import { XrayOptions } from "./XrayOptions";
import { XrayWeights } from "./XrayWeights";
import { XrayHard } from "./XrayHard";
import {
  GREY,
  NEAR,
  ROLE_COLOURS,
  type Paint,
  type XrayBoardView,
  paintFor,
} from "./xrayPaint";

type Overrides = Partial<Record<WeightName, number>>;

interface Result<Value> {
  for: Overrides;
  value: Value;
}

interface Results {
  priced: Result<ToolOutput<"price_xray">> | null;
  split: Result<XrayParts> | null;
  failed: Result<string> | null;
}

const SETTLE_MS = 250;

function useResults(board: string, overrides: Overrides): Results {
  const [priced, setPriced] = useState<Results["priced"]>(null);
  const [split, setSplit] = useState<Results["split"]>(null);
  const [failed, setFailed] = useState<Results["failed"]>(null);
  useEffect(() => {
    if (Object.keys(overrides).length === 0) return;
    let current = true;
    const request = { board, weights: overrides };
    const work = async () => {
      const next = await api.priceXray(request);
      if (current) setPriced({ for: overrides, value: next });
      const parts = await api.splitXray(request);
      if (current) setSplit({ for: overrides, value: parts.parts });
    };
    const timer = setTimeout(() => {
      work().catch((error_: unknown) => {
        if (current) setFailed({ for: overrides, value: errorText(error_) });
      });
    }, SETTLE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [board, overrides]);
  return { priced, split, failed };
}

const now = <Value,>(result: Result<Value> | null, overrides: Overrides) =>
  result?.for === overrides ? result.value : null;

function busyText(pricing: boolean, splitting: boolean): string | null {
  if (pricing) return "Pricing…";
  return splitting ? "Splitting the prices…" : null;
}

function Toolbar({
  view,
  board,
  moved,
  onBoard,
  onReset,
}: {
  view: XrayView;
  board: XrayBoardView;
  moved: boolean;
  onBoard: (id: string) => void;
  onReset: () => void;
}) {
  const boards = view.boards.map((b) => ({
    value: b.id,
    label: `${b.group}: ${b.title}`,
  }));
  return (
    <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-3">
      <Choice
        label="Board"
        value={board.id}
        options={boards}
        onChange={onBoard}
      />
      <p className="pb-2.5 text-hud-sm text-hud-dim">{facts(board, view)}</p>
      {moved && (
        <HudButton size="sm" onClick={onReset}>
          Shipped weights
        </HudButton>
      )}
    </div>
  );
}

function liveView(
  board: XrayBoardView,
  overrides: Overrides,
  { priced, split, failed }: Results
) {
  if (Object.keys(overrides).length === 0)
    return {
      options: board.options,
      heat: board.heat,
      parts: board.parts,
      busy: null,
      error: null,
    };
  const error = now(failed, overrides);
  const shown = priced?.value ?? board;
  return {
    options: shown.options,
    heat: shown.heat,
    parts: now(split, overrides) ?? {},
    busy:
      error === null
        ? busyText(
            now(priced, overrides) === null,
            now(split, overrides) === null
          )
        : null,
    error,
  };
}

type Live = ReturnType<typeof liveView>;

function Swatch({ background, label }: { background: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background }} />
      {label}
    </span>
  );
}

function Legend({ heat }: { heat: readonly HeatCell[] }) {
  const roles = new Set<string>();
  for (const cell of heat)
    if (cell.role && cell.worth > 0) roles.add(cell.role);
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-hud-label text-hud-xs font-bold uppercase tracking-[0.1em] text-hud-dim">
      {[...roles].map((role) => (
        <Swatch
          key={role}
          background={ROLE_COLOURS[role] ?? GREY}
          label={role}
        />
      ))}
      {heat.some((c) => c.worth < 0) && (
        <Swatch background={NEAR} label="next to opponents" />
      )}
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-hud-bone/60" />
        can reach
      </span>
    </div>
  );
}

function facts(board: XrayBoardView, view: XrayView): string {
  const when = new Date(view.computedAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
  const half = board.half === 2 ? "second" : "first";
  return `${MATCH_TYPE_LABELS[board.gameType]} · ${half} half, turn ${String(board.turn)} · computed at ${view.commit} on ${when}`;
}

interface PanelProps {
  board: XrayBoardView;
  live: Live;
  paint: Paint;
}

function OptionsPanel({
  board,
  live,
  paint,
  opened,
  onOpen,
}: PanelProps & { opened: string | null; onOpen: (key: string) => void }) {
  const pick = live.options[0];
  const shipped = board.options[0];
  return (
    <Section
      title="Options"
      aside={
        live.busy && (
          <span className="text-hud-sm text-hud-warn">{live.busy}</span>
        )
      }
    >
      {live.error && (
        <Notice
          tone="bad"
          title="Could not price the board"
          role="alert"
          className="mb-3"
        >
          {live.error}
        </Notice>
      )}
      {pick && shipped && pick.key !== shipped.key && (
        <Notice tone="warn" title="The pick changed" className="mb-3">
          {paint.name(pick.key)} leads at {pick.value.toFixed(1)}. The shipped
          weights pick {paint.name(shipped.key)}.
        </Notice>
      )}
      <div className={live.busy ? "opacity-50" : undefined}>
        <XrayOptions
          options={live.options}
          parts={live.parts}
          paint={paint}
          opened={opened}
          onOpen={onOpen}
        />
      </div>
    </Section>
  );
}

function PitchPanel({
  board,
  live,
  paint,
  opened,
  player,
  onPlayer,
}: PanelProps & {
  opened: string | null;
  player: string | undefined;
  onPlayer: (id: string) => void;
}) {
  const pick = live.options[0];
  const other =
    live.options.find((o) => o.key === opened && o !== pick) ?? live.options[1];
  const plays = [other, pick]
    .filter((o) => o !== undefined)
    .map((o) => ({ option: o, colour: paint.option(o.key) }));
  const heat = player ? (live.heat[player] ?? []) : [];
  return (
    <Section
      title="Pitch"
      aside={
        <span className="text-hud-sm text-hud-dim">
          {board.pitch.players.find((p) => p.id === player)?.name}
        </span>
      }
    >
      <XrayPitch
        pitch={board.pitch}
        heat={heat}
        plays={plays}
        selected={player ?? null}
        onSelect={onPlayer}
      />
      <Legend heat={heat} />
    </Section>
  );
}

function HardPanel({ board, paint }: { board: XrayBoardView; paint: Paint }) {
  return (
    <Section title="Hard">
      {board.hard ? (
        <XrayHard hard={board.hard} features={board.features} paint={paint} />
      ) : (
        <p className="text-hud-dim">
          Hard has nothing to search on this board.
        </p>
      )}
    </Section>
  );
}

function useXray(board: XrayBoardView) {
  const [overrides, setOverrides] = useState<Overrides>({});
  const [opened, setOpened] = useState<string | null>(
    board.options[1]?.key ?? null
  );
  const results = useResults(board.id, overrides);
  const live = useMemo(
    () => liveView(board, overrides, results),
    [board, overrides, results]
  );
  const paint = useMemo(
    () => paintFor(board, live.options),
    [board, live.options]
  );
  const [player, setPlayer] = useState(() =>
    [board.options[0]?.player, ...Object.keys(board.heat)].find(
      (id) => id && board.heat[id]
    )
  );
  const open = (key: string) => {
    setOpened(key === opened ? null : key);
    const mover = live.options.find((o) => o.key === key)?.player;
    if (mover && live.heat[mover]) setPlayer(mover);
  };
  const move = (name: WeightName, value: number) => {
    setOverrides((was) => ({ ...was, [name]: value }));
  };
  const reset = () => {
    setOverrides({});
  };
  return {
    overrides,
    opened,
    open,
    live,
    paint,
    player,
    setPlayer,
    move,
    reset,
  };
}

function Xray({
  view,
  board,
  onBoard,
}: {
  view: XrayView;
  board: XrayBoardView;
  onBoard: (id: string) => void;
}) {
  const x = useXray(board);
  return (
    <>
      <Toolbar
        view={view}
        board={board}
        moved={Object.keys(x.overrides).length > 0}
        onBoard={onBoard}
        onReset={x.reset}
      />
      <div className="grid items-start gap-x-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div>
          <PitchPanel
            board={board}
            live={x.live}
            paint={x.paint}
            opened={x.opened}
            player={x.player}
            onPlayer={x.setPlayer}
          />
          <Section title="Weights">
            <XrayWeights
              weights={board.weights}
              strips={board.strips}
              overrides={x.overrides}
              paint={x.paint}
              onChange={x.move}
            />
          </Section>
        </div>
        <div>
          <OptionsPanel
            board={board}
            live={x.live}
            paint={x.paint}
            opened={x.opened}
            onOpen={x.open}
          />
          <HardPanel board={board} paint={x.paint} />
        </div>
      </div>
    </>
  );
}

export function XrayScreen() {
  const [board, setBoard] = useState<string | null>(null);
  const load = useCallback(
    () => api.getXray(board === null ? {} : { board }),
    [board]
  );
  const { state } = useLoad(load);
  return (
    <Loaded state={state}>
      {(view) =>
        view.board ? (
          <Xray
            key={view.board.id}
            view={view}
            board={view.board}
            onBoard={setBoard}
          />
        ) : (
          <p className="text-hud-dim">The X-ray file holds no boards.</p>
        )
      }
    </Loaded>
  );
}
