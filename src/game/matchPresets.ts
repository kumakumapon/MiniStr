import type { FourArmyCpuSettings } from '../ai/fourArmyCpu';
import type { CpuDifficulty } from '../ai/rules';
import { BOARD_ZOOM_LEVELS, COMMAND_SPEEDS, type MatchPresentation, type MatchMode } from './matchSettings';
import { isArmyPolicy, validArmyPolicies, type ArmyPolicies } from './armyPolicy';
import { supportsAuthoredReservations } from './asymmetricFourSites';
import { armyCountOptions, multiplayerMaps, type ArmyCount, type MultiplayerMap } from './battlefieldFormats';
import { deploymentSlots } from './deployment';
import type { DeploymentPlacements } from './deploymentPositions';
import { isFourArmyControllers, type FourArmyControllers } from './fourArmyControl';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { MANUAL_HANDICAP_GOLD_LIMIT, type HandicapAmount } from './fourArmyHandicap';
import { FOUR_ARMY_UNIT_CEILING, setupSupportsArmyCount, validFourArmySetupVersion, type FourArmySetup } from './fourArmySetup';
import { parseBoundedJson } from './jsonBoundary';
import { maps, operationScenarios } from './maps';
import { supportsAllianceSetup, supportsOpenBattle, type ExpandedBattle } from './smallBattle';
import { tacticalScenario } from './tacticalMaps';
import { isTransportTrial } from './transportTrial';
import { FREE_PLAY_RULE_VERSION, type GameResult, type PlayerId, type TransportTrial, type UnitKind } from './types';

export const MATCH_PRESETS_KEY = 'ministr.matchPresets';
export const MAX_MATCH_PRESETS = 12;

// Only configuration accepted by the two briefing screens. Never persist an opening,
// a session, commands or the contents of a custom map in this catalog.
interface StartSettings {
  presentation?: MatchPresentation;
  transportTrial?: TransportTrial;
  deploymentTrial: boolean;
  tactics: boolean;
}
export interface ClassicPreset extends StartSettings {
  format: 'classic';
  map: string;
  mode: MatchMode;
  human: PlayerId;
  difficulty: CpuDifficulty;
  redDifficulty: CpuDifficulty;
  policies: ArmyPolicies;
  finiteSupplies: boolean;
  choices: Record<PlayerId, UnitKind[]>;
  placements?: DeploymentPlacements;
}
export interface MultiPreset extends StartSettings {
  format: 'multi';
  map: MultiplayerMap;
  count: ArmyCount;
  mode: 'human' | 'spectator' | 'custom';
  participants: FourArmyId[];
  order: FourArmyId[];
  sites: FourArmyId[];
  human: FourArmyId;
  controllers: FourArmyControllers;
  cpu: FourArmyCpuSettings;
  seed: string;
  ending: ExpandedBattle['ending'];
  version: FourArmySetup['version'];
  expanded: boolean;
  open: boolean;
  coordination: boolean;
  teams?: Record<FourArmyId, FourArmyId>;
  handicap: 'none' | 'auto' | 'manual';
  amounts: Partial<Record<FourArmyId, HandicapAmount>>;
  scoring?: 'gains';
  reservations?: Partial<Record<FourArmyId, number>>;
}
export type MatchPreset = ClassicPreset | MultiPreset;
export function matchPresetId(preset: MatchPreset): string {
  return preset.format === 'classic' ? 'classic/' + preset.map : 'multi/' + preset.map + '/' + preset.count;
}

type Fields = Record<string, unknown>;
const record = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (v: Fields, names: string[]) => Object.keys(v).every((key) => names.includes(key));
const int = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const difficulty = (v: unknown) => v === 'easy' || v === 'normal' || v === 'hard';
const army = (v: unknown): v is FourArmyId => FOUR_ARMY_IDS.some((id) => id === v);
const armies = (v: unknown): v is FourArmyId[] => Array.isArray(v) && v.length <= 4 && v.every(army) && new Set(v).size === v.length;
const common = ['format', 'map', 'mode', 'human', 'tactics', 'deploymentTrial', 'transportTrial', 'presentation'];
function validClassic(v: Fields): boolean {
  if (!only(v, [...common, 'difficulty', 'redDifficulty', 'policies', 'finiteSupplies', 'choices', 'placements'])) return false;
  const base = [...maps, ...operationScenarios].find((map) => map.id === v.map);
  if (
    !base ||
    (v.mode !== 'cpu' && v.mode !== 'spectate' && v.mode !== 'hotseat') ||
    (v.human !== 'red' && !(v.human === 'blue' && maps.includes(base))) ||
    !difficulty(v.difficulty) ||
    !difficulty(v.redDifficulty) ||
    !validArmyPolicies(v.policies) ||
    typeof v.finiteSupplies !== 'boolean' ||
    (v.tactics && !v.finiteSupplies) ||
    (v.deploymentTrial && !maps.includes(base))
  )
    return false;
  const scenario = v.tactics ? tacticalScenario(base) : base;
  const { choices, placements } = v;
  if (!record(choices) || !only(choices, ['red', 'blue']) || !!scenario.tacticalOptions !== v.tactics) return false;
  if (placements !== undefined && (v.map !== 'canyon' || !record(placements) || !only(placements, ['red', 'blue']))) return false;
  for (const player of ['red', 'blue'] as const) {
    const slots = deploymentSlots(scenario, player, FREE_PLAY_RULE_VERSION);
    const kinds = choices[player];
    if (!Array.isArray(kinds) || kinds.length !== slots.length || slots.some((slot, i) => !slot.choices.includes(kinds[i]))) return false;
    if (placements) {
      const list = placements[player];
      if (
        !Array.isArray(list) ||
        list.length !== slots.length ||
        !list.every((p) => record(p) && only(p, ['x', 'y']) && int(p.x, 0, scenario.board.width - 1) && int(p.y, 0, scenario.board.height - 1))
      )
        return false;
    }
  }
  return true;
}
function validMulti(v: Fields): boolean {
  if (
    !only(v, [
      ...common,
      'count',
      'participants',
      'order',
      'sites',
      'controllers',
      'cpu',
      'seed',
      'ending',
      'version',
      'expanded',
      'open',
      'coordination',
      'teams',
      'handicap',
      'amounts',
      'scoring',
      'reservations',
    ])
  )
    return false;
  const { participants, order, sites, controllers, cpu, teams, reservations } = v;
  const map = multiplayerMaps.find((id) => id === v.map);
  if (
    !map ||
    !armies(participants) ||
    participants.length !== v.count ||
    participants.length < 2 ||
    !armies(order) ||
    order.length !== participants.length ||
    !armies(sites) ||
    !participants.every((a) => order.includes(a) && sites.includes(a)) ||
    !army(v.human) ||
    !participants.includes(v.human)
  )
    return false;
  const source = map === 'compact' ? 'skirmish' : map;
  if (typeof v.open !== 'boolean' || (v.open && !supportsOpenBattle(source))) return false;
  if (reservations !== undefined) {
    if (
      !supportsAuthoredReservations(map) ||
      sites.length !== 4 ||
      !record(reservations) ||
      Object.keys(reservations).length > participants.length - 2 ||
      !Object.entries(reservations).every(([id, round]) => army(id) && participants.includes(id) && int(round, 2, 100))
    )
      return false;
  } else if (!armyCountOptions(map).includes(participants.length as ArmyCount) || sites.length !== participants.length) return false;
  if (!isFourArmyControllers(controllers) || !record(cpu) || Object.keys(cpu).length !== 4 || (teams !== undefined && (!record(teams) || Object.keys(teams).length !== 4)))
    return false;
  if (teams && (participants.length < 3 || !supportsAllianceSetup(source, v.open) || new Set(participants.map((a) => teams[a])).size < 2)) return false;
  for (const a of FOUR_ARMY_IDS) {
    const config = cpu[a];
    if (!record(config) || !only(config, ['difficulty', 'policy']) || !difficulty(config.difficulty) || !isArmyPolicy(config.policy) || (teams && !army(teams[a]))) return false;
  }
  return (
    (v.mode === 'human' || v.mode === 'spectator' || v.mode === 'custom') &&
    typeof v.seed === 'string' &&
    /^\d{1,10}$/.test(v.seed) &&
    Number(v.seed) <= 0xffffffff &&
    (v.ending === 'short' || v.ending === 'standard' || v.ending === 'extended' || v.ending === 'unlimited') &&
    validFourArmySetupVersion(v.version) &&
    setupSupportsArmyCount(source, participants.length, v.version) &&
    typeof v.expanded === 'boolean' &&
    typeof v.coordination === 'boolean' &&
    (v.scoring === undefined || v.scoring === 'gains') &&
    (v.handicap === 'none' || v.handicap === 'auto' || v.handicap === 'manual') &&
    record(v.amounts) &&
    Object.entries(v.amounts).every(
      ([id, amount]) =>
        army(id) &&
        record(amount) &&
        only(amount, ['units', 'gold']) &&
        int(amount.units, -FOUR_ARMY_UNIT_CEILING, FOUR_ARMY_UNIT_CEILING) &&
        int(amount.gold, 0, MANUAL_HANDICAP_GOLD_LIMIT),
    )
  );
}
function validPreset(v: unknown): v is MatchPreset {
  if (!record(v) || typeof v.tactics !== 'boolean' || typeof v.deploymentTrial !== 'boolean' || (v.transportTrial !== undefined && !isTransportTrial(v.transportTrial)))
    return false;
  const p = v.presentation;
  if (
    p !== undefined &&
    (!record(p) || !only(p, ['speed', 'zoom']) || !COMMAND_SPEEDS.some((speed) => speed === p.speed) || (p.zoom !== 'auto' && !int(p.zoom, 0, BOARD_ZOOM_LEVELS.length - 1)))
  )
    return false;
  return v.format === 'classic' ? validClassic(v) : v.format === 'multi' && validMulti(v);
}
export function parseMatchPresets(raw: string): GameResult<MatchPreset[]> {
  const parsed = parseBoundedJson(raw, 64000, 4096);
  if (!parsed.ok) return parsed;
  const v = parsed.value;
  if (
    !record(v) ||
    !only(v, ['version', 'presets']) ||
    v.version !== 1 ||
    !Array.isArray(v.presets) ||
    v.presets.length > MAX_MATCH_PRESETS ||
    !v.presets.every(validPreset) ||
    new Set(v.presets.map(matchPresetId)).size !== v.presets.length
  )
    return { ok: false, error: 'お気に入り戦域のデータが不正です。' };
  return { ok: true, value: v.presets };
}
