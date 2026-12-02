import { expect, it } from 'vitest';
import { legacyCampaignBase, scenarioById, scenarioDefinitionToData } from '../src/game/maps';
import { evaluationScenario } from './tacticsV151Scenario';
it('exchanges armies and roles twice without altering opening turn-order grants or the catalog', () => {
  const source = scenarioById('skirmish')!;
  const before = scenarioDefinitionToData(source);
  const outward = evaluationScenario(source, 'off', 15101);
  const back = evaluationScenario(outward, 'off', 15101, true);
  const restored = evaluationScenario(back, 'off', 15101, true);
  expect(scenarioDefinitionToData(restored)).toEqual(scenarioDefinitionToData(outward));
  expect(back.firstPlayerBonus).toBe(outward.firstPlayerBonus);
  expect(back.secondPlayerBonus).toBe(outward.secondPlayerBonus);
  expect(scenarioDefinitionToData(source)).toEqual(before);
});
it('preserves original layout experiments and applies tactics without altering the newly authored terrain', () => {
  const source = legacyCampaignBase('skirmish')!;
  expect(evaluationScenario(source, 'rules-only').board).toEqual(source.board);
  expect(evaluationScenario(source, 'default').board).not.toEqual(source.board);
  expect(evaluationScenario(source, 'off').tacticalOptions).toBeUndefined();
  expect(evaluationScenario(source, 'rules-only').tacticalOptions).toEqual(evaluationScenario(source, 'default').tacticalOptions);
  const revised = scenarioById('skirmish')!;
  expect(evaluationScenario(revised, 'default').board).toEqual(revised.board);
  expect(() => evaluationScenario(scenarioById('convoy-escort')!, 'default', 15101, true)).toThrow('symmetric');
});
