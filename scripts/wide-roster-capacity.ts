import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { chooseFourArmyCpuCommand, defaultFourArmyCpuSettings } from '../src/ai/fourArmyCpu';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { createFourArmyState, observeFourArmy, applyFourArmyCommand, type FourArmyCommand } from '../src/game/fourArmyEngine';
import { fourArmyControllers } from '../src/game/fourArmyControl';
import { advanceFourArmyExperience, initialFourArmyExperience, fourArmyExperienceManifest } from '../src/game/fourArmyExperience';
import { fourArmyArchiveRuleset } from '../src/game/fourArmyArchive';
import { encodeFourArmySpectatorSave, verifyFourArmySpectatorSave, type FourArmySpectatorSave } from '../src/game/fourArmySpectatorSave';
import { FOUR_ARMY_IDS } from '../src/game/fourArmyFoundation';
import { FourArmyReplay } from '../src/ui/fourArmyReplay';
import { productionExercise } from './fourArmyProductionExercise';
import type { GameResult } from '../src/game/types';

const [capText, scenario, output, seedText = '37904'] = process.argv.slice(2);
const seed = Number(seedText);
const cap = Number(capText);
if ((cap !== 24 && cap !== 28 && cap !== 32) || (scenario !== 'mixed' && scenario !== 'hard') || !output || !Number.isSafeInteger(seed) || seed < 0)
  throw Error('Expected 24/28/32, mixed/hard, output directory and seed');
const take = <T>(v: GameResult<T>) => {
  if (!v.ok) throw Error(v.error);
  return v.value;
};
const map = take(
  createExpandedBattleMap({
    sourceMapId: 'frontier',
    seed,
    layoutVersion: latestExpandedBattleLayout('frontier', 4),
    setupVersion: cap === 32 ? 6 : cap === 28 ? 4 : 3,
    ending: 'unlimited',
    rules: { version: 2, tactics: true },
  }),
);
const settings = defaultFourArmyCpuSettings();
for (const army of FOUR_ARMY_IDS) settings[army].difficulty = 'hard';
let state = take(createFourArmyState(map));
let experience = initialFourArmyExperience(state, 0);
let peak = state.units.length;
const commands: FourArmyCommand[] = [];
let sample: { state: typeof state; experience: typeof experience; at: number } | undefined;
while (state.outcome.type === 'ongoing' && state.round.round <= (scenario === 'mixed' ? 100 : 64)) {
  if (commands.length >= 24000) throw Error('Command budget reached');
  const actor = state.round.order[state.round.index]!;
  const round = state.round.round;
  // Native hard CPU establishes contact, then all four participants build up through legal orders before the CPU takes over again.
  const production = scenario === 'mixed' && round >= 11 && round <= 88;
  let command: FourArmyCommand;
  if (state.paused) command = { type: 'resume', actor };
  else if (production) {
    const ready = state.units.find((u) => u.owner === actor && u.position && !u.hasActed);
    command = productionExercise(state, actor, true) ?? (ready ? { actor, type: 'wait', unitId: ready.id } : { actor, type: 'endTurn' });
  } else command = chooseFourArmyCpuCommand(take(observeFourArmy(state, actor)), settings[actor], 'four-army-cpu-v12')!;
  const after = take(applyFourArmyCommand(state, command));
  commands.push(command);
  experience = advanceFourArmyExperience(experience, state, command, after, commands.length);
  state = after;
  peak = Math.max(peak, state.units.length);
  if (
    command.type === 'endTurn' &&
    !state.paused &&
    state.outcome.type === 'ongoing' &&
    round >= (scenario === 'mixed' ? 89 : 40) &&
    (!sample || state.units.length >= sample.state.units.length)
  )
    sample = { state, experience, at: commands.length };
}
assert.ok(sample, 'No playable late turn');
if (scenario === 'mixed') assert.ok(sample.state.units.length >= cap * 4 - 8, 'Expected a high-density late turn');
const actor = sample.state.round.order[sample.state.round.index]!;
const controllers = fourArmyControllers([actor]);
const history = commands.slice(0, sample.at);
const actions: Partial<Record<FourArmyCommand['type'], number>> = {};
for (const command of history) actions[command.type] = (actions[command.type] ?? 0) + 1;
assert.ok((actions.attack ?? 0) > 0, 'Expected combat in the saved history');
const record: FourArmySpectatorSave = {
  format: 'ministr-four-army-configurable',
  schemaVersion: 6,
  cpuVersion: 'four-army-cpu-v12',
  settings,
  controllers,
  controlHistory: { initial: controllers, events: [] },
  experience: fourArmyExperienceManifest(sample.experience),
  speed: 4,
  view: actor,
  name: `Wide roster ${cap} ${scenario}`,
  savedAt: '2026-12-03T00:00:00.000Z',
  archive: {
    format: 'ministr-four-army-save',
    schemaVersion: sample.state.engineVersion,
    ruleset: fourArmyArchiveRuleset(sample.state.engineVersion),
    payload: { map, state: sample.state, commands: history },
  },
};
const raw = take(encodeFourArmySpectatorSave(record));
const validation = verifyFourArmySpectatorSave(raw);
let next = validation.next();
while (!next.done) next = validation.next();
const verified = take(next.value);
assert.deepEqual(verified.save.archive.payload.state, sample.state);
assert.deepEqual(verified.save.archive.payload.commands, history);
const replay = new FourArmyReplay(map, history, verified.checkpoints);
assert.deepEqual(await replay.seek(history.length), sample.state);
mkdirSync(output, { recursive: true });
const name = `frontier-${cap}-${scenario}`;
writeFileSync(join(output, name + '.playable.json'), raw);
const report = {
  seed,
  cap,
  scenario,
  peak,
  round: sample.state.round.round,
  units: sample.state.units.length,
  byArmy: FOUR_ARMY_IDS.map((a) => sample.state.units.filter((u) => u.owner === a).length),
  commands: history.length,
  bytes: Buffer.byteLength(raw),
  actions,
  finalRound: state.round.round,
  totalCommands: commands.length,
  sha256: createHash('sha256').update(raw).digest('hex'),
};
writeFileSync(join(output, name + '.report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
