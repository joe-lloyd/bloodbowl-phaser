export type TypedField = HTMLInputElement | HTMLTextAreaElement;

const TYPED = new Set(["text", "search", "email", "password", "url", "tel", "number"]);

export function typedField(control: HTMLElement): TypedField | null {
  if (control instanceof HTMLTextAreaElement) return control;
  return control instanceof HTMLInputElement && TYPED.has(control.type) ? control : null;
}

export function announce(control: HTMLElement): void {
  control.dispatchEvent(new Event("input", { bubbles: true }));
  control.dispatchEvent(new Event("change", { bubbles: true }));
}

export function setValue(field: TypedField, value: string): void {
  const { prototype } = field instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement;
  Reflect.set(prototype, "value", value, field);
  announce(field);
}

export function write(field: TypedField, text: string): string {
  setValue(field, field.maxLength < 0 ? text : text.slice(0, field.maxLength));
  return field.value;
}

export function nameOf(field: TypedField | HTMLSelectElement): string {
  const hint = field instanceof HTMLSelectElement ? "" : field.placeholder;
  const label = field.ariaLabel ?? field.labels?.[0]?.firstChild?.textContent ?? hint;
  return label.trim();
}

export function pickOption(select: HTMLSelectElement, index: number): void {
  select.selectedIndex = index;
  announce(select);
}

export const startsWord = (field: TypedField, text: string): boolean =>
  field.type === "text" && (text === "" || text.endsWith(" "));

const HUE_STEP = 15;

function hueOf([r, g, b]: readonly [number, number, number]): number {
  const most = Math.max(r, g, b);
  const spread = most - Math.min(r, g, b);
  if (spread === 0) return 0;
  if (most === r) return (((g - b) / spread + 6) % 6) * 60;
  if (most === g) return ((b - r) / spread + 2) * 60;
  return ((r - g) / spread + 4) * 60;
}

const hexAt = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);

export function turnHue(hex: string, by: 1 | -1): string {
  const hue = hueOf([hexAt(hex, 1), hexAt(hex, 3), hexAt(hex, 5)]);
  const turned = (Math.round(hue / HUE_STEP) * HUE_STEP + by * HUE_STEP + 360) % 360;
  const channel = (offset: number) => {
    const k = (offset + turned / 60) % 6;
    const share = 1 - Math.max(0, Math.min(1, k, 4 - k));
    return Math.round(45 + share * 165).toString(16).padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

export function caretToEnd(field: HTMLElement): void {
  const typed = typedField(field);
  if (typed && typed.selectionStart !== null)
    typed.setSelectionRange(typed.value.length, typed.value.length);
}
