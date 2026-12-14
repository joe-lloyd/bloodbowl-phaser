export const EDITOR_TABS = ["Players", "Hire", "Staff", "Details", "Squads", "Career"] as const;
export type EditorTab = (typeof EDITOR_TABS)[number];
