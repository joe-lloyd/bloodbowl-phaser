function RerollMark({ skill }: { skill: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-label={`${skill} re-roll`}
      className="inline-block h-[1.05em] w-[1.05em] align-[-0.15em] text-hud-good"
    >
      <path
        d="M18.71 8.87 A7.4 7.4 0 1 1 12.9 4.66"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
      />
      <path d="M17.2 5.73 L13.49 1.01 L11.63 7.97 Z" fill="currentColor" />
    </svg>
  );
}

export function RollTarget({
  name,
  target,
  reroll,
}: {
  name: string;
  target: number;
  reroll: string | null;
}) {
  return (
    <span className="whitespace-nowrap">
      {name} {target}
      {reroll === null ? "+" : <RerollMark skill={reroll} />}
    </span>
  );
}
