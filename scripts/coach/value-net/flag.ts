export function flag(
  args: readonly string[],
  name: string,
  fallback: string
): string {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? fallback : (args[at + 1] ?? fallback);
}
