const paths = {
  back: "M20 12H4m8-8-8 8 8 8",
  edit: "m4 15 12-12 5 5L9 20l-6 1zM14 5l5 5M4 15l5 5",
  save: "M5 3h14v18l-7-5-7 5zM9 8h6",
  settings: "M3 6h9m4 0h5M3 12h3m4 0h11M3 18h11m4 0h3M12 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
  tick: "m4 12 5 5L20 6",
  cross: "M6 6l12 12M6 18 18 6",
  plus: "M4 12h16M12 4v16",
  minus: "M4 12h16",
  map: "m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15",
  right: "M4 12h16M13 5l7 7-7 7",
  crown: "m2 6 5 4 5-7 5 7 5-4-3 11H5zM6 21h12",
  shirt: "m8 3-6 4 3 5 2-1v10h10V11l2 1 3-5-6-4a4 4 0 0 1-8 0z",
  flag: "M5 22V3c6-4 8 5 15 1v10c-6 4-10-5-15-1",
  anchor: "M12 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6v13M7 11h10M2 14c2 9 18 9 20 0M2 18v-4l4 1m12 0 4-1v4",
  heal: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  sun: "M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0",
};

export function WardIcon({ name }: { name: keyof typeof paths }) {
  return <svg className="ward-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"><path d={paths[name]} /></svg>;
}
