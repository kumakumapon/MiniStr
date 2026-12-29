// A reproducible long relay with CPU orders, combat and two human seats played by the same planner.
import assert from 'node:assert/strict';
import { chooseFourArmyCpuCommand, rejectedFourArmyCpuOrder } from '../src/ai/fourArmyCpu';
import { observeFourArmy } from '../src/game/fourArmyEngine';
import { active, createRelay, playRelay, readRelay, relaySave, type Relay } from '../src/game/asyncMulti';

const initial = createRelay('b862427e-92cb-4ee7-891d-2e57bd800c2e', 4, true, 'army1', 'skirmish', 2, 'extended');
assert(initial);
let match: Relay = initial;
for (;;) {
  const side = active(match.state);
  if (!side) break;
  assert(side === 'army1' || side === 'army2');
  const view = observeFourArmy(match.state, side);
  assert(view.ok);
  const order = chooseFourArmyCpuCommand(view.value, { difficulty: 'normal', policy: 'balanced' }, 'four-army-cpu-v27');
  assert(order);
  const current = { ...match, side };
  const next = playRelay(current, order) ?? playRelay(current, rejectedFourArmyCpuOrder(order));
  assert(next);
  match = next;
}
const raw = relaySave(match);
const attacks = match.packet.commands.filter((order) => order.type === 'attack').length;
assert(attacks > 0);
const start = performance.now();
const restored = readRelay(raw);
const restoredMs = performance.now() - start;
assert.deepEqual(restored, match);
console.log({ rounds: match.state.round.round, commands: match.packet.commands.length, attacks, bytes: Buffer.byteLength(raw), restoredMs });
