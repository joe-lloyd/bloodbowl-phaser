export function Badge({ count, label }: { count: number; label: string }) {
  if (count === 0) return null;
  return (
    <span className="mn-badge" aria-label={`${String(count)} ${label}`}>
      {count}
    </span>
  );
}
