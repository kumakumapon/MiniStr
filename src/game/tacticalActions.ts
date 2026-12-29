import { groundUnit, tacticalEnabled } from './tactics';
import { isDeployedUnit, isGameOver, type GameResult, type GameState, type Unit } from './types';
import { weaponAmmo, weaponsForUnit } from './weapons';
import type { WeaponSlot } from './units';

export function prepareAmbush(state: GameState, unitId: string, slot: WeaponSlot = 0): GameResult {
  if (isGameOver(state) || !tacticalEnabled(state, 'ambush')) return { ok: false, error: 'Ambush is not available' };
  const units = ambushInRoster(state.units, unitId, state.activePlayer, slot, state.ruleVersion);
  return units.ok ? { ok: true, value: { ...state, units: units.value } } : units;
}

// Ambush changes only the acting unit. Callers check the turn and tactical rules.
// Only ground units qualify, so the naval sonar loadout cannot affect this choice.
export function ambushInRoster<T extends Omit<Unit, 'owner'> & { owner: string }>(
  units: readonly T[],
  unitId: string,
  actor: T['owner'],
  slot: WeaponSlot,
  ruleVersion: GameState['ruleVersion'],
): GameResult<T[]> {
  const unit = units.find((u) => u.id === unitId);
  if (!unit || unit.position === undefined || unit.embarkedIn !== undefined || unit.owner !== actor || unit.hasMoved || unit.hasActed || !groundUnit(unit))
    return { ok: false, error: 'Ambush is not available' };
  const weapon = weaponsForUnit(unit.kind, { ruleVersion })[slot];
  if (!weapon || weapon.indirect || weapon.range[0] > 1 || weaponAmmo(unit, slot) <= 0) return { ok: false, error: 'A loaded direct weapon is required' };
  return { ok: true, value: units.map((u) => (u.id === unit.id ? { ...u, ambush: slot, hasMoved: true, hasActed: true } : u)) };
}

export function toggleDive(state: GameState, unitId: string): GameResult {
  const unit = state.units.find((u) => u.id === unitId);
  if (
    isGameOver(state) ||
    !tacticalEnabled(state, 'submarines') ||
    !unit ||
    !isDeployedUnit(unit) ||
    unit.kind !== 'submarine' ||
    unit.owner !== state.activePlayer ||
    unit.hasMoved ||
    unit.hasActed
  )
    return { ok: false, error: 'Dive action is not available' };
  if (!unit.submerged && state.board.terrain[unit.position.y]![unit.position.x]!.kind !== 'sea') return { ok: false, error: 'Submarines dive in open sea' };
  return { ok: true, value: { ...state, units: state.units.map((u) => (u.id === unit.id ? { ...u, submerged: !u.submerged, diveTurns: 0, hasMoved: true, hasActed: true } : u)) } };
}
