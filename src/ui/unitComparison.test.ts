import { expect, it } from 'vitest';
import { unitKinds } from '../game/units';
import { comparisonKinds, comparisonRows } from './unitComparison';

it('uses the rule-aware catalog, prices, capacity and loadouts', () => {
  const modern = comparisonKinds();
  expect(new Set(modern)).toEqual(new Set(unitKinds));
  expect(comparisonKinds({})).not.toContain('carrier');
  expect(comparisonKinds({ ruleVersion: 17 })).not.toContain('submarine');
  expect(comparisonRows('transportHelicopter', 'destroyer')).toContain('4,000 G');
  expect(comparisonRows('transportHelicopter', 'destroyer')).toContain('爆雷');
  expect(comparisonRows('transportHelicopter', 'destroyer', { ruleVersion: 17 })).not.toContain('爆雷');
  expect(comparisonRows('transportHelicopter', 'carrier', { ruleVersion: 17, transportTrial: 'helicopter-slots-v1' })).toContain('搭載枠</th><td>2</td><td>2</td>');
});
it('compares effective class multipliers for both sides and impossible terrain', () => {
  const match = comparisonRows('infantry', 'tank');
  expect(match).toContain('×0.5</strong> 小銃');
  expect(match).toContain('森林</th><td>1</td><td>2</td>');
  expect(match).toContain('山岳</th><td>2</td><td>—</td>');
  expect(comparisonRows('apc', 'landingShip')).toContain('攻撃不可');
});
