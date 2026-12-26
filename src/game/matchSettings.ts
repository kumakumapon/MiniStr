// Persisted selector values shared by the title, briefing and favorites.
export const BOARD_ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export const COMMAND_SPEEDS = [0.5, 1, 2, 4] as const;
export type CommandSpeed = (typeof COMMAND_SPEEDS)[number];
export type MatchMode = 'cpu' | 'hotseat' | 'spectate';
export interface MatchPresentation {
  speed: CommandSpeed;
  zoom: 'auto' | number;
}
