import type { MatchMode } from '../game/matchSettings';
import type { GameState, PlayerId } from '../game';
import { getLocale } from './locale';

/**
 * 'cpu': the chosen human side against the CPU. 'hotseat': two people share one device.
 * 'spectate': the CPU plays both sides while the person on the device watches.
 */
export type { MatchMode };

export const MATCH_MODES: readonly MatchMode[] = ['cpu', 'hotseat', 'spectate'];

/** Spectating pauses itself every this many turns so a match neither side can finish does not run forever. */
export const SPECTATE_TURN_LIMIT = 100;

/** Reads a mode from untrusted form input; anything unknown is a CPU match. */
export function parseMatchMode(value: string): MatchMode {
  return MATCH_MODES.find(mode => mode === value) ?? 'cpu';
}

export interface MatchContext {
  mode: MatchMode;
  humanPlayer?: PlayerId;
  activePlayer: PlayerId;
  winner?: PlayerId;
  draw?: true;
  replay: boolean;
  cpuInProgress: boolean;
  /** Hotseat only: the next player has not yet taken the device. */
  handoffPending: boolean;
}

/**
 * The side whose view (fog, labels, resources) the screen shows. A spectator
 * follows the side whose turn it is, seeing what that CPU sees.
 */
export function viewerFor(mode: MatchMode, activePlayer: PlayerId, humanPlayer: PlayerId = 'red'): PlayerId {
  return mode === 'cpu' ? humanPlayer : activePlayer;
}

/** Board commands (moves, attacks, production, end turn) for the side on the device. */
export function commandAllowed(context: MatchContext): boolean {
  return context.mode !== 'spectate'
    && !context.replay && context.winner === undefined && !context.draw && !context.handoffPending && !context.cpuInProgress
    && context.activePlayer === viewerFor(context.mode, context.activePlayer, context.humanPlayer);
}

/**
 * Menus and result-screen actions (restart, replays, saves, map choice). They do
 * not depend on whose turn it is, so they stay usable after a CPU wins on its own
 * turn, and are blocked only while a replay, CPU turn, or hotseat handoff runs.
 */
export function menuAllowed(context: MatchContext): boolean {
  return !context.replay && !context.cpuInProgress && !context.handoffPending;
}

/** The CPU plays the opposing side in CPU matches and both sides when spectating, while the match is still running. */
export function cpuShouldRun(context: Pick<MatchContext, 'mode' | 'activePlayer' | 'winner' | 'draw' | 'replay' | 'humanPlayer'>): boolean {
  const cpuSide = context.mode === 'spectate' || (context.mode === 'cpu' && context.activePlayer !== (context.humanPlayer ?? 'red'));
  return cpuSide && context.winner === undefined && !context.draw && !context.replay;
}

/** Only a human-versus-CPU match can fast-forward the opponent's current turn. */
export function cpuSkipAllowed(context: MatchContext): boolean {
  return context.mode === 'cpu' && context.cpuInProgress && !context.handoffPending && cpuShouldRun(context);
}

/**
 * Whether a spectated match should keep chaining CPU turns without the viewer
 * pressing resume. Resuming moves `pauseAtTurn` another limit ahead.
 */
export function spectateContinues(state: Pick<GameState, 'turn' | 'winner' | 'draw'>, pauseAtTurn: number = SPECTATE_TURN_LIMIT): boolean {
  return state.winner === undefined && !state.draw && state.turn < pauseAtTurn;
}

/**
 * The difficulty the CPU plays the given side at. `blue` is the match's usual
 * CPU difficulty; only a spectated red side uses its own setting.
 */
export function cpuDifficultyFor<T>(mode: MatchMode, player: PlayerId, difficulties: { red: T; blue: T }): T {
  return mode === 'spectate' && player === 'red' ? difficulties.red : difficulties.blue;
}

/**
 * Whether the board is drawn without fog. Only a spectator who asked for it gets
 * the whole board: CPU matches, hotseat, and replays always keep their fog, so the
 * setting can never reveal hidden units to a player.
 */
export function showsWholeBoard(mode: MatchMode, wholeBoardRequested: boolean, replay: boolean): boolean {
  return mode === 'spectate' && wholeBoardRequested && !replay;
}

/**
 * Where the header's save button writes. The shared manual slot is what
 * "continue" resumes first, so spectating saves to a named slot instead and
 * never replaces the player's own match there.
 */
export function manualSaveTarget(mode: MatchMode): 'manual' | 'slot' {
  return mode === 'spectate' ? 'slot' : 'manual';
}

/**
 * "Delete match saves" clears the player's manual and auto saves. Spectating
 * never touches them (#139), so it cannot delete them either; named slots stay
 * individually deletable.
 */
export function matchSaveDeletionAllowed(mode: MatchMode): boolean {
  return mode !== 'spectate';
}

/**
 * Autosaves belong to matches a person plays; spectating never overwrites them.
 * Spectated matches are saved only when the viewer asks (manual or slot saves).
 */
export function autosaveAllowed(mode: MatchMode): boolean {
  return mode !== 'spectate';
}

/** After an end turn in a hotseat match, hand the device over unless the match just ended. */
export function handoffAfterEndTurn(mode: MatchMode, next: Pick<GameState, 'winner' | 'draw'>): boolean {
  return mode === 'hotseat' && next.winner === undefined && !next.draw;
}

/**
 * Undo stays a CPU-match convenience. Between two people it would let a player
 * move into fog, see what is there, and take the move back.
 */
export function undoAllowed(mode: MatchMode): boolean {
  return mode === 'cpu';
}

/** How the screen names a side: relative to the player in CPU matches, by colour otherwise. */
export function sideName(mode: MatchMode, player: PlayerId, humanPlayer: PlayerId = 'red'): string {
  if (getLocale() === 'en') return mode === 'cpu' ? player === humanPlayer ? 'Player' : 'CPU' : player === 'red' ? 'Red' : 'Blue';
  if (mode !== 'cpu') return player === 'red' ? '赤軍' : '青軍';
  return player === humanPlayer ? 'プレイヤー' : 'CPU';
}
