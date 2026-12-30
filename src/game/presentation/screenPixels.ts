const MAX_RENDER_SCALE = 2;

function renderScale(devicePixelRatio: number): number {
  return Math.min(Math.max(devicePixelRatio, 1), MAX_RENDER_SCALE);
}

export function deviceRenderScale(): number {
  return renderScale(globalThis.devicePixelRatio || 1);
}

const TEXTURE_STEPS = [0.5, 0.625, 0.75, 0.875, 1] as const;
const PHONE_TYPICAL_ZOOM = 0.6;

export function lookTextureScale(input: { ratio: number; phone: boolean; density: number }): number {
  const wanted = (input.ratio * (input.phone ? PHONE_TYPICAL_ZOOM : 1)) / input.density;
  return TEXTURE_STEPS.find((step) => step >= wanted) ?? 1;
}

export function budgetTextureScale(input: { ceiling: number; bytes: number; budget: number }): number {
  const fit = input.bytes > 0 ? Math.sqrt(input.budget / input.bytes) : 1;
  const steps = TEXTURE_STEPS.filter((step) => step <= Math.min(input.ceiling, fit));
  return steps.at(-1) ?? TEXTURE_STEPS[0];
}
