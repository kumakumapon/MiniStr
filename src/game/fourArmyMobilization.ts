import type { FourArmyMap, FourArmyState } from './fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { inFourArmyStartZone } from './fourArmySetup';
import type { ExpandedBattle } from './smallBattle';

export interface FourArmyReservation {
  army: FourArmyId;
  round: number;
}

export interface FourArmyMobilization {
  arrived: Partial<Record<FourArmyId, number>>;
  cancelled: FourArmyId[];
  surrender: FourArmyId[];
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const validArmy = (v: unknown): v is FourArmyId => FOUR_ARMY_IDS.includes(v as FourArmyId);
const uniqueArmies = (v: unknown): v is FourArmyId[] => Array.isArray(v) && v.length <= 4 && v.every(validArmy) && new Set(v).size === v.length;

export function validFourArmyReservations(match: ExpandedBattle): boolean {
  const reservations = match.reservations;
  if (!Array.isArray(reservations) || reservations.length > match.participants.length - 2) return false;
  let index = -1;
  for (const choice of reservations) {
    if (!record(choice) || Object.keys(choice).length !== 2 || !validArmy(choice.army) || !Object.hasOwn(choice, 'round')) return false;
    const next = match.initialOrder.indexOf(choice.army);
    if (next <= index || !Number.isInteger(choice.round) || (choice.round as number) < 2 || (choice.round as number) > (match.roundLimit ?? 100)) return false;
    index = next;
  }
  const opening = match.participants.filter((army) => !reservations.some((r) => r.army === army));
  return new Set(opening.map((army) => match.teams[army])).size >= 2;
}

export function fourArmyUnentered(state: Pick<FourArmyState, 'match' | 'arrivedAt' | 'mobilization'>): FourArmyId[] {
  if (state.match?.version === 4) return state.match.reservations!.filter(({ army }) => state.mobilization?.arrived[army] === undefined).map(({ army }) => army);
  return state.match?.version === 3 && state.match.arrival && state.arrivedAt === undefined ? [state.match.arrival.army] : [];
}

export function waitingFourArmyReservations(state: Pick<FourArmyState, 'match' | 'arrivedAt' | 'mobilization'>): FourArmyId[] {
  return fourArmyUnentered(state).filter((army) => !state.mobilization?.cancelled.includes(army));
}

export function validFourArmyMobilization(state: Pick<FourArmyState, 'match' | 'round' | 'alive' | 'mobilization'>): boolean {
  if (state.match?.version !== 4) return !Object.hasOwn(state, 'mobilization');
  const progress = state.mobilization;
  return (
    record(progress) &&
    Object.keys(progress).length === 3 &&
    record(progress.arrived) &&
    uniqueArmies(progress.cancelled) &&
    uniqueArmies(progress.surrender) &&
    progress.surrender.every((army) => state.alive.includes(army)) &&
    Object.keys(progress.arrived).every((army) => validArmy(army) && state.match?.version === 4 && state.match.reservations!.some((r) => r.army === army)) &&
    progress.cancelled.every((army) => state.match?.version === 4 && state.match.reservations!.some((r) => r.army === army)) &&
    state.match.reservations!.every(({ army, round }) => {
      const arrived = progress.arrived[army];
      return arrived === undefined
        ? !Object.hasOwn(progress.arrived, army) && !state.alive.includes(army) && !state.round.startedArmies.includes(army)
        : Number.isInteger(arrived) && arrived >= round && arrived <= state.round.round && !progress.cancelled.includes(army);
    })
  );
}

export const dueFourArmyReservations = (state: FourArmyState, round: number): FourArmyReservation[] =>
  state.match?.version === 4 ? state.match.reservations!.filter(({ army, round: scheduled }) => scheduled <= round && waitingFourArmyReservations(state).includes(army)) : [];

export function enterFourArmyReservation(state: FourArmyState, opening: FourArmyMap, army: FourArmyId, round: number): FourArmyState {
  const zone = opening.setup!.startZones[army];
  const facilities = opening.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.owner === army ? [{ tile, x, y }] : [])));
  const reserved = (position: { x: number; y: number }) => inFourArmyStartZone(position, zone) || facilities.some(({ x, y }) => x === position.x && y === position.y);
  if (
    state.units.some((unit) => unit.position && reserved(unit.position)) ||
    state.board.terrain.some((row, y) => row.some((tile, x) => tile.owner !== undefined && reserved({ x, y })))
  )
    return state;

  const terrain = state.board.terrain.map((row) => row.slice());
  for (const { tile, x, y } of facilities) terrain[y]![x] = { ...tile };
  const roster = opening.units.filter((unit) => unit.owner === army);
  const ids = new Map(roster.map((unit, index) => [unit.id, `u${state.nextUnitId + index}`]));
  const units = roster.map((unit) => ({ ...unit, id: ids.get(unit.id)!, ...(unit.embarkedIn ? { embarkedIn: ids.get(unit.embarkedIn)! } : {}) }));
  const progress = state.mobilization!;
  return {
    ...state,
    alive: opening.match!.participants.filter((participant) => participant === army || state.alive.includes(participant)),
    mobilization: { ...progress, arrived: { ...progress.arrived, [army]: round } },
    board: { ...state.board, terrain },
    players: { ...state.players, [army]: { ...opening.players[army] } },
    units: [...state.units, ...units],
    nextUnitId: state.nextUnitId + units.length,
  };
}
