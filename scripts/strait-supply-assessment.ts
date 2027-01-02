// Compare the same Cross Strait duels with and without the extra step.
import { chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from '../src/ai/fourArmyCpu';
import { createExpandedBattleMap } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, observeFourArmy, type FourArmyUnit } from '../src/game/fourArmyEngine';
import { STRAIT_SUPPLY_LAYOUT_VERSION } from '../src/game/replacementBattlefieldTerrain';
import type { GameResult } from '../src/game/types';
import { isGroundUnit } from '../src/game/logistics';
import { unitStats } from '../src/game/units';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

function needsSupply(u: FourArmyUnit) {
  const stats = unitStats[u.kind];
  return u.hp < 100 || (u.fuel ?? stats.fuel) < stats.fuel || (u.ammo ?? stats.ammo) < stats.ammo;
}

const [seedList = '19817,19841,19867,19913', mode = 'all'] = process.argv.slice(2);
const seeds = seedList.split(',').map(Number);
if (
  !['all', 'step', 'control', 'v21', 'v22', 'paired', 'followup', 'support', 'decision', 'decision28', 'decision29', 'decision30'].includes(mode) ||
  seeds.some((seed) => !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)
)
  throw Error('Usage: strait-supply-assessment.ts [seeds] [all|step|control|v21|v22|paired|followup|support|decision|decision28|decision29|decision30]');

const comparisons = {
  decision30: ['v30', 'step30'],
  decision29: ['v29', 'step29'],
  decision28: ['v27', 'v28', 'step27', 'step28'],
  decision: ['v27', 'step27'],
  paired: ['old', 'standard', 'extra'],
  followup: ['standard', 'revised', 'step25'],
  support: ['revised', 'support', 'step26'],
} as const;
const variants =
  mode === 'decision30' || mode === 'decision29' || mode === 'decision28' || mode === 'decision' || mode === 'paired' || mode === 'followup' || mode === 'support'
    ? comparisons[mode]
    : (['control', 'v21', 'v22'] as const).filter((v) => mode === 'all' || (mode === 'step' ? v !== 'control' : mode === v));
const cpu = {
  v30: 'four-army-cpu-v30',
  step30: 'four-army-cpu-v30',
  v29: 'four-army-cpu-v29',
  step29: 'four-army-cpu-v29',
  v28: 'four-army-cpu-v28',
  step28: 'four-army-cpu-v28',
  v27: 'four-army-cpu-v27',
  step27: 'four-army-cpu-v27',
  control: 'four-army-cpu-v21',
  v21: 'four-army-cpu-v21',
  v22: 'four-army-cpu-v22',
  old: 'four-army-cpu-v23',
  standard: 'four-army-cpu-v24',
  extra: 'four-army-cpu-v24',
  revised: 'four-army-cpu-v25',
  step25: 'four-army-cpu-v25',
  support: 'four-army-cpu-v26',
  step26: 'four-army-cpu-v26',
} as const;

for (const seed of seeds)
  for (const order of [
    ['army1', 'army2'],
    ['army2', 'army1'],
  ] as const)
    for (const difficulty of ['normal', 'hard'] as const)
      for (const variant of variants) {
        const extraStep = ['v21', 'v22', 'extra', 'step25', 'step26', 'step27', 'step28', 'step29', 'step30'].includes(variant);
        const map = value(
          createExpandedBattleMap({
            sourceMapId: 'strait',
            seed,
            layoutVersion: STRAIT_SUPPLY_LAYOUT_VERSION,
            participants: ['army1', 'army2'],
            order: [...order],
            ending: 'short',
            rules: {
              version: 2,
              tactics: true,
              ...(extraStep ? { deploymentMove: 1 } : {}),
            },
            setupVersion: 1,
          }),
        );
        let state = value(createFourArmyState(map));
        // A second landing by the same unit starts a fresh interval.
        const landings: { actor: string; round: number; stepped: boolean; needed: boolean; supplied: boolean; captures: number; depots: number; capitals: number }[] = [];
        const claims: { actor: string; round: number; unitId: string; kind: string; remaining: number; completed: boolean }[] = [];
        const ashore = new Map<string, (typeof landings)[number]>();
        let commands = 0,
          fallbacks = 0;
        while (state.outcome.type === 'ongoing' && commands++ < 12000) {
          const actor = state.round.order[state.round.index]!;
          const observer = value(observeFourArmy(state, actor));
          const cmd = chooseFourArmyCpuCommand(observer, { difficulty, policy: 'balanced' }, cpu[variant]);
          if (!cmd) throw Error('No command selected');
          const result = applyFourArmyCommand(state, cmd);
          if (!result.ok) fallbacks++;
          const next = result.ok ? result.value : value(applyFourArmyCommand(state, rejectedFourArmyCpuOrder(cmd)));
          const before = new Map(state.units.map((u) => [u.id, u]));
          if (result.ok && cmd.type === 'capture') {
            const p = before.get(cmd.unitId)?.position;
            if (p) {
              const tile = next.board.terrain[p.y]![p.x]!;
              if (tile.kind === 'capital' || tile.kind === 'supplyDepot')
                claims.push({
                  actor,
                  round: state.round.round,
                  unitId: cmd.unitId,
                  kind: tile.kind,
                  remaining: tile.owner === actor ? 0 : (tile.capturePoints ?? 20),
                  completed: tile.owner === actor,
                });
            }
          }
          for (const u of next.units) {
            const old = before.get(u.id);
            if (!old) continue;
            if (u.embarkedIn) ashore.delete(u.id);
            if (!u.position) continue;
            if (old.embarkedIn && before.get(old.embarkedIn)?.kind === 'landingShip' && isGroundUnit(u.kind)) {
              const visit = { actor: u.owner, round: state.round.round, stepped: false, needed: false, supplied: false, captures: 0, depots: 0, capitals: 0 };
              landings.push(visit);
              ashore.set(u.id, visit);
            }
            const visit = ashore.get(u.id);
            if (!visit) continue;
            if (result.ok && cmd.type === 'move' && cmd.unitId === u.id && old.deploymentStep) visit.stepped = true;
            visit.needed ||= needsSupply(u);
            visit.supplied ||= u.hp > old.hp || (u.fuel ?? 0) > (old.fuel ?? 0) || (u.ammo ?? 0) > (old.ammo ?? 0);
            if (result.ok && cmd.type === 'capture' && cmd.unitId === u.id) {
              const { x, y } = u.position;
              const tile = next.board.terrain[y]![x]!;
              if (tile.owner === u.owner && state.board.terrain[y]![x]!.owner !== u.owner) {
                visit.captures++;
                if (tile.kind === 'supplyDepot') visit.depots++;
                if (tile.kind === 'capital') visit.capitals++;
              }
            }
          }
          state = next;
        }
        if (state.outcome.type === 'ongoing') throw Error('Match exceeded command limit');
        console.log(
          JSON.stringify({
            seed,
            first: order[0],
            difficulty,
            variant,
            cpu: cpu[variant],
            claims,
            fallbacks,
            round: state.decision?.round ?? state.round.round,
            natural: !state.decision,
            winner: state.outcome.type === 'victory' ? state.outcome.winner : undefined,
            landings,
          }),
        );
      }
