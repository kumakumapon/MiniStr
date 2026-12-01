import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
import { reachablePositions } from '../src/game/commands';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../src/game/expandedBattleMap';
import { createFourArmyState, applyFourArmyCommand, observeFourArmy, type FourArmyState, type FourArmyCommand } from '../src/game/fourArmyEngine';
import { fourArmyArchiveRuleset } from '../src/game/fourArmyArchive';
import { chooseFourArmyCpuCommand, defaultFourArmyCpuSettings } from '../src/ai/fourArmyCpu';
import { fourArmyPlanningView } from '../src/ai/fourArmyObservation';
import { FOUR_ARMY_LATEST_CPU_VERSION, isFourArmyCpuVersion } from '../src/ai/fourArmyCpuVersion';
import { FOUR_ARMY_IDS, type FourArmyId } from '../src/game/fourArmyFoundation';
import { fourArmyControllers } from '../src/game/fourArmyControl';
import type { FourArmyControlHistory } from '../src/game/fourArmyControlHistory';
import { initialFourArmyExperience, advanceFourArmyExperience, fourArmyExperienceManifest } from '../src/game/fourArmyExperience';
import { encodeFourArmySpectatorSave, verifyFourArmySpectatorSave, type FourArmySpectatorSave } from '../src/game/fourArmySpectatorSave';
import { FourArmyReplay } from '../src/ui/fourArmyReplay';
import { manhattanDistance, samePosition } from '../src/game/terrain';
import { unitStats } from '../src/game/units';
import type { GameResult } from '../src/game/types';
const value = <T>(r: GameResult<T>): T => {
  if (!r.ok) throw Error(r.error);
  return r.value;
};
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const [
    kind = 'ai',
    version = kind === 'capacity' ? FOUR_ARMY_LATEST_CPU_VERSION : 'four-army-cpu-v7',
    shardText = '0',
    shardsText = '1',
    output = '/tmp/ministr1525-long/report.json',
    layout = 'historical',
  ] = process.argv.slice(2),
  shard = Number(shardText),
  shards = Number(shardsText);
if (
  !['ai', 'soak', 'catalog', 'capacity'].includes(kind) ||
  !['current', 'historical'].includes(layout) ||
  !isFourArmyCpuVersion(version) ||
  !Number.isSafeInteger(shard) ||
  !Number.isSafeInteger(shards) ||
  shards < 1 ||
  shard < 0 ||
  shard >= shards
)
  throw Error('ai|soak|catalog|capacity CPU shard shards output');
const selectedVersion = version;
const protocol = JSON.parse(readFileSync('docs/reviews/v1.5.25/protocol.json', 'utf8')) as {
  longWaterTeam: { maxRounds: number; maxCommands: number; continuationCommands: number; soakRounds: number };
};
const budgets = kind === 'capacity' ? { maxRounds: 105, maxCommands: 16000, continuationCommands: 48, soakRounds: 105 } : protocol.longWaterTeam;
const settings = defaultFourArmyCpuSettings(),
  directory = dirname(output);
mkdirSync(directory, { recursive: true });
const catalog = [341363, 341369].flatMap((seed) => [
  { sourceMapId: 'ocean-alliance' as const, n: 4, team: true, seed },
  { sourceMapId: 'four-homelands' as const, n: 4, team: false, seed },
]);
const capacity = [
  { sourceMapId: 'frontier', n: 4, team: false, seed: 341441 },
  { sourceMapId: 'strait-revised', n: 4, team: false, seed: 341447 },
  { sourceMapId: 'ocean-alliance', n: 4, team: true, seed: 341449 },
  { sourceMapId: 'strait', n: 4, team: true, seed: 341453 },
] as const;
const cases =
  kind === 'capacity'
    ? capacity
    : kind === 'catalog'
      ? catalog
      : (kind === 'ai' ? [152509, 152510] : [152501]).flatMap((seed) => [
          { sourceMapId: 'strait' as const, n: 3, team: false, seed },
          { sourceMapId: 'strait' as const, n: 4, team: false, seed },
          { sourceMapId: 'strait' as const, n: 3, team: true, seed },
          { sourceMapId: 'strait' as const, n: 4, team: true, seed },
          ...(kind === 'ai'
            ? [
                { sourceMapId: 'skirmish' as const, n: 4, team: true, seed },
                { sourceMapId: 'frontier' as const, n: 4, team: true, seed },
              ]
            : []),
        ]);
const sources = [
  'src/game/expandedBattleMap.ts',
  'src/game/fourArmyEngine.ts',
  'src/game/smallBattle.ts',
  'src/game/fourArmySpectatorSave.ts',
  'src/game/fourArmyControlHistory.ts',
  'src/game/fourArmyExperience.ts',
  'src/ui/fourArmyReplay.ts',
  'src/ai/fourArmyCpu.ts',
  'src/ai/fourArmyCpuRecovery.ts',
];
const report = {
  protocol: kind === 'capacity' ? 'multifaction-long-continuation-capacity' : 'multifaction-long-continuation-v1525-v1',
  kind,
  version,
  shard,
  shards,
  budgets,
  sourceHashes: Object.fromEntries(sources.map((p) => [p, hash(readFileSync(p, 'utf8'))])),
  rows: [] as unknown[],
};
/** Fill a real opening using normal move and production commands, keeping new units near their own factory. */
function productionExercise(state: FourArmyState, actor: FourArmyId): FourArmyCommand | undefined {
  if (state.units.filter((unit) => unit.owner === actor).length >= state.setup!.unitLimitPerArmy) return undefined;
  const factory = state.board.terrain.flatMap((row, y) => row.flatMap((tile, x) => (tile.kind === 'factory' && tile.owner === actor ? [{ x, y }] : [])))[0];
  if (!factory) throw Error('Production exercise requires a starting factory');
  const occupant = state.units.find((unit) => unit.position && samePosition(unit.position, factory));
  if (!occupant && state.players[actor].gold >= unitStats.infantry.cost) return { actor, type: 'produce', kind: 'infantry', factory };
  if (!occupant || occupant.hasActed || occupant.hasMoved) return undefined;
  const view = fourArmyPlanningView(value(observeFourArmy(state, actor)));
  const destination = reachablePositions(view, occupant.id)
    .filter((point) => !samePosition(point, factory))
    .sort((a, b) => manhattanDistance(b, factory) - manhattanDistance(a, factory))[0];
  return destination ? { actor, type: 'move', unitId: occupant.id, destination } : undefined;
}
function step(state: FourArmyState, exercise: boolean) {
  const actor = state.round.order[state.round.index]!;
  const ready = state.units.find((u) => u.owner === actor && u.position && !u.hasActed);
  let command: FourArmyCommand = state.paused
    ? { actor, type: 'resume' }
    : kind === 'soak' || exercise
      ? ((exercise ? productionExercise(state, actor) : undefined) ?? (ready ? { actor, type: 'wait', unitId: ready.id } : { actor, type: 'endTurn' }))
      : chooseFourArmyCpuCommand(value(observeFourArmy(state, actor)), settings[actor], selectedVersion)!;
  let next = applyFourArmyCommand(state, command),
    fallback = false;
  if (!next.ok) {
    const id = 'unitId' in command ? command.unitId : 'transportId' in command ? command.transportId : undefined;
    command = id ? { actor, type: 'wait', unitId: id } : { actor, type: 'endTurn' };
    next = applyFourArmyCommand(state, command);
    fallback = true;
  }
  return { command, state: value(next), fallback };
}
function verify(text: string) {
  const iterator = verifyFourArmySpectatorSave(text);
  let next = iterator.next();
  while (!next.done) next = iterator.next();
  return value(next.value);
}
for (const [index, c] of cases.entries()) {
  if (index % shards !== shard) continue;
  const id = `${kind}-${c.sourceMapId}-${c.n}-${c.team}-${c.seed}`,
    participants = FOUR_ARMY_IDS.slice(0, c.n);
  const exercise = kind === 'capacity' && c.sourceMapId === 'frontier';
  const map = value(
    createExpandedBattleMap({
      sourceMapId: c.sourceMapId,
      ...(layout === 'current' ? { layoutVersion: latestExpandedBattleLayout(c.sourceMapId, c.n) } : {}),
      participants,
      setupVersion: kind === 'capacity' ? 2 : 1,
      seed: c.seed,
      ending: 'unlimited',
      rules: { version: 1, tactics: true },
      ...(c.team && c.n > 2 && c.sourceMapId !== 'ocean-alliance' ? { teams: { army1: 'army1', army2: 'army2', army3: 'army1', army4: 'army2' } as const } : {}),
    }),
  );
  let state = value(createFourArmyState(map)),
    experience = initialFourArmyExperience(state, 0),
    fallbacks = 0,
    lastPausedRound = 0;
  let peakUnits = state.units.length;
  let playable = { state, experience, at: 0 };
  const commands: FourArmyCommand[] = [],
    controllers = fourArmyControllers(),
    history: FourArmyControlHistory = { initial: controllers, events: [] },
    started = performance.now(),
    actions: Record<string, number> = {},
    pauses: number[] = [];
  type Point = { at: number; reason: string; bytes: number; saveSha256: string; stateSha256: string; compared: number; futureTraceSha256?: string; futureStateSha256?: string };
  const points: Point[] = [],
    forks: { state: FourArmyState; remaining: number; trace: ReturnType<typeof createHash>; point: Point }[] = [],
    seen = new Set<number>();
  const save = () =>
    ({
      format: 'ministr-four-army-configurable',
      schemaVersion: map.match?.version === 4 ? 8 : map.match?.version === 3 ? 7 : 6,
      cpuVersion: version,
      name: 'Long continuation',
      savedAt: '2026-11-19T00:00:00.000Z',
      settings,
      controllers,
      controlHistory: history,
      experience: fourArmyExperienceManifest(experience),
      view: 'all',
      speed: 1,
      archive: { format: 'ministr-four-army-save', schemaVersion: state.engineVersion, ruleset: fourArmyArchiveRuleset(state.engineVersion), payload: { map, state, commands } },
    }) satisfies FourArmySpectatorSave;
  const checkpoint = (reason: string) => {
    if (seen.has(commands.length)) return;
    seen.add(commands.length);
    const encoded = value(encodeFourArmySpectatorSave(save())),
      decoded = verify(encoded).save;
    assert.equal(hash(decoded.archive.payload.state), hash(state));
    assert.deepEqual(decoded.archive.payload.commands, commands);
    assert.equal(decoded.cpuVersion, version);
    if (decoded.format !== 'ministr-four-army-configurable' || (decoded.schemaVersion !== 6 && decoded.schemaVersion !== 7 && decoded.schemaVersion !== 8))
      throw Error('Expected configurable save with control history');
    assert.deepEqual(decoded.controlHistory, history);
    assert.deepEqual(decoded.experience, fourArmyExperienceManifest(experience));
    assert.deepEqual(decoded.controllers, controllers);
    const point: Point = { at: commands.length, reason, bytes: new TextEncoder().encode(encoded).byteLength, saveSha256: hash(encoded), stateSha256: hash(state), compared: 0 };
    points.push(point);
    if (state.outcome.type === 'ongoing') forks.push({ state: decoded.archive.payload.state, remaining: budgets.continuationCommands, trace: createHash('sha256'), point });
    console.log(JSON.stringify({ id, checkpoint: point.at, reason, round: state.round.round, bytes: point.bytes }));
  };
  const maxRound = kind === 'soak' ? budgets.soakRounds : budgets.maxRounds;
  const checkpoints = kind === 'capacity' ? [2048, 8192] : [256, 1024, 2048, 4096, 6144];
  while (state.outcome.type === 'ongoing' && state.round.round <= maxRound && commands.length < budgets.maxCommands) {
    if (checkpoints.includes(commands.length)) checkpoint('command-checkpoint');
    if (state.paused && lastPausedRound !== state.round.round) {
      lastPausedRound = state.round.round;
      pauses.push(lastPausedRound);
      checkpoint('100-round-boundary');
    }
    const next = step(state, exercise);
    for (const fork of forks.filter((f) => f.remaining > 0)) {
      const resumed = step(fork.state, exercise);
      assert.deepEqual(resumed.command, next.command);
      assert.equal(hash(resumed.state), hash(next.state));
      fork.state = resumed.state;
      fork.remaining--;
      fork.point.compared++;
      fork.trace.update(JSON.stringify(resumed.command) + '\n');
      if (!fork.remaining || resumed.state.outcome.type !== 'ongoing') {
        fork.point.futureTraceSha256 = fork.trace.digest('hex');
        fork.point.futureStateSha256 = hash(fork.state);
        fork.remaining = 0;
      }
    }
    if (next.fallback) fallbacks++;
    commands.push(next.command);
    actions[next.command.type] = (actions[next.command.type] ?? 0) + 1;
    experience = advanceFourArmyExperience(experience, state, next.command, next.state, commands.length);
    state = next.state;
    peakUnits = Math.max(peakUnits, state.units.length);
    if (kind === 'capacity' && next.command.type === 'endTurn' && !state.paused && state.outcome.type === 'ongoing') playable = { state, experience, at: commands.length };
    if (kind === 'soak' && commands.length === 256) {
      const army = state.alive[0]!;
      history.events.push({ at: 256, army, from: 'cpu', to: 'human' }, { at: 256, army, from: 'human', to: 'cpu' });
    }
  }
  for (const fork of forks.filter((f) => f.remaining > 0)) {
    fork.point.futureTraceSha256 = fork.trace.digest('hex');
    fork.point.futureStateSha256 = hash(fork.state);
    fork.remaining = 0;
  }
  checkpoint('final');
  const encoded = value(encodeFourArmySpectatorSave(save())),
    verified = verify(encoded),
    replay = new FourArmyReplay(map, verified.save.archive.payload.commands, verified.checkpoints);
  await replay.seek(commands.length);
  assert.equal(hash(replay.state), hash(state));
  await replay.seek(0);
  if (commands.length >= 16) {
    const pending = replay.seek(Math.min(97, commands.length));
    replay.cancel();
    assert.equal(await pending, undefined);
    assert.equal(replay.position, 0);
  }
  await replay.seek(commands.length);
  assert.equal(hash(replay.state), hash(state));
  assert.ok(replay.cachedStates <= FourArmyReplay.CACHE_LIMIT + 1 + verified.checkpoints.length);
  writeFileSync(join(directory, `${id}.save.json`), encoded);
  let browserRecord;
  if (kind === 'capacity') {
    if (exercise) assert.ok(peakUnits >= 92, 'Production exercise did not reach the new wide-board capacity');
    const actor = playable.state.round.order[playable.state.round.index]!;
    const saved = save();
    const browserControllers = fourArmyControllers([actor]);
    const playing = value(
      encodeFourArmySpectatorSave({
        ...saved,
        name: `Capacity ${c.sourceMapId}`,
        speed: 4,
        view: actor,
        controllers: browserControllers,
        controlHistory: { initial: browserControllers, events: [] },
        experience: fourArmyExperienceManifest(playable.experience),
        archive: { ...saved.archive, payload: { map, state: playable.state, commands: commands.slice(0, playable.at) } },
      }),
    );
    const file = `${c.sourceMapId}.playable.json`;
    writeFileSync(join(directory, file), playing);
    browserRecord = { file, actor, commands: playable.at, units: playable.state.units.length, bytes: Buffer.byteLength(playing) };
  }
  const row = {
    id,
    sourceMapId: c.sourceMapId,
    participants,
    team: c.team,
    seed: c.seed,
    commands: commands.length,
    round: state.round.round,
    setupVersion: state.setup?.version,
    peakUnits,
    ...(browserRecord ? { browserRecord, exercise } : {}),
    outcome: state.outcome,
    stoppedBy: state.outcome.type !== 'ongoing' ? 'natural-result' : commands.length >= budgets.maxCommands ? 'command-budget' : 'round-budget',
    actions,
    fallbacks,
    pauses,
    controlEvents: history.events.length,
    points,
    bytes: new TextEncoder().encode(encoded).byteLength,
    traceSha256: hash(commands),
    stateSha256: hash(state),
    verifiedCheckpoints: verified.checkpoints.length,
    replayCache: replay.cachedStates,
    replayCancelled: true,
    seconds: (performance.now() - started) / 1000,
  };
  report.rows.push(row);
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ id, commands: row.commands, round: row.round, outcome: row.outcome, seconds: row.seconds }));
}
