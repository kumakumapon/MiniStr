import { asyncMaps } from './asyncMap';
import { hasSafeJsonStructure, parseBoundedJson } from './jsonBoundary';
import { createScenarioInitialState } from './maps';
import { prunePlans, validPlans, type ArmyPlanRecord } from './planRecord';
import { applyGameCommand, isCampaignAttemptId as validMatchId, isGameCommand, withinInteractiveMatchBudget, type GameCommand } from './session';
import { isGameOver, type GameResult, type GameState, type PlayerId, type Position } from './types';

export const ASYNC_KEY = 'ministr.async.v1';
export const ASYNC_KEYS = [ASYNC_KEY, 'ministr.async.v1.2', 'ministr.async.v1.3'] as const;
export type AsyncKey = (typeof ASYNC_KEYS)[number];
export const isAsyncKey = (key: string): key is AsyncKey => ASYNC_KEYS.some((slot) => slot === key);
export const ASYNC_MAX_BYTES = 1_000_000;
const maxCommands = 100_000;
export const ASYNC_REVISION = { schemaVersion: 1, mapId: 'skirmish', mapRevision: 1, ruleVersion: 17 } as const;
const openings = new Map<string, GameState>();
for (const map of asyncMaps) openings.set(map.id, { ...createScenarioInitialState(map), ruleVersion: ASYNC_REVISION.ruleVersion });

export interface AsyncMatch {
  matchId: string;
  mapId: string;
  side: PlayerId;
  turns: GameCommand[][];
  draft: GameCommand[];
  /** Local seat only. Never copy to transfer() or the opponent’s history. */
  plans?: ArmyPlanRecord[];
  /** Always derived by the local game engine. Never accepted from a file. */
  state: GameState;
}

const fail = (error: string) => ({ ok: false as const, error });
const isSide = (v: unknown): v is PlayerId => v === 'red' || v === 'blue';
export const senderFor = (sequence: number): PlayerId => (sequence % 2 === 1 ? 'red' : 'blue');

export function phase(match: AsyncMatch): 'play' | 'wait' | 'finished' {
  return isGameOver(match.state) ? 'finished' : match.side === match.state.activePlayer ? 'play' : 'wait';
}
export function createAsyncMatch(matchId: string, side: PlayerId, mapId: string = ASYNC_REVISION.mapId): GameResult<AsyncMatch> {
  const opening = openings.get(mapId);
  if (!opening) return fail('version');
  if (!validMatchId(matchId)) return fail('id');
  if (!isSide(side)) return fail('invalid');
  return { ok: true, value: { matchId, mapId, side, turns: [], draft: [], state: structuredClone(opening) } };
}

/** Read only enough for labels and duplicate-ID checks. Selecting a slot always replays the entire journal. */
export function asyncSlotLabel(raw: string | null) {
  if (!raw) return;
  const parsed = parseBoundedJson(raw, ASYNC_MAX_BYTES);
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object') return;
  const { format, mapId, side, matchId } = parsed.value as Record<string, unknown>;
  if (format !== 'ministr-async' || typeof mapId !== 'string' || !openings.has(mapId) || !isSide(side) || !validMatchId(matchId)) return;
  const { turns, draft } = parsed.value as Record<string, unknown>;
  return { mapId, side, matchId, turns: Array.isArray(turns) ? turns.length : 0, draft: Array.isArray(draft) ? draft.length : 0 };
}

function localRecord(mapId: string, matchId: string, side: PlayerId, turns: GameCommand[][], draft: GameCommand[], plans?: ArmyPlanRecord[]) {
  return { format: 'ministr-async', ...ASYNC_REVISION, mapId, matchId, side, turns, draft, ...(plans?.length ? { plans } : {}) };
}
function transfer(mapId: string, matchId: string, turns: GameCommand[][]) {
  return { format: 'ministr-turn', ...ASYNC_REVISION, mapId, matchId, sequence: turns.length, sender: senderFor(turns.length), turns };
}
export function serializeAsyncMatch({ matchId, mapId, side, turns, draft, plans }: AsyncMatch): string {
  return JSON.stringify(localRecord(mapId, matchId, side, turns, draft, plans));
}

export function exportTurn({ matchId, mapId, side, turns }: AsyncMatch): GameResult<string> {
  if (!turns.length || senderFor(turns.length) !== side) return fail('phase');
  return { ok: true, value: JSON.stringify(transfer(mapId, matchId, turns)) };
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
function commandListFor(opening: GameState) {
  const ids = new Set(opening.units.map((unit) => unit.id));
  const validUnitId = (id: string) => ids.has(id) || /^u[1-9]\d{0,5}$/.test(id);
  const { width, height } = opening.board;
  const validPosition = (p: Position) => Object.keys(p).length === 2 && p.x >= 0 && p.x < width && p.y >= 0 && p.y < height;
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
  return (v: unknown): v is GameCommand[] => Array.isArray(v) && v.every(validCommand);
}

function decode(raw: string, kind: 'ministr-turn' | 'ministr-async') {
  if (raw.length > ASYNC_MAX_BYTES || new TextEncoder().encode(raw).length > ASYNC_MAX_BYTES) return fail('limit');
  const parsed = parseBoundedJson(raw, ASYNC_MAX_BYTES);
  if (!parsed.ok || !parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) return fail('invalid');
  const data = parsed.value as Record<string, unknown>;
  const meta = kind === 'ministr-turn' ? ['sender', 'sequence'] : ['side', 'draft'];
  if (kind === 'ministr-async' && Object.hasOwn(data, 'plans')) meta.push('plans');
  const keys = ['format', 'matchId', 'turns', ...Object.keys(ASYNC_REVISION), ...meta];
  if (data.format !== kind || Object.keys(data).length !== keys.length || keys.some((k) => !Object.hasOwn(data, k))) return fail('invalid');
  const { turns, matchId, mapId } = data;
  if (typeof mapId !== 'string' || Object.entries(ASYNC_REVISION).some(([key, v]) => key !== 'mapId' && data[key] !== v)) return fail('version');
  const opening = openings.get(mapId);
  if (!opening) return fail('version');
  const isCommands = commandListFor(opening);
  if (!validMatchId(matchId)) return fail('id');
  if (!Array.isArray(turns) || !turns.every(isCommands) || turns.some((turn) => !turn.length)) return fail('invalid');
  return { ok: true as const, data, matchId, mapId, turns, isCommands };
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
  // The local record can contain non-ASCII names. The wire budget remains independent.
  return new TextEncoder().encode(JSON.stringify(value)).byteLength <= ASYNC_MAX_BYTES && hasSafeJsonStructure(value);
}

/** A draft must leave enough space to end this turn and send it. */
function checked(match: AsyncMatch): GameResult<AsyncMatch> {
  const { matchId, mapId, side, turns, draft, state, plans } = match;
  const opening = openings.get(mapId)!;
  const reserve = draft.length > 0;
  const n = count(turns, draft) + (reserve ? 1 : 0);
  if (n > maxCommands || !withinInteractiveMatchBudget(opening, state, n)) return fail('limit');
  if (!fits(localRecord(mapId, matchId, side, turns, draft, plans))) return fail('limit');
  const sealed: GameCommand[][] = reserve ? [...turns, [...draft, { type: 'endTurn' }]] : turns;
  if (reserve && !fits(localRecord(mapId, matchId, side, sealed, [], plans))) return fail('limit');
  if (sealed.length && !fits(transfer(mapId, matchId, sealed))) return fail('limit');
  return { ok: true, value: match };
}

/** Every completed array ends on exactly one handover or the decisive order. */
function rebuild(mapId: string, matchId: string, side: PlayerId, turns: GameCommand[][], draft: GameCommand[]): GameResult<AsyncMatch> {
  const opening = openings.get(mapId)!;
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
  return checked({ matchId, mapId, side, turns, draft, state });
}

export function parseAsyncMatch(raw: string): GameResult<AsyncMatch> {
  const result = decode(raw, 'ministr-async');
  if (!result.ok) return result;
  const { side, draft } = result.data;
  if (!isSide(side) || !result.isCommands(draft)) return fail('invalid');
  const rebuilt = rebuild(result.mapId, result.matchId, side, result.turns, draft);
  if (!rebuilt.ok || result.data.plans === undefined) return rebuilt;
  return withPlans(rebuilt.value, result.data.plans);
}

function withPlans(match: AsyncMatch, plans: unknown): GameResult<AsyncMatch> {
  if (!validPlans(plans, match.state, [match.side])) return fail('invalid');
  const updated = { ...match };
  if (plans.length) updated.plans = structuredClone(plans);
  else delete updated.plans;
  return checked(updated);
}

export function saveAsyncPlans(match: AsyncMatch, plans: ArmyPlanRecord[]): GameResult<AsyncMatch> {
  if (phase(match) !== 'play') return fail('phase');
  return withPlans(match, plans);
}

export function advanceAsyncMatch(match: AsyncMatch, commands: GameCommand[], plans = match.plans): GameResult<AsyncMatch> {
  if (phase(match) !== 'play') return fail('phase');
  const opening = openings.get(match.mapId);
  if (!opening) return fail('version');
  if (plans !== undefined && !validPlans(plans, match.state, [match.side])) return fail('invalid');
  if (!commandListFor(opening)(commands) || !commands.length) return fail('invalid');
  if (count(match.turns, match.draft) + commands.length > maxCommands) return fail('limit');
  // Keep the journal independent of mutable board selections passed by the UI.
  const orders = structuredClone(commands);
  const next = step(match.state, orders);
  if (!next.ok) return next;
  const state = next.value;
  const draft = [...match.draft, ...orders];
  const complete = isGameOver(state) || state.activePlayer !== match.side;
  const updated = { ...match, state, turns: complete ? [...match.turns, draft] : match.turns, draft: complete ? [] : draft };
  return plans === undefined ? checked(updated) : withPlans(updated, prunePlans(plans, state));
}

// Compare JSON values after validation. Arrays preserve order, object keys need not.
function canonical(turn: GameCommand[]) {
  return JSON.stringify(turn, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : value,
  );
}
export function receiveTurn(match: AsyncMatch, raw: string): GameResult<AsyncMatch> & { droppedPlans?: true } {
  const decoded = decode(raw, 'ministr-turn');
  if (!decoded.ok) return decoded;
  const { turns, data, matchId } = decoded;
  if (matchId !== match.matchId) return fail('wrong-match');
  if (decoded.mapId !== match.mapId) return fail('wrong-map');
  if (!turns.length || data.sequence !== turns.length) return fail('sequence');
  if (data.sender === match.side || data.sender !== senderFor(turns.length)) return fail('sender');
  for (let i = 0; i < Math.min(turns.length, match.turns.length); i++) {
    if (canonical(turns[i]!) !== canonical(match.turns[i]!)) return fail('fork');
  }
  if (turns.length <= match.turns.length) return fail('duplicate');
  if (turns.length !== match.turns.length + 1) return fail('sequence');
  if (phase(match) !== 'wait') return fail('phase');
  const rebuilt = rebuild(match.mapId, matchId, match.side, turns, []);
  if (!rebuilt.ok || !match.plans?.length) return rebuilt;
  const retained = withPlans(rebuilt.value, prunePlans(match.plans, rebuilt.value.state));
  // The sender cannot budget for private annotations. Offer a confirmed import
  // without them if the verified orders alone fit but the combined slot does not.
  if (!retained.ok && retained.error === 'limit') return { ...rebuilt, droppedPlans: true };
  return retained;
}
