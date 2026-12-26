import { describe, expect, it } from 'vitest';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../ai/fourArmyCpuVersion';
import { exportBackup, previewBackup, previewBackupAsync, restoreBackup } from './backup';
import { applyFourArmyCommand } from './fourArmyEngine';
import { fourResearchFixture } from './fourArmyResearch.fixture';
import { fourResearchActor, parseFourResearch, previousResearchTurn, verifyFourResearchAsync } from './fourArmyResearch';
import { FOUR_ARMY_SAVE_KEYS, FOUR_RESEARCH_KEY, isFourArmySaveKey } from './fourArmySaveMetadata';
import { parseFourArmySpectatorSave } from './fourArmySpectatorSave';
import { parseResearch } from './research';
import type { GameResult } from './types';

function value<T>(r: GameResult<T>) {
  if (!r.ok) throw Error(r.error);
  return r.value;
}
describe('multi-army research', () => {
  it.each([3, 4] as const)('recreates the fork, RNG and independent continuation from verified commands (%i armies)', async (n) => {
    const { start, fork, commands, state, save, raw } = fourResearchFixture(n);
    expect(fourResearchActor(start, commands, 0)).toBe('army1');
    expect(fourResearchActor(fork, commands, 1)).toBe('army2');
    expect(fourResearchActor(state, commands, 2)).toBeUndefined();
    expect(previousResearchTurn(commands, 2)).toBe(1);
    expect(previousResearchTurn(commands, 1)).toBe(0);
    const result = value(parseFourResearch(raw));
    expect(result.origin).toEqual({ state: fork, index: 1, army: 'army2' });
    expect(result.save).toEqual(save);
    expect(value(applyFourArmyCommand(result.origin.state, commands[1]!))).toEqual(state);
    expect(await verifyFourResearchAsync(raw, () => true)).toEqual({ ok: true, value: result });
    expect(await verifyFourResearchAsync(raw, () => false)).toBeUndefined();
    expect(parseFourArmySpectatorSave(raw).ok).toBe(false);
    expect(parseResearch(raw).ok).toBe(false);
    expect(isFourArmySaveKey(FOUR_RESEARCH_KEY)).toBe(false);
  });
  it('requires one fixed human throughout the continuation even for recent controller schemas', async () => {
    const file = JSON.parse(fourResearchFixture(4).raw);
    file.cpuVersion = FOUR_ARMY_LATEST_CPU_VERSION;
    file.schemaVersion = 6;
    file.controlHistory = { initial: structuredClone(file.controllers), events: [] };
    expect(value(parseFourResearch(JSON.stringify(file))).origin.army).toBe('army2');
    file.controlHistory.initial.army2 = 'cpu';
    expect((await verifyFourResearchAsync(JSON.stringify(file), () => true))?.ok).toBe(false);
    expect((await verifyFourResearchAsync('{', () => true))?.ok).toBe(false);
  });
  it('rejects mid-turn, wrong-player and forged branches without taking snapshots from the file', () => {
    const { raw } = fourResearchFixture(4);
    for (const edit of [
      (r: any) => (r.branchIndex = -1),
      (r: any) => (r.branchIndex = 2),
      (r: any) => (r.branchIndex = 3),
      (r: any) => (r.branchIndex = 0),
      (r: any) => (r.researchVersion = 2),
      (r: any) => (r.format = 'ministr-four-army-configurable'),
      (r: any) => (r.origin = { index: 1, state: r.archive.payload.state }),
      (r: any) => (r.controllers.army3 = 'human'),
      (r: any) => (r.controllers.army2 = 'cpu'),
      (r: any) => (r.archive.payload.map.id = 'unknown'),
      (r: any) => r.archive.payload.state.rngSeed++,
      (r: any) => (r.archive.payload.commands = []),
      (r: any) => (r.experience.events.army2 = [1]),
    ]) {
      const v = JSON.parse(raw);
      edit(v);
      expect(parseFourResearch(JSON.stringify(v)).ok, String(edit)).toBe(false);
    }
  });
  it('restores only a verified research envelope in its separate backup slot', async () => {
    const { raw } = fourResearchFixture(3);
    const data = new Map<string, string>([[FOUR_RESEARCH_KEY, raw]]);
    const store = {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
      removeItem: (k: string) => {
        data.delete(k);
      },
    };
    const encoded = value(exportBackup(store));
    data.clear();
    expect(previewBackup(store, encoded).ok).toBe(true);
    const preview = await previewBackupAsync(store, encoded);
    if (!preview?.ok) throw Error('Failed research preview');
    expect(restoreBackup(store, preview.value).ok).toBe(true);
    expect(data.get(FOUR_RESEARCH_KEY)).toBe(raw);
    expect(previewBackup(store, encoded.replace(FOUR_RESEARCH_KEY, FOUR_ARMY_SAVE_KEYS[0])).ok).toBe(false);
    const bad = encoded.replace('ministr-four-army-research', 'invalid');
    expect(restoreBackup(store, bad).ok).toBe(false);
    expect(data.get(FOUR_RESEARCH_KEY)).toBe(raw);
  });
});
