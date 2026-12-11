import { useCallback, useMemo, useState } from "react";
import { Section } from "../../src/ui/components/componentWarehouse/HudPage";
import { MATCH_TYPE_LABELS } from "../../src/game/variants/gameTypes";
import { api } from "../boundary/client";
import type { HeatCell, XrayView } from "../boundary/schemas";
import { Choice } from "./choices";
import { Loaded } from "./Loaded";
import { useLoad } from "./useLoad";
import { XrayPitch } from "./XrayPitch";
import { XrayOptions } from "./XrayOptions";
import {
  GREY,
  NEAR,
  ROLE_COLOURS,
  type Paint,
  type XrayBoardView,
  paintFor,
} from "./xrayPaint";

function Toolbar({
  view,
  board,
  onBoard,
}: {
  view: XrayView;
  board: XrayBoardView;
  onBoard: (id: string) => void;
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
    </div>
  );
}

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

const shippedView = (board: XrayBoardView) => ({
  options: board.options,
  heat: board.heat,
  parts: board.parts,
});

type Live = ReturnType<typeof shippedView>;

interface PanelProps {
  board: XrayBoardView;
  live: Live;
  paint: Paint;
}

function OptionsPanel({
  live,
  paint,
  opened,
  onOpen,
}: Omit<PanelProps, "board"> & {
  opened: string | null;
  onOpen: (key: string) => void;
}) {
  return (
    <Section title="Options">
      <XrayOptions
        options={live.options}
        parts={live.parts}
        paint={paint}
        opened={opened}
        onOpen={onOpen}
      />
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

function useXray(board: XrayBoardView) {
  const [opened, setOpened] = useState<string | null>(
    board.options[1]?.key ?? null
  );
  const live = useMemo(() => shippedView(board), [board]);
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
  return { opened, open, live, paint, player, setPlayer };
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
      <Toolbar view={view} board={board} onBoard={onBoard} />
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
        </div>
        <div>
          <OptionsPanel
            live={x.live}
            paint={x.paint}
            opened={x.opened}
            onOpen={x.open}
          />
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
