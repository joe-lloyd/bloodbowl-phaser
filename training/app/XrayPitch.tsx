import type { HeatCell, XrayOption } from "../boundary/schemas";
import { GREY, ROLE_COLOURS, type XrayBoardView } from "./xrayPaint";

type Pitch = XrayBoardView["pitch"];
type Player = Pitch["players"][number];
interface Square {
  x: number;
  y: number;
}

const CELL = 40;
const EDGE = 16;
const STANDING = "Active";

const middle = (n: number) => EDGE + n * CELL + CELL / 2;
const corner = (n: number) => EDGE + n * CELL;
const points = (squares: readonly Square[]) =>
  squares.map((s) => `${String(middle(s.x))},${String(middle(s.y))}`).join(" ");
const keyOf = (s: Square) => `${String(s.x)},${String(s.y)}`;

function Grid({ pitch }: { pitch: Pitch }) {
  const squares: Square[] = [];
  for (let x = 0; x < pitch.width; x++)
    for (let y = 0; y < pitch.height; y++) squares.push({ x, y });
  const end = (x: number) => x === 0 || x === pitch.width - 1;
  return (
    <g fontSize={10} fill="#6f685e">
      {squares.map((s) => (
        <rect
          key={keyOf(s)}
          x={corner(s.x)}
          y={corner(s.y)}
          width={CELL}
          height={CELL}
          fill={end(s.x) ? "#18241c" : "#131d17"}
          stroke="#1f2d24"
        />
      ))}
      <line
        x1={corner(pitch.width / 2)}
        y1={EDGE}
        x2={corner(pitch.width / 2)}
        y2={corner(pitch.height)}
        stroke="#3a4a3e"
        strokeWidth={2}
      />
      {squares
        .filter((s) => s.y === 0)
        .map((s) => (
          <text key={s.x} x={middle(s.x)} y={EDGE - 4} textAnchor="middle">
            {s.x}
          </text>
        ))}
      {squares
        .filter((s) => s.x === 0)
        .map((s) => (
          <text key={s.y} x={EDGE / 2} y={middle(s.y) + 4} textAnchor="middle">
            {s.y}
          </text>
        ))}
    </g>
  );
}

function HeatSquare({ cell, top }: { cell: HeatCell; top: number }) {
  const fill =
    cell.role && cell.worth > 0 ? (ROLE_COLOURS[cell.role] ?? GREY) : null;
  const box = {
    x: corner(cell.x) + 1,
    y: corner(cell.y) + 1,
    width: CELL - 2,
    height: CELL - 2,
  };
  return (
    <g data-square={keyOf(cell)}>
      {fill && (
        <rect
          {...box}
          fill={fill}
          fillOpacity={0.15 + 0.7 * Math.min(1, cell.worth / top)}
        />
      )}
      {cell.worth < 0 && <rect {...box} fill="url(#xray-near)" />}
      {cell.reach !== null && (
        <rect
          x={box.x + 2}
          y={box.y + 2}
          width={CELL - 6}
          height={CELL - 6}
          fill="none"
          stroke="#f1ebdd"
          strokeOpacity={0.3}
          strokeDasharray="3 3"
        />
      )}
      {Math.abs(cell.worth) >= 0.05 && (
        <text
          x={box.x + 2}
          y={box.y + 10}
          fontSize={9.5}
          fontWeight={700}
          fill={cell.worth > 0 ? "#f1ebdd" : "#ff8a8a"}
        >
          {cell.worth.toFixed(1)}
        </text>
      )}
    </g>
  );
}

function Play({
  pitch,
  option,
  colour,
}: {
  pitch: Pitch;
  option: XrayOption;
  colour: string;
}) {
  const at = (id: string | null) => pitch.players.find((p) => p.id === id);
  const from = at(option.player);
  if (!from) return null;
  const line = [from, ...option.path];
  const end = line.at(-1) ?? from;
  const target = at(option.target);
  return (
    <g stroke={colour} fill="none" strokeWidth={3} strokeLinejoin="round">
      {option.also.map((s) => (
        <circle
          key={keyOf(s)}
          cx={middle(s.x)}
          cy={middle(s.y)}
          r={CELL * 0.22}
          strokeOpacity={0.6}
          strokeWidth={2}
        />
      ))}
      {line.length > 1 && <polyline points={points(line)} />}
      {line.length > 1 && !target && (
        <circle cx={middle(end.x)} cy={middle(end.y)} r={4} fill={colour} />
      )}
      {target && (
        <line
          x1={middle(end.x)}
          y1={middle(end.y)}
          x2={middle(target.x)}
          y2={middle(target.y)}
          strokeDasharray="2 5"
          strokeLinecap="round"
        />
      )}
      {target && (
        <circle
          cx={middle(target.x)}
          cy={middle(target.y)}
          r={CELL * 0.46}
          strokeWidth={2.5}
        />
      )}
    </g>
  );
}

const statLine = (p: Player) =>
  `${p.name} · MA ${String(p.stats.MA)} ST ${String(p.stats.ST)} AG ${String(p.stats.AG)}+ PA ${String(p.stats.PA)}+ AV ${String(p.stats.AV)}+${p.skills.length > 0 ? ` · ${p.skills.join(", ")}` : ""}`;

function Token({
  player,
  selected,
  onSelect,
}: {
  player: Player;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const up = player.standing === STANDING;
  return (
    <g
      data-player={player.id}
      className={player.ours ? "cursor-pointer" : undefined}
      opacity={up ? 1 : 0.55}
      onClick={() => {
        if (player.ours) onSelect(player.id);
      }}
    >
      <title>{statLine(player)}</title>
      {selected && (
        <circle
          cx={middle(player.x)}
          cy={middle(player.y)}
          r={CELL * 0.43}
          fill="none"
          stroke="#e3b448"
          strokeWidth={2.5}
        />
      )}
      <circle
        cx={middle(player.x)}
        cy={middle(player.y)}
        r={CELL * 0.32}
        fill={player.ours ? "#8e1018" : "#1d4a72"}
        stroke={player.ours ? "#ff5a5a" : "#7fb8e6"}
        strokeWidth={1.6}
        strokeDasharray={up ? undefined : "3 2"}
      />
      <text
        x={middle(player.x)}
        y={middle(player.y) + 5}
        textAnchor="middle"
        fontSize={14}
        fontWeight={700}
        fill="#f1ebdd"
      >
        {player.number}
      </text>
    </g>
  );
}

function NearHatch() {
  return (
    <defs>
      <pattern
        id="xray-near"
        width={6}
        height={6}
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width={6} height={6} fill="rgba(224,69,58,0.1)" />
        <line
          x1={0}
          y1={0}
          x2={0}
          y2={6}
          stroke="rgba(224,69,58,0.4)"
          strokeWidth={2}
        />
      </pattern>
    </defs>
  );
}

function Ball({ ball }: { ball: Pitch["balls"][number] }) {
  const lift = ball.carrier ? 10 : 0;
  return (
    <ellipse
      cx={middle(ball.x) + lift}
      cy={middle(ball.y) - lift}
      rx={5.5}
      ry={4}
      fill="#b5652c"
      stroke="#ffe08a"
      strokeWidth={1.4}
    />
  );
}

interface PitchProps {
  pitch: Pitch;
  heat: readonly HeatCell[];
  plays: readonly { option: XrayOption; colour: string }[];
  selected: string | null;
  onSelect: (id: string) => void;
}

export function XrayPitch({
  pitch,
  heat,
  plays,
  selected,
  onSelect,
}: PitchProps) {
  const top = Math.max(1, ...heat.map((c) => c.worth));
  return (
    <svg
      viewBox={`0 0 ${String(corner(pitch.width) + EDGE)} ${String(corner(pitch.height) + EDGE)}`}
      className="block h-auto w-full font-hud-label"
      role="img"
      aria-label="Pitch"
    >
      <NearHatch />
      <Grid pitch={pitch} />
      {heat.map((cell) => (
        <HeatSquare key={keyOf(cell)} cell={cell} top={top} />
      ))}
      {plays.map((play) => (
        <Play
          key={play.option.key}
          pitch={pitch}
          option={play.option}
          colour={play.colour}
        />
      ))}
      {pitch.players.map((p) => (
        <Token
          key={p.id}
          player={p}
          selected={p.id === selected}
          onSelect={onSelect}
        />
      ))}
      {pitch.balls.map((b) => (
        <Ball key={keyOf(b)} ball={b} />
      ))}
    </svg>
  );
}
