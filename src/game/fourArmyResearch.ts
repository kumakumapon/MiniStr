import { verifyFourArmyArchive, type FourArmyCheckpoint } from './fourArmyArchive';
import { packFourArmyCommands, unpackFourArmyCommands } from './fourArmyCommandLog';
import { fourArmyHumanArmies } from './fourArmyControl';
import type { FourArmyCommand, FourArmyState } from './fourArmyEngine';
import { fourArmyExperienceVerifier } from './fourArmyExperience';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { FOUR_ARMY_FILE_BYTES, FOUR_RESEARCH_FORMAT } from './fourArmySaveMetadata';
import {
  FOUR_ARMY_CHECKPOINT_INTERVAL,
  FOUR_ARMY_COMMAND_LIMIT,
  isFourArmySpectatorEnvelope,
  matchesFourArmyMap,
  runFourArmyVerification,
  type FourArmySpectatorSave,
  type FourArmyVerificationProgress,
  type VerifiedFourArmySave,
} from './fourArmySpectatorSave';
import { parseBoundedJson } from './jsonBoundary';
import { fourArmyParticipants } from './smallBattle';
import type { GameResult } from './types';

export interface FourResearchOrigin {
  index: number;
  army: FourArmyId;
  /** Derived from verified commands. This snapshot is never read from a file. */
  state: FourArmyState;
}
export type VerifiedFourResearch = VerifiedFourArmySave & { origin: FourResearchOrigin };

const opensTurn = (command?: FourArmyCommand) => command?.type === 'endTurn' || command?.type === 'resume';

/** Search the command prefix only. The destination still has to pass fourResearchActor after seeking. */
export function previousResearchTurn(commands: readonly FourArmyCommand[], position: number): number {
  let at = Math.min(position - 1, commands.length);
  while (at > 0 && !opensTurn(commands[at - 1])) at--;
  return Math.max(0, at);
}

export function fourResearchActor(state: FourArmyState, commands: readonly FourArmyCommand[], index: number): FourArmyId | undefined {
  if (!Number.isSafeInteger(index) || index < 0 || index > commands.length || index >= FOUR_ARMY_COMMAND_LIMIT) return;
  if (state.outcome.type !== 'ongoing' || state.paused || state.round.phase !== 'active' || fourArmyParticipants(state).length < 3) return;
  if (index && !opensTurn(commands[index - 1])) return;
  const actor = state.round.order[state.round.index];
  return actor && state.alive.includes(actor) ? actor : undefined;
}

const fail = (): GameResult<never> => ({ ok: false, error: '3・4軍研究対局の形式または分岐位置が不正です。' });
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Uses the current configurable schema, but never embeds a resumable normal save. Verify before writing. */
export function encodeFourResearch(save: FourArmySpectatorSave, branchIndex: number): GameResult<string> {
  if (save.format !== 'ministr-four-army-configurable' || !('experience' in save)) return fail();
  try {
    const { archive } = save;
    const text = JSON.stringify({
      ...save,
      format: FOUR_RESEARCH_FORMAT,
      researchVersion: 1,
      branchIndex,
      archive: { ...archive, payload: { ...archive.payload, commands: packFourArmyCommands(archive.payload.commands) } },
    });
    return new TextEncoder().encode(text).byteLength <= FOUR_ARMY_FILE_BYTES ? { ok: true, value: text } : fail();
  } catch {
    return fail();
  }
}

/** A prefix may have belonged to other controllers. Only the continuation has a fixed human.
 * Replay once for the fork, checkpoints, visibility witnesses and final-state comparison. */
function* verify(text: string): Generator<FourArmyVerificationProgress, GameResult<VerifiedFourResearch>> {
  const bounded = parseBoundedJson(text, FOUR_ARMY_FILE_BYTES, 1_000_000);
  if (!bounded.ok || !record(bounded.value)) return fail();
  const { branchIndex: index, researchVersion, archive, ...fields } = bounded.value;
  if (
    fields.format !== FOUR_RESEARCH_FORMAT ||
    researchVersion !== 1 ||
    typeof index !== 'number' ||
    !Number.isSafeInteger(index) ||
    index < 0 ||
    !record(archive) ||
    !record(archive.payload)
  )
    return fail();
  const log = unpackFourArmyCommands(archive.payload.commands);
  if (!log.ok || index > log.value.length || index >= FOUR_ARMY_COMMAND_LIMIT) return fail();
  const save: unknown = { ...fields, format: 'ministr-four-army-configurable', archive: { ...archive, payload: { ...archive.payload, commands: log.value } } };
  if (!isFourArmySpectatorEnvelope(save) || save.format !== 'ministr-four-army-configurable' || !('experience' in save) || !matchesFourArmyMap(save)) return fail();
  const humans = fourArmyHumanArmies(save.controllers);
  if (humans.length !== 1) return fail();
  if ('controlHistory' in save && (save.controlHistory.events.length || FOUR_ARMY_IDS.some((a) => save.controlHistory.initial[a] !== save.controllers[a]))) return fail();
  const { commands } = save.archive.payload;
  if (commands.slice(index).some((c) => (c.type === 'surrender' || c.type === 'cancelReservation') && c.actor !== humans[0])) return fail();
  const manifest = save.experience;
  if (Object.values(manifest.sightings).some((rows) => rows.some((s) => s.at < index)) || Object.values(manifest.events).some((rows) => rows.some((at) => at <= index)))
    return fail();
  const history = fourArmyExperienceVerifier(manifest, commands);
  let origin: FourResearchOrigin | undefined;
  const verifier = verifyFourArmyArchive(save.archive, 65536, (state, at) => {
    if (at === index) {
      const army = fourResearchActor(state, commands, index);
      if (army && army === humans[0]) origin = { army, index, state };
    }
    history.visit(state, at);
  });
  const checkpoints: FourArmyCheckpoint[] = [];
  let step = verifier.next();
  while (!step.done) {
    if (step.value.position % FOUR_ARMY_CHECKPOINT_INTERVAL === 0) checkpoints.push(step.value);
    yield { ...step.value, total: commands.length };
    step = verifier.next();
  }
  if (!step.value.ok || !origin) return fail();
  const experience = history.finish();
  if (!experience.ok) return experience;
  return { ok: true, value: { save, checkpoints, origin, experience: experience.value } };
}

export function parseFourResearch(text: string): GameResult<VerifiedFourResearch> {
  try {
    const tasks = verify(text);
    let task = tasks.next();
    while (!task.done) task = tasks.next();
    return task.value;
  } catch {
    return fail();
  }
}
export async function verifyFourResearchAsync(text: string, current: () => boolean, progress?: (done: number, total: number) => void) {
  try {
    return await runFourArmyVerification(verify(text), current, progress);
  } catch {
    return fail();
  }
}
