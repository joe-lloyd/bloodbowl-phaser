import type { KeyboardEvent, PointerEvent } from "react";
import { flushSync } from "react-dom";

export interface SlideTarget {
  index: number;
  onMove: (from: number, to: number) => void;
}

interface RowBox {
  el: HTMLElement;
  top: number;
  height: number;
  label: HTMLElement | null;
  text: string;
}

interface Session {
  target: SlideTarget;
  pointerId: number;
  startY: number;
  y: number;
  offsetY: number;
  to: number;
  rows: RowBox[];
  scroller: Element;
  ghost: HTMLElement | null;
  frame: number;
  done: boolean;
  detach: () => void;
}

const EDGE = 70;
const LIFT_AFTER = 4;
const SHIFT = "transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)";
const STEPS: Partial<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1 };

function rowsAround(el: Element): HTMLElement[] {
  const list = el.closest("[data-slide-list], tbody");
  return list ? [...list.querySelectorAll<HTMLElement>("[data-slide-index]")] : [];
}

function scrollerOf(el: Element): Element {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}

function coverTop(scroller: Element): number {
  const covers = [...scroller.querySelectorAll("[data-scroll-cover]")];
  return Math.min(Infinity, ...covers.map((cover) => cover.getBoundingClientRect().top));
}

function measure(rows: HTMLElement[], scroller: Element): RowBox[] {
  return rows.map((el) => {
    const rect = el.getBoundingClientRect();
    const label = el.querySelector<HTMLElement>("[data-slot-number]");
    return { el, top: rect.top + scroller.scrollTop, height: rect.height, label, text: label?.textContent ?? "" };
  });
}

function copyCanvases(from: HTMLElement, to: HTMLElement): void {
  const sources = [...from.querySelectorAll("canvas")];
  for (const [index, canvas] of [...to.querySelectorAll("canvas")].entries()) {
    const source = sources[index];
    if (source && source.width > 0) canvas.getContext("2d")?.drawImage(source, 0, 0);
  }
}

function cloneRow(row: HTMLElement): HTMLElement {
  const copy = row.cloneNode(true);
  if (!(copy instanceof HTMLElement)) return document.createElement("div");
  copyCanvases(row, copy);
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("[data-testid], [data-slide-index]")]) {
    delete el.dataset["testid"];
    delete el.dataset["slideIndex"];
  }
  return copy;
}

function tableFor(row: HTMLTableRowElement, width: number): HTMLTableElement {
  const table = document.createElement("table");
  table.className = "hud-table";
  Object.assign(table.style, { tableLayout: "fixed", width: `${String(width)}px` });
  const cols = document.createElement("colgroup");
  for (const cell of row.cells) {
    const col = document.createElement("col");
    col.style.width = `${String(cell.getBoundingClientRect().width)}px`;
    cols.append(col);
  }
  const body = document.createElement("tbody");
  body.append(cloneRow(row));
  table.append(cols, body);
  return table;
}

function ghostFor(row: HTMLElement): HTMLElement {
  const rect = row.getBoundingClientRect();
  const ghost = document.createElement("div");
  ghost.className = "roster-ghost";
  Object.assign(ghost.style, {
    left: `${String(rect.left)}px`,
    top: `${String(rect.top)}px`,
    width: `${String(rect.width)}px`,
  });
  ghost.append(row instanceof HTMLTableRowElement ? tableFor(row, rect.width) : cloneRow(row));
  document.body.append(ghost);
  return ghost;
}

function targetIndex(rows: RowBox[], from: number, docY: number): number {
  let to = from;
  for (let k = from + 1; k < rows.length; k++) {
    const row = rows[k];
    if (row && docY > row.top + row.height / 2) to = k;
  }
  for (let k = from - 1; k >= 0; k--) {
    const row = rows[k];
    if (row && docY < row.top + row.height / 2) to = k;
  }
  return to;
}

function between(k: number, from: number, to: number): number {
  if (to > from && k > from && k <= to) return -1;
  if (to < from && k >= to && k < from) return 1;
  return 0;
}

const sum = (list: RowBox[]) => list.reduce((total, row) => total + row.height, 0);

function shiftOf(s: Session, k: number): number {
  const { rows, to } = s;
  const from = s.target.index;
  if (k === from) return to > from ? sum(rows.slice(from + 1, to + 1)) : -sum(rows.slice(to, from));
  return between(k, from, to) * (rows[from]?.height ?? 0);
}

function setLabel(label: HTMLElement | null, text: string, changed: boolean): void {
  if (!label) return;
  label.textContent = text;
  if (changed) label.dataset["renumbered"] = "";
  else delete label.dataset["renumbered"];
}

function paint(s: Session): void {
  const from = s.target.index;
  for (const [k, row] of s.rows.entries()) {
    const dy = shiftOf(s, k);
    row.el.style.transform = dy ? `translateY(${String(dy)}px)` : "";
    if (k === from) continue;
    const shown = k + between(k, from, s.to);
    setLabel(row.label, s.rows[shown]?.text ?? row.text, shown !== k);
  }
  const ghostLabel = s.ghost?.querySelector<HTMLElement>("[data-slot-number]") ?? null;
  setLabel(ghostLabel, s.rows[s.to]?.text ?? "", s.to !== from);
}

function tick(s: Session): void {
  if (s.done || !s.ghost) return;
  const view = s.scroller.getBoundingClientRect();
  const top = Math.max(0, view.top);
  const bottom = Math.min(innerHeight, view.bottom, coverTop(s.scroller));
  if (s.y < s.startY && s.y < top + EDGE) s.scroller.scrollBy(0, -Math.ceil((top + EDGE - s.y) / 6));
  else if (s.y > s.startY && s.y > bottom - EDGE) s.scroller.scrollBy(0, Math.ceil((s.y - bottom + EDGE) / 6));
  s.ghost.style.top = `${String(s.y - s.offsetY)}px`;
  s.to = targetIndex(s.rows, s.target.index, s.y + s.scroller.scrollTop);
  paint(s);
  s.frame = requestAnimationFrame(() => {
    tick(s);
  });
}

function lift(s: Session, row: HTMLElement): void {
  s.scroller = scrollerOf(row);
  s.rows = measure(rowsAround(row), s.scroller);
  s.ghost = ghostFor(row);
  row.dataset["slideLifted"] = "";
  for (const box of s.rows) box.el.style.transition = SHIFT;
  document.body.dataset["slideDragging"] = "";
  tick(s);
}

function restore(s: Session): void {
  s.ghost?.remove();
  for (const box of s.rows) {
    box.el.style.transform = "";
    box.el.style.transition = "";
    delete box.el.dataset["slideLifted"];
    setLabel(box.label, box.text, false);
  }
  delete document.body.dataset["slideDragging"];
}

function finish(s: Session, commit: boolean): void {
  if (s.done) return;
  s.done = true;
  cancelAnimationFrame(s.frame);
  s.detach();
  if (!s.ghost) return;
  restore(s);
  const { index, onMove } = s.target;
  if (commit && s.to !== index)
    flushSync(() => {
      onMove(index, s.to);
    });
}

function listen(grip: HTMLElement, s: Session, row: HTMLElement): void {
  const move = (event: globalThis.PointerEvent) => {
    if (event.pointerId !== s.pointerId) return;
    s.y = event.clientY;
    if (!s.ghost && Math.abs(s.y - s.startY) > LIFT_AFTER) lift(s, row);
  };
  const drop = () => {
    finish(s, true);
  };
  const cancel = () => {
    finish(s, false);
  };
  const escape = (event: globalThis.KeyboardEvent) => {
    if (event.key === "Escape") cancel();
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", drop);
  grip.addEventListener("lostpointercapture", drop);
  grip.addEventListener("pointercancel", cancel);
  addEventListener("keydown", escape);
  s.detach = () => {
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", drop);
    grip.removeEventListener("lostpointercapture", drop);
    grip.removeEventListener("pointercancel", cancel);
    removeEventListener("keydown", escape);
  };
}

export function startSlide(event: PointerEvent<HTMLElement>, target: SlideTarget): void {
  const grip = event.currentTarget;
  const row = grip.closest<HTMLElement>("[data-slide-index]");
  if (event.button !== 0 || !row) return;
  const session: Session = {
    target,
    pointerId: event.pointerId,
    startY: event.clientY,
    y: event.clientY,
    offsetY: event.clientY - row.getBoundingClientRect().top,
    to: target.index,
    rows: [],
    scroller: document.documentElement,
    ghost: null,
    frame: 0,
    done: false,
    detach: () => undefined,
  };
  grip.setPointerCapture(event.pointerId);
  listen(grip, session, row);
}

export function slideByKey(event: KeyboardEvent<HTMLElement>, target: SlideTarget): void {
  const step = STEPS[event.key];
  if (step === undefined) return;
  const rows = rowsAround(event.currentTarget);
  const to = target.index + step;
  event.preventDefault();
  if (to < 0 || to >= rows.length) return;
  flushSync(() => {
    target.onMove(target.index, to);
  });
  rows[to]?.querySelector<HTMLElement>("[data-slide-grip]")?.focus();
}
