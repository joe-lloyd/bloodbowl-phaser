function askedFor(address: string): string | null {
  return new URL(address, location.href).searchParams.get("engine");
}

export function usesRustEngine(): boolean {
  if (import.meta.env.PROD) return true;
  const [opened] = performance.getEntriesByType("navigation");
  const engine = askedFor(location.href) ?? askedFor(opened?.name ?? "");
  return engine !== "phaser";
}
