import { describe, expect, it } from 'vitest';
import { maps } from '../game/maps';
import { cardData } from './resultCard';
import { publicBattlefieldName } from './scenarioText';

describe('shareable match totals', () => {
  const armies = ['army1', 'army2', 'army3', 'army4'];
  const context = { title: 'Map', round: 25, winners: ['army2', 'army4'], name: (id: string) => id.toUpperCase(), en: true };
  const stats = {
    armies: armies.map((army, i) => ({ army, kills: i, losses: 0, captures: 1, income: 200, lossCost: 100, byKind: [] })),
    trend: [{ round: 1, index: 0, armies: [...armies].reverse().map((army, i) => ({ army, value: i, units: 1, gold: 0, income: 0, sites: 0 })) }],
    highlights: [],
    awards: [{ type: 'kills' as const, kind: 'infantry' as const, id: 'private-name', value: 2, army: 'army3' }],
  };
  it('keeps team victories and the correct strength series but excludes identifiers', () => {
    const data = cardData(stats, context);
    expect(data.result).toBe('Victory · ARMY2 + ARMY4');
    expect(data.armies.map((a) => a.won)).toEqual([false, true, false, true]);
    expect(data.armies[0]?.strength).toEqual([3]);
    expect(data.armies[2]?.scores).toEqual([2, 0, 1, 200]);
    expect(JSON.stringify(data)).not.toContain('private-name');
    expect(cardData(stats, { ...context, winners: [], en: false }).result).toBe('引き分け');
  });
  it('does not export custom names, including imported snapshots reusing built-in ids', () => {
    const original = maps[0]!;
    expect(publicBattlefieldName(original)).toBe(original.name);
    expect(publicBattlefieldName({ ...original, name: 'private' })).not.toContain('private');
    expect(publicBattlefieldName({ ...original, id: 'custom-personal', name: 'private' })).not.toContain('private');
  });
});
