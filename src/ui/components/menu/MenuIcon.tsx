const PATHS = {
  play: (
    <>
      <path d="M19.5 4.5c-8.6 0-15 6.4-15 15 8.6 0 15-6.4 15-15z" />
      <path d="M8.6 15.4l6.8-6.8M10 11.6l2.4 2.4M12.4 9.2l2.4 2.4" />
    </>
  ),
  clubs: (
    <>
      <path d="M12 3l8 3v6c0 4.8-3.4 8-8 9-4.6-1-8-4.2-8-9V6z" />
      <path d="M12 8v8M8.5 11.5h7" />
    </>
  ),
  competitions: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" />
      <path d="M12 13v4M8 20h8M9.5 17h5" />
    </>
  ),
  friends: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-6.2 6.5-6.2s6.5 2.6 6.5 6.2" />
      <path d="M15.5 4.7a3.5 3.5 0 0 1 0 6.6M17.8 14.3c2.2.8 3.7 3 3.7 5.7" />
    </>
  ),
  join: <path d="M14 4h5v16h-5M10 8l4 4-4 4M4 12h10" />,
} as const;

export type MenuIconName = keyof typeof PATHS;

export function MenuIcon({ name }: { name: MenuIconName }) {
  return (
    <svg className="mn-icon" viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
