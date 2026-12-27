export interface BoardTheme {
  name: string;
  light: string;
  dark: string;
}

export const BOARD_THEMES = {
  green: { name: "Tournament green", light: "#ebecd0", dark: "#739552" },
  wood: { name: "Walnut", light: "#f0d9b5", dark: "#b58863" },
  blue: { name: "Club blue", light: "#eae9d2", dark: "#4b7399" },
  slate: { name: "Slate", light: "#d9d7d0", dark: "#7d7a74" },
} as const satisfies Record<string, BoardTheme>;

export type BoardThemeId = keyof typeof BOARD_THEMES;

export const DRAW_COLORS = [
  { name: "Orange", value: "#f0a31c" },
  { name: "Green", value: "#4f9a2f" },
  { name: "Red", value: "#e0402f" },
  { name: "Blue", value: "#3c8fd0" },
] as const;

export const LAST_MOVE_COLOR = "rgba(255, 238, 40, 0.5)";
export const CHECK_COLOR = "rgba(225, 45, 30, 0.75)";
