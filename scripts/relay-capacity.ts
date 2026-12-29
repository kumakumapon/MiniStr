// Reproduce with vite-node scripts/relay-capacity.ts. No browser storage or private records involved.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { active, createRelay, playRelay, readRelay, relaySave, relayFile, relayCommands, relayBytes, type Relay } from '../src/game/asyncMulti';
import { applyFourArmyCommand, replayFourArmyCommands, type FourArmyCommand } from '../src/game/fourArmyEngine';
import { productionExercise } from './fourArmyProductionExercise';

const initial = createRelay('b862427e-92cb-4ee7-891d-2e57bd800c2e', 4, true, 'army1', 'frontier', 0, 'unlimited');
assert(initial);
const commands: FourArmyCommand[] = [];
let state = initial.state;
const lastTurns = new Map<Relay['side'], Relay>();
let moves = 0;
let ambushes = 0;
const take = (command: FourArmyCommand) => {
  if (command.type === 'wait') {
    const result = replayFourArmyCommands(state, [command]).next();
    assert(!result.done);
    state = result.value;
  } else {
    const applied = applyFourArmyCommand(state, command);
    if (!applied.ok) throw Error(applied.error);
    state = applied.value;
  }
  if (command.type !== 'resume') commands.push(command);
};
while (commands.length < relayCommands - 64 || commands.at(-1)?.type !== 'endTurn') {
  const actor = active(state);
  assert(actor);
  if (state.paused) {
    take({ actor, type: 'resume' });
    continue;
  }
  const producing = productionExercise(state, actor, true);
  if (producing) {
    take(producing);
    continue;
  }
  const unit = state.units.find((u) => u.owner === actor && u.position && !u.hasActed);
  if (unit?.position) {
    // Exercise real production and movement before digging in to defend.
    if (!unit.hasMoved && unit.kind === 'infantry' && unit.fuel && moves < 900) {
      const destination = { ...unit.position, x: unit.position.x + (state.round.round % 2 ? 1 : -1) };
      const cmd = { actor, type: 'move' as const, unitId: unit.id, destination };
      const moved = applyFourArmyCommand(state, cmd);
      if (moved.ok) {
        commands.push(cmd);
        state = moved.value;
        moves++;
        continue;
      }
    }
    if (!unit.hasMoved && ['infantry', 'tank', 'recon', 'antiAir'].includes(unit.kind)) {
      take({ actor, type: 'ambush', weaponSlot: 0, unitId: unit.id });
      ambushes++;
    } else take({ actor, type: 'wait', unitId: unit.id });
  } else {
    take({ actor, type: 'endTurn' });
    if (commands.length > relayCommands - 1024) {
      lastTurns.set(actor, { ...initial, side: actor, state, sealed: commands.length, packet: { ...initial.packet, commands: commands.slice() } });
    }
  }
}

const side = active(state);
assert(side);
console.log('Generated', { round: state.round.round, moves, units: state.units.length, commands: commands.length });
assert(state.round.round > 100);
const record = { ...initial, side, state, sealed: commands.length, packet: { ...initial.packet, commands } };
const t0 = performance.now();
const raw = relaySave(record);
const t1 = performance.now();
const restored = readRelay(raw);
const t2 = performance.now();
assert.deepEqual(restored, record);
const resumed = playRelay(restored, { actor: side, type: 'endTurn' });
assert(resumed);
const next = active(resumed.state);
assert(next);
const packet = relayFile(resumed);
assert(packet);
const previousTurn = lastTurns.get(next);
assert(previousTurn);
const t3 = performance.now();
const received = readRelay(packet, previousTurn);
const t4 = performance.now();
assert.deepEqual(received?.state, resumed.state);
const bytes = Buffer.byteLength(raw);

console.log({
  round: state.round.round,
  units: state.units.length,
  commands: commands.length,
  moves,
  ambushes,
  bytes,
  saveMs: t1 - t0,
  restoreMs: t2 - t1,
  receiveMs: t4 - t3,
  receivedOrders: received!.sealed - previousTurn.sealed,
});
assert(bytes > 1_000_000 && bytes <= relayBytes);
