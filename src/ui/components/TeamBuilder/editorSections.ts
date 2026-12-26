export const EDITOR_SECTIONS = ["Players", "Hire", "Staff", "Details", "Logo", "Squads", "Career"] as const;
export type EditorSection = (typeof EDITOR_SECTIONS)[number];
