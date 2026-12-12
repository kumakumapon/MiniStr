import { expect, it } from 'vitest';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { applyFourArmyCommand, createFourArmyState, type FourArmyState } from '../src/game/fourArmyEngine';
import { valueOf } from '../src/game/operations.fixture';
import { carrierAssessment } from './carrierAssessment';
import { prepareTransportFixture } from './transport-assessment';

function testOpening() {
  const map = valueOf(
    createExpandedBattleMap({
      sourceMapId: 'strait',
      participants: ['army1', 'army2'],
      layoutVersion: latestExpandedBattleLayout('strait', 2),
      rules: { version: 2, tactics: true, transportTrial: 'carrier-repair-v1' },
    }),
  );
  prepareTransportFixture(map, 'deck');
  return valueOf(createFourArmyState(map));
}

it('accounts only for the paid repair on a carrier at its own port and the first launch afterwards', () => {
  const metrics = carrierAssessment();
  const start = testOpening();
  const state = valueOf(applyFourArmyCommand(start, { actor: 'army1', type: 'endTurn' }));
  metrics.compare(start, state);
  metrics.startTurn(state);
  expect(metrics.report()).toMatchObject({
    built: 0,
    repairs: 1,
    repairedHp: 10,
    repairGold: 2000,
    damagedTurns: 1,
    dockedTurns: 1,
    cargoDockedTurns: 1,
    noFreePort: 0,
    lostAboard: 0,
  });
  const ship = state.units.find((u) => u.kind === 'carrier' && u.owner === 'army2')!;
  const plane = state.units.find((u) => u.embarkedIn === ship.id)!;
  const deployed = valueOf(
    applyFourArmyCommand(state, {
      actor: 'army2',
      type: 'deployCargo',
      transportId: ship.id,
      deployments: [{ unitId: plane.id, destination: { x: ship.position!.x + 1, y: ship.position!.y } }],
    }),
  );
  metrics.compare(state, deployed);
  expect(metrics.report()).toMatchObject({ returned: 0, launched: 1, relaunched: 1, repairGold: 2000 });
});

it('distinguishes a blocked berth and a loss before docking from a loss in port', () => {
  const start = testOpening();
  const ship = start.units.find((u) => u.kind === 'carrier' && u.owner === 'army1')!;
  const plane = start.units.find((u) => u.embarkedIn === ship.id)!;
  const air: FourArmyState = { ...start, units: [{ ...plane, position: { x: 4, y: 6 }, embarkedIn: undefined }, ship] };
  for (const atPort of [true, false]) {
    const metrics = carrierAssessment();
    const aboard = { ...start, units: atPort ? [plane, ship] : [plane, { ...ship, position: { x: 5, y: 7 } }, { ...ship, id: 'other', kind: 'destroyer' as const }] };
    metrics.compare(air, aboard);
    metrics.startTurn(aboard);
    metrics.compare(aboard, { ...aboard, units: [] });
    expect(metrics.report()).toMatchObject({
      returned: 1,
      repairs: 0,
      repairGold: 0,
      lost: 1,
      aircraftLost: 1,
      lostAboard: 1,
      noFreePort: atPort ? 0 : 1,
      lostBeforePort: atPort ? 0 : 1,
    });
  }
});
