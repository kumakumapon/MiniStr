import { tacticalEnabled } from './tactics';
import { isDeployedUnit, CURRENT_RULE_VERSION, BALANCED_RULE_VERSION, NEW_MATCH_UNIT_CEILING, usesDecisionRules, usesFreePlayUnitLimit, type Board, type GameState, type PlayerId, type Position, type TerrainKind, type UnitKind } from './types';
import { unitDefinitions, unitKinds, type ProductionTerrain, type UnitDefinition } from './units';

export const propertyTerrainKinds = ['city', 'factory', 'airport', 'capital', 'port', 'supplyDepot'] as const;
export type PropertyTerrainKind = (typeof propertyTerrainKinds)[number];

const propertyTerrainKindSet = new Set<TerrainKind>(propertyTerrainKinds);

export function isPropertyTerrainKind(kind: TerrainKind): kind is PropertyTerrainKind {
  return propertyTerrainKindSet.has(kind);
}

export const productionRules = ['facility-v2', 'legacy-factory-air'] as const;
export type ProductionRule = (typeof productionRules)[number];
export const productionRuleSet: ReadonlySet<string> = new Set(productionRules);
export const defaultProductionRule: ProductionRule = 'facility-v2';

type ProductionKindsByTerrain = Partial<Record<TerrainKind, readonly UnitKind[]>>;

/**
 * Production is derived from the unit registry so adding a unit updates every
 * production consumer together. `legacy-factory-air` is deliberately additive:
 * JSON written before airports existed keeps aircraft available at factories,
 * while a newly authored airport still works as an air facility.
 */
function buildProductionKindsByTerrain(rule: ProductionRule, ruleVersion: RuleVersion): ProductionKindsByTerrain {
  const byTerrain: Record<ProductionTerrain, UnitKind[]> = { factory: [], airport: [], port: [] };
  for (const kind of unitKinds) if (isUnitKindAvailable(kind, ruleVersion)) byTerrain[unitDefinitions[kind].productionTerrain].push(kind);
  if (rule === 'legacy-factory-air') {
    for (const kind of byTerrain.airport) if (kind !== 'transportHelicopter') byTerrain.factory.push(kind);
  }
  return byTerrain;
}

type RuleVersion = GameState['ruleVersion'];

/** Units introduced by the modern rules are unavailable in classic matches, including old saves. */
export function isUnitKindAvailable(kind: UnitKind, ruleVersion: RuleVersion): boolean {
  const definition: UnitDefinition = unitDefinitions[kind];
  return (definition.modernOnly !== true || ruleVersion !== undefined) && (ruleVersion ?? 0) >= (definition.minimumRuleVersion ?? 0);
}

/** Classic facility-v2 production, kept for callers that predate rule versions. */
export const productionKindsByTerrain: ProductionKindsByTerrain = buildProductionKindsByTerrain(defaultProductionRule, undefined);
const productionTables = new Map<string, ProductionKindsByTerrain>();

/**
 * The single production-availability table shared by commands, the CPU, and
 * the UI. Omitting `ruleVersion` selects the classic unit roster.
 */
export function productionKindsForRule(rule: ProductionRule = defaultProductionRule, ruleVersion?: RuleVersion): ProductionKindsByTerrain {
  const key = `${rule}/${ruleVersion ?? 0}`;
  let table = productionTables.get(key);
  if (!table) { table = buildProductionKindsByTerrain(rule, ruleVersion); productionTables.set(key, table); }
  return table;
}

export const allProducibleUnitKinds: readonly UnitKind[] = unitKinds.filter(kind => unitDefinitions[kind].productionTerrain !== undefined);

export function canProduceUnit(terrain: TerrainKind, unit: UnitKind, rule: ProductionRule = defaultProductionRule, ruleVersion?: RuleVersion): boolean {
  return productionKindsForRule(rule, ruleVersion)[terrain]?.includes(unit) ?? false;
}

export interface ProductionFacility { position: Position; kind: PropertyTerrainKind; kinds: readonly UnitKind[] }

/** Owned production facilities with no deployed unit on them, in stable row-major order. */
export function idleProductionFacilities(state: GameState, player: PlayerId, rule: ProductionRule = defaultProductionRule): ProductionFacility[] {
  const production = productionKindsForRule(rule, state.ruleVersion);
  const facilities: ProductionFacility[] = [];
  for (let y = 0; y < state.board.height; y += 1) {
    for (let x = 0; x < state.board.width; x += 1) {
      const tile = state.board.terrain[y]![x]!;
      if (tile.owner !== player) continue;
      const kinds = production[tile.kind]?.filter(kind => kind !== 'submarine' || tacticalEnabled(state, 'submarines'));
      if (!kinds || kinds.length === 0) continue;
      const occupied = state.units.some(unit => isDeployedUnit(unit) && unit.position.x === x && unit.position.y === y);
      if (occupied) continue;
      facilities.push({ position: { x, y }, kind: tile.kind as PropertyTerrainKind, kinds });
    }
  }
  return facilities;
}

/** Share of the board a side may fill with units under rule version 3. */
export const UNIT_LIMIT_BOARD_SHARE = 0.25;

/**
 * Per-side unit limit under rule version 3 (#119): a quarter of the board, at
 * least ten. Version 4 caps it at 64, and free-play rules cap it at 32.
 * Sea tiles and embarked cargo both count.
 */
export function unitLimit(board: Board, ruleVersion: RuleVersion | undefined = CURRENT_RULE_VERSION): number {
  const scaled = Math.max(10, Math.floor(board.width * board.height * UNIT_LIMIT_BOARD_SHARE));
  if (usesFreePlayUnitLimit({ ruleVersion })) return Math.min(NEW_MATCH_UNIT_CEILING, scaled);
  // Two capped armies stay inside the existing 128-unit interactive budget.
  return (ruleVersion ?? 0) >= BALANCED_RULE_VERSION ? Math.min(64, scaled) : scaled;
}

/** Production counts every friendly unit, including cargo, under the recorded rules. */
export function hasProductionCapacity(state: GameState, player: PlayerId): boolean {
  return !usesDecisionRules(state) || state.units.filter(unit => unit.owner === player).length < unitLimit(state.board, state.ruleVersion);
}

export function validFreePlayUnitCounts(board: Board, units: readonly { owner: PlayerId }[], ruleVersion: RuleVersion): boolean {
  if (!usesFreePlayUnitLimit({ ruleVersion })) return true;
  const limit = unitLimit(board, ruleVersion);
  return units.filter(unit => unit.owner === 'red').length <= limit && units.filter(unit => unit.owner === 'blue').length <= limit;
}

/** Total owned production facilities, regardless of occupancy. */
export function countProductionFacilities(state: GameState, player: PlayerId, rule: ProductionRule = defaultProductionRule): number {
  const production = productionKindsForRule(rule);
  let count = 0;
  for (let y = 0; y < state.board.height; y += 1) {
    for (let x = 0; x < state.board.width; x += 1) {
      const tile = state.board.terrain[y]![x]!;
      if (tile.owner !== player) continue;
      const kinds = production[tile.kind]?.filter(kind => kind !== 'submarine' || tacticalEnabled(state, 'submarines'));
      if (kinds && kinds.length > 0) count += 1;
    }
  }
  return count;
}
