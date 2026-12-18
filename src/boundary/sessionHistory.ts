export function previousEntryPath(): string | null {
  if (!("navigation" in globalThis)) return null;
  const index = navigation.currentEntry?.index ?? 0;
  const url = navigation.entries()[index - 1]?.url;
  return url ? new URL(url).pathname : null;
}
