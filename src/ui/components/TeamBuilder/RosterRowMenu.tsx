import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { isActiveTeam } from "../../../game/rules/teamLifecycle";
import { isLinemanPosition } from "../../../game/rules/rosterLegality";
import { mayCaptain } from "../../../game/rules/teamCaptain";
import type { Player } from "../../../types/Player";
import type { Team } from "../../../types/Team";
import { HudButton } from "../componentWarehouse/HudKit";
import { formatGold } from "../TeamManagement/TeamStatsOverview";

export interface RosterActions {
  onOpenPlayer: (playerId: string) => void;
  onFirePlayer: (playerId: string) => void;
  onChooseVeteran?: ((playerId: string) => void) | undefined;
  onChooseTeamCaptain?: ((playerId: string) => void) | undefined;
}

interface MenuProps {
  team: Team;
  player: Player;
  actions: RosterActions;
}

interface PopoverProps extends MenuProps {
  anchor: HTMLElement;
  onClose: () => void;
}

const ITEM =
  "flex w-full items-center gap-3 rounded-[2px] px-2.5 py-2 text-left font-hud-body text-hud-base font-semibold text-hud-bone hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-none";

const icon = (path: ReactNode) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {path}
  </svg>
);
const OPEN = icon(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>);
const STAR = icon(<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />);
const SHIELD = icon(<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />);
const BIN = icon(<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />);

const POPOVER = "[data-testid='player-menu-popover']";

function position(el: HTMLElement, anchor: HTMLElement): void {
  const box = anchor.getBoundingClientRect();
  const below = box.bottom + 4 + el.offsetHeight <= innerHeight;
  el.style.left = `${String(Math.max(8, Math.min(box.right - el.offsetWidth, innerWidth - el.offsetWidth - 8)))}px`;
  el.style.top = `${String(below ? box.bottom + 4 : box.top - el.offsetHeight - 4)}px`;
}

function place(el: HTMLElement, anchor: HTMLElement): void {
  position(el, anchor);
  el.querySelector<HTMLElement>("[data-autofocus], button")?.focus();
}

function follow(anchor: HTMLElement, onClose: () => void): void {
  const box = anchor.getBoundingClientRect();
  const popover = document.querySelector<HTMLElement>(POPOVER);
  if (!popover || box.bottom < 0 || box.top > innerHeight) onClose();
  else position(popover, anchor);
}

function useDismiss(anchor: HTMLElement, onClose: () => void) {
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && (target.closest(POPOVER) || anchor.contains(target))) return;
      onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onClose();
      anchor.focus();
    };
    const scroll = () => {
      follow(anchor, onClose);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    addEventListener("resize", onClose);
    document.addEventListener("scroll", scroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      removeEventListener("resize", onClose);
      document.removeEventListener("scroll", scroll, { capture: true });
    };
  }, [anchor, onClose]);
}

function MenuItems({ player, actions, onPick, onFire }: MenuProps & { onPick: (run: () => void) => void; onFire: () => void }) {
  const captain = actions.onChooseTeamCaptain;
  const veteran = actions.onChooseVeteran;
  return (
    <>
      <button type="button" role="menuitem" className={ITEM} onClick={() => { onPick(() => { actions.onOpenPlayer(player.id); }); }}>
        {OPEN}Open player
      </button>
      {captain && !player.teamCaptain && mayCaptain(player) && (
        <button type="button" role="menuitem" data-testid="choose-team-captain" className={ITEM} title="Make this player the Team Captain (gains Pro)" onClick={() => { onPick(() => { captain(player.id); }); }}>
          {STAR}Make captain
        </button>
      )}
      {veteran && !player.veteran && isLinemanPosition(player.keywords) && (
        <button type="button" role="menuitem" data-testid="choose-veteran" className={ITEM} title="Make this Lineman the team's Veteran (MA -1)" onClick={() => { onPick(() => { veteran(player.id); }); }}>
          {SHIELD}Make veteran
        </button>
      )}
      <hr className="mx-0.5 my-1 border-hud-edge" />
      <button type="button" role="menuitem" data-testid="fire-player" className={`${ITEM} text-hud-bad-soft hover:bg-hud-blood/20`} onClick={onFire}>
        {BIN}Fire player…
      </button>
    </>
  );
}

function FireConfirm({ team, player, onFire, onKeep }: { team: Team; player: Player; onFire: () => void; onKeep: () => void }) {
  const refund = isActiveTeam(team) ? "" : `${formatGold(Math.floor(player.cost))} goes back to the treasury. `;
  return (
    <div className="grid max-w-[260px] gap-2.5 p-2.5">
      <p className="m-0">
        Fire <b>{player.playerName}</b>?
      </p>
      <p className="m-0 text-hud-sm text-hud-dim">{refund}You can undo it for a few seconds.</p>
      <div className="flex gap-2">
        <HudButton variant="danger" size="sm" data-testid="confirm-fire" onClick={onFire}>
          Fire
        </HudButton>
        <HudButton size="sm" data-autofocus onClick={onKeep}>
          Keep
        </HudButton>
      </div>
    </div>
  );
}

function MenuPopover({ anchor, onClose, ...props }: PopoverProps) {
  const [confirming, setConfirming] = useState(false);
  useDismiss(anchor, onClose);
  const pick = (run: () => void) => {
    onClose();
    run();
  };
  return createPortal(
    <div
      key={confirming ? "confirm" : "items"}
      ref={(el) => {
        if (el) place(el, anchor);
      }}
      role="menu"
      data-testid="player-menu-popover"
      className="fixed z-[1001] min-w-[220px] rounded-hud border border-hud-edge bg-hud-raise p-1 shadow-hud animate-hud-pop"
      onClick={(event) => {
        event.stopPropagation();
      }}
    >
      {confirming ? (
        <FireConfirm
          team={props.team}
          player={props.player}
          onFire={() => { pick(() => { props.actions.onFirePlayer(props.player.id); }); }}
          onKeep={() => { onClose(); anchor.focus(); }}
        />
      ) : (
        <MenuItems {...props} onPick={pick} onFire={() => { setConfirming(true); }} />
      )}
    </div>,
    document.body
  );
}

export function RosterRowMenu(props: MenuProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => {
    setAnchor(null);
  };
  return (
    <>
      <button
        type="button"
        data-testid="player-menu"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-label={`More for ${props.player.playerName}`}
        title="More"
        className="grid h-9 w-9 flex-none place-items-center rounded-hud text-hud-mute transition-colors hover:bg-white/5 hover:text-hud-bone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hud-gold aria-expanded:bg-hud-gold/10 aria-expanded:text-hud-gold"
        onClick={(event) => {
          setAnchor(anchor ? null : event.currentTarget);
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {anchor && <MenuPopover {...props} anchor={anchor} onClose={close} />}
    </>
  );
}
