import { asyncMap } from './asyncMap';
import { hasSafeJsonStructure, parseBoundedJson } from './jsonBoundary';
import { createScenarioInitialState } from './maps';
import { applyGameCommand, isCampaignAttemptId as validMatchId, isGameCommand, withinInteractiveMatchBudget, type GameCommand } from './session';
import { isGameOver, type GameResult, type GameState, type PlayerId, type Position } from './types';

export const ASYNC_KEY = 'ministr.async.v1';
export const ASYNC_MAX_BYTES = 1_000_000;
const maxCommands = 100_000;
export const ASYNC_REVISION = { schemaVersion: 1, mapId: 'skirmish', mapRevision: 1, ruleVersion: 17 } as const;
const opening: GameState = { ...createScenarioInitialState(asyncMap), ruleVersion: ASYNC_REVISION.ruleVersion };

export interface AsyncMatch {
  matchId: string;
  side: PlayerId;
  turns: GameCommand[][];
  draft: GameCommand[];
  /** Always derived by the local game engine. Never accepted from a file. */
  state: GameState;
}

const fail = (error: string) => ({ ok: false as const, error });
const isSide = (v: unknown): v is PlayerId => v === 'red' || v === 'blue';
export const senderFor = (sequence: number): PlayerId => (sequence % 2 === 1 ? 'red' : 'blue');

export function phase(match: AsyncMatch): 'play' | 'wait' | 'finished' {
  return isGameOver(match.state) ? 'finished' : match.side === match.state.activePlayer ? 'play' : 'wait';
}
export function createAsyncMatch(matchId: string, side: PlayerId): GameResult<AsyncMatch> {
  if (!validMatchId(matchId)) return fail('id');
  if (!isSide(side)) return fail('invalid');
  return { ok: true, value: { matchId, side, turns: [], draft: [], state: structuredClone(opening) } };
}

function localRecord(matchId: string, side: PlayerId, turns: GameCommand[][], draft: GameCommand[]) {
  return { format: 'ministr-async', ...ASYNC_REVISION, matchId, side, turns, draft };
}
function transfer(matchId: string, turns: GameCommand[][]) {
  return { format: 'ministr-turn', ...ASYNC_REVISION, matchId, sequence: turns.length, sender: senderFor(turns.length), turns };
}
export function serializeAsyncMatch({ matchId, side, turns, draft }: AsyncMatch): string {
  return JSON.stringify(localRecord(matchId, side, turns, draft));
}

export function exportTurn({ matchId, side, turns }: AsyncMatch): GameResult<string> {
  if (!turns.length || senderFor(turns.length) !== side) return fail('phase');
  return { ok: true, value: JSON.stringify(transfer(matchId, turns)) };
}

// Each command must pass the legacy decoder *and* this protocol's closed shape.
// The older decoder intentionally permits extra keys in several commands.
const fields: Record<GameCommand['type'], string[]> = {
  logistics: ['unitId', 'order'],
  repairReserve: ['amount'],
  recon: ['center'],
  move: ['unitId', 'destination'],
  bridge: ['unitId', 'destination'],
  destroyBridge: ['unitId', 'destination'],
  wait: ['unitId'],
  fortify: ['unitId'],
  evacuate: ['unitId'],
  capture: ['unitId'],
  dive: ['unitId'],
  attack: ['unitId', 'targetId', 'weaponSlot'],
  ambush: ['unitId', 'weaponSlot'],
  merge: ['unitId', 'targetId'],
  produce: ['factory', 'kind'],
  embark: ['unitId', 'transportId'],
  disembark: ['transportId', 'destination'],
  embarkCargo: ['transportId', 'unitIds'],
  deployCargo: ['transportId', 'deployments'],
  endTurn: [],
};
const validUnitId = (id: string) => /^(?:[rb][1-3]|u[1-9]\d{0,5})$/.test(id);
const inBounds = ({ x, y }: Position) => x >= 0 && x < opening.board.width && y >= 0 && y < opening.board.height;
const validPosition = (p: Position) => Object.keys(p).length === 2 && inBounds(p);
function validCommand(c: unknown): c is GameCommand {
  if (!isGameCommand(c) || Object.keys(c).some((key) => key !== 'type' && !fields[c.type].includes(key))) return false;
  if ('unitId' in c && !validUnitId(c.unitId)) return false;
  if ('targetId' in c && !validUnitId(c.targetId)) return false;
  if ('transportId' in c && !validUnitId(c.transportId)) return false;
  if ('destination' in c && !validPosition(c.destination)) return false;
  switch (c.type) {
    case 'recon':
      return validPosition(c.center);
    case 'produce':
      return validPosition(c.factory);
    case 'embarkCargo':
      return c.unitIds.every(validUnitId);
    case 'deployCargo':
      return c.deployments.every((d) => validUnitId(d.unitId) && validPosition(d.destination));
    default:
      return true;
  }
}
const isCommands = (v: unknown): v is GameCommand[] => Array.isArray(v) && v.every(validCommand);
function decode(raw: string, kind: 'ministr-turn' | 'ministr-async') {
  if (raw.length > ASYNC_MAX_BYTES || new TextEncoder().encode(raw).length > ASYNC_MAX_BYTES) return fail('limit');
  const parsed = parseBoundedJson(raw, ASYNC_MAX_BYTES);
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) return fail('invalid');
  const data = parsed.value as Record<string, unknown>;
  const meta = kind === 'ministr-turn' ? ['sender', 'sequence'] : ['side', 'draft'];
  const keys = ['format', 'matchId', 'turns', ...Object.keys(ASYNC_REVISION), ...meta];
  if (data.format !== kind || Object.keys(data).length !== keys.length || keys.some((k) => !Object.hasOwn(data, k))) return fail('invalid');
  if (Object.entries(ASYNC_REVISION).some(([key, v]) => data[key] !== v)) return fail('version');
  const { turns, matchId } = data;
  if (!validMatchId(matchId)) return fail('id');
  if (!Array.isArray(turns) || !turns.every(isCommands) || turns.some((turn) => !turn.length)) return fail('invalid');
  return { ok: true as const, data, matchId, turns };
}

function step(state: GameState, commands: GameCommand[]): GameResult {
  const actor = state.activePlayer;
  for (const command of commands) {
    if (isGameOver(state) || state.activePlayer !== actor) return fail('boundary');
    const next = applyGameCommand(state, command);
    if (!next.ok) return fail('illegal');
    state = next.value;
  }
  return { ok: true, value: state };
}

function count(turns: GameCommand[][], draft: GameCommand[]) {
  return turns.reduce((n, t) => n + t.length, draft.length);
}
function fits(value: object) {
  // All strings in a validated record are fixed ASCII tokens or bounded ASCII IDs.
  return JSON.stringify(value).length <= ASYNC_MAX_BYTES && hasSafeJsonStructure(value);
}

/** A draft must leave enough space to end this turn and send it. */
function checked(match: AsyncMatch): GameResult<AsyncMatch> {
  const { matchId, side, turns, draft, state } = match;
  const reserve = draft.length > 0;
  const n = count(turns, draft) + (reserve ? 1 : 0);
  if (n > maxCommands || !withinInteractiveMatchBudget(opening, state, n)) return fail('limit');
  if (!fits(localRecord(matchId, side, turns, draft))) return fail('limit');
  const sealed: GameCommand[][] = reserve ? [...turns, [...draft, { type: 'endTurn' }]] : turns;
  if (reserve && !fits(localRecord(matchId, side, sealed, []))) return fail('limit');
  if (sealed.length && !fits(transfer(matchId, sealed))) return fail('limit');
  return { ok: true, value: match };
}

/** Every completed array ends on exactly one handover or the decisive order. */
function rebuild(matchId: string, side: PlayerId, turns: GameCommand[][], draft: GameCommand[]): GameResult<AsyncMatch> {
  const n = count(turns, draft);
  if (n > maxCommands || !withinInteractiveMatchBudget(opening, opening, n)) return fail('limit');
  let state = structuredClone(opening);
  for (const commands of turns) {
    const actor = state.activePlayer;
    const next = step(state, commands);
    if (!next.ok) return next;
    state = next.value;
    if (!isGameOver(state) && state.activePlayer === actor) return fail('boundary');
  }
  if (draft.length) {
    if (isGameOver(state) || state.activePlayer !== side) return fail('phase');
    const next = step(state, draft);
    if (!next.ok) return next;
    state = next.value;
    if (isGameOver(state) || state.activePlayer !== side) return fail('boundary');
  }
  return checked({ matchId, side, turns, draft, state });
}

export function parseAsyncMatch(raw: string): GameResult<AsyncMatch> {
  const result = decode(raw, 'ministr-async');
  if (!result.ok) return result;
  const { side, draft } = result.data;
  if (!isSide(side) || !isCommands(draft)) return fail('invalid');
  return rebuild(result.matchId, side, result.turns, draft);
}

export function advanceAsyncMatch(match: AsyncMatch, commands: GameCommand[]): GameResult<AsyncMatch> {
  if (phase(match) !== 'play') return fail('phase');
  if (!isCommands(commands) || !commands.length) return fail('invalid');
  if (count(match.turns, match.draft) + commands.length > maxCommands) return fail('limit');
  // Keep the journal independent of mutable board selections passed by the UI.
  const orders = structuredClone(commands);
  const next = step(match.state, orders);
  if (!next.ok) return next;
  const state = next.value;
  const draft = [...match.draft, ...orders];
  const complete = isGameOver(state) || state.activePlayer !== match.side;
  return checked({ ...match, state, turns: complete ? [...match.turns, draft] : match.turns, draft: complete ? [] : draft });
}

// Compare JSON values after validation. Arrays preserve order, object keys need not.
function canonical(turn: GameCommand[]) {
  return JSON.stringify(turn, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : value,
  );
}
export function receiveTurn(match: AsyncMatch, raw: string): GameResult<AsyncMatch> {
  const decoded = decode(raw, 'ministr-turn');
  if (!decoded.ok) return decoded;
  const { turns, data, matchId } = decoded;
  if (matchId !== match.matchId) return fail('wrong-match');
  if (!turns.length || data.sequence !== turns.length) return fail('sequence');
  if (data.sender === match.side || data.sender !== senderFor(turns.length)) return fail('sender');
  for (let i = 0; i < Math.min(turns.length, match.turns.length); i++) {
    if (canonical(turns[i]!) !== canonical(match.turns[i]!)) return fail('fork');
  }
  if (turns.length <= match.turns.length) return fail('duplicate');
  if (turns.length !== match.turns.length + 1) return fail('sequence');
  if (phase(match) !== 'wait') return fail('phase');
  return rebuild(matchId, match.side, turns, []);
}
