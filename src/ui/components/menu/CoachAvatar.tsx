export function CoachAvatar({ name }: { name: string }) {
  return (
    <span className="mn-avatar" aria-hidden="true">
      {name.slice(0, 1).toUpperCase() || "?"}
    </span>
  );
}
