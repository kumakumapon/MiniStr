import { afterEach, describe, expect, it } from 'vitest';
import {
  legacyCampaignBase,
  maps,
  northCorridorScenarioById,
  operationScenarios,
  scenarioDefinitionToData,
  scenarioHistory,
  trainingScenario,
  type VictoryCondition,
} from '../game/maps';
import { northCorridorStages } from '../game/campaign';
import { campaignOperations } from '../game/campaignOperations';
import { generateSymmetricMap, generateSymmetricMapV1, generateSymmetricMapV2 } from '../game/mapGenerator';
import { tacticalScenario } from '../game/tacticalMaps';
import { setLocale } from './locale';
import { conditionDescription, scenarioDisplayBriefing, scenarioDisplayName } from './scenarioText';

const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
afterEach(() => setLocale('ja'));

describe('scenario display localization', () => {
  it('translates tactical variants while preserving custom names and their snapshots', () => {
    setLocale('en');
    const variant = tacticalScenario(maps[0]!);
    expect(scenarioDisplayName(variant)).toBe('Green Border');
    expect(scenarioDisplayName(tacticalScenario({ ...maps[0]!, name: '利用者の作戦' }))).toBe('利用者の作戦');
    expect(variant.name).toBe('緑の国境');
    const historicalVariant = tacticalScenario(legacyCampaignBase('skirmish')!);
    expect(historicalVariant.name).toBe('緑の国境 / Tactical v2');
    expect(scenarioDisplayName(historicalVariant)).toBe('Green Border');
    expect(scenarioDisplayName({ ...variant, name: '緑の国境 / Tactical v1' })).toBe('Green Border');
    expect(scenarioDisplayName({ ...variant, name: '利用者の作戦 / Tactical v1' })).toBe('利用者の作戦');
  });
  it('keeps the original title when the version suffix belongs to an authored map name', () => {
    const custom = { ...maps[0]!, id: 'custom-heading', name: '練習 / Tactical v1' };
    expect(scenarioDisplayName(custom)).toBe(custom.name);
    expect(scenarioDisplayName(tacticalScenario(custom))).toBe(custom.name);
  });

  it('shows evacuation counts and briefing orders in each language while preserving saved IDs and user text', () => {
    for (const locale of ['ja', 'en'] as const) {
      setLocale(locale);
      const targets = operationScenarios.filter((scenario) => scenario.victoryConditions.some((c) => c.type === 'escort' || c.type === 'withdraw'));
      expect(targets.length).toBeGreaterThan(0);
      for (const scenario of targets) {
        const snapshot = JSON.stringify(scenarioDefinitionToData(scenario));
        expect(scenarioDisplayBriefing(scenario)).not.toMatch(/\br\d+\b/);
        for (const condition of scenario.victoryConditions) {
          if (condition.type !== 'escort' && condition.type !== 'withdraw') continue;
          expect(conditionDescription(condition)).not.toMatch(/\br\d+\b/);
          if (condition.unitIds.length > 1) {
            expect(conditionDescription(condition)).toContain(
              locale === 'en'
                ? `${condition.required} of the ${condition.unitIds.length} designated units`
                : `指定の${condition.unitIds.length}部隊のうち${condition.required}部隊`,
            );
          }
        }
        expect(JSON.stringify(scenarioDefinitionToData(scenario))).toBe(snapshot);
        const authored = { ...scenario, briefing: '指定部隊 r2・r3 のうち1部隊を任意に選ぶ' };
        expect(scenarioDisplayBriefing(authored)).toBe(authored.briefing);
      }
    }
  });

  it('translates every built-in name and briefing without changing scenario snapshots', () => {
    setLocale('en');
    for (const scenario of [
      ...maps,
      ...operationScenarios,
      trainingScenario,
      ...[...maps, ...operationScenarios].flatMap((entry) => scenarioHistory(entry.id)),
      ...northCorridorStages.map((stage) => northCorridorScenarioById(stage.scenarioId)!),
    ]) {
      const snapshot = JSON.stringify(scenarioDefinitionToData(scenario));
      expect(scenarioDisplayName(scenario), scenario.id).not.toMatch(japanese);
      expect(scenarioDisplayBriefing(scenario), scenario.id).not.toMatch(japanese);
      expect(JSON.stringify(scenarioDefinitionToData(scenario))).toBe(snapshot);
    }
  });

  it('corrects published operation names and routes while keeping the saved copy intact', () => {
    const cases = [
      [northCorridorScenarioById('north-corridor-fortress')!, '二稜要塞', 'Twin Ridge Fortress'],
      [northCorridorScenarioById('north-corridor-works')!, '南部の二工区', 'The Two Southern Works'],
      [operationScenarios.find(({ id }) => id === 'fighting-withdrawal')!, '追撃を振り切れ', 'Outrun the Pursuit'],
      [operationScenarios.find(({ id }) => id === 'tactics-supply')!, '戦術演習・都市の確保', 'Tactical Exercise: Securing a City'],
    ] as const;
    const crossroads = operationScenarios.find(({ id }) => id === 'control-crossroads')!;
    for (const [locale, column] of [
      ['ja', 1],
      ['en', 2],
    ] as const) {
      setLocale(locale);
      for (const entry of cases) {
        const scenario = entry[0];
        const snapshot = scenarioDefinitionToData(scenario);
        expect(scenarioDisplayName(scenario)).toBe(entry[column]);
        expect(scenarioDefinitionToData(scenario)).toEqual(snapshot);
      }
      expect(scenarioDisplayBriefing(crossroads)).toContain(locale === 'ja' ? '幹線沿いの指定都市' : 'cities along the main road');
    }
  });

  it('translates campaign metadata and preserves custom metadata even under a built-in ID', () => {
    setLocale('en');
    for (const [id, operation] of Object.entries(campaignOperations)) {
      const scenario = maps.find((entry) => entry.id === id)!;
      expect(scenario, id).toBeDefined();
      const prepared = {
        ...scenario,
        name: operation.title,
        briefing: `${operation.orders} 別途、敵司令部の占領でも勝利。補給方針：${operation.logistics} 敵軍の作戦：${operation.enemyOrders}`,
      };
      expect(scenarioDisplayName(prepared)).not.toMatch(japanese);
      expect(scenarioDisplayBriefing(prepared)).not.toMatch(japanese);
    }
    const custom = { ...maps[0]!, name: '占領', briefing: '利用者が書いた作戦の説明' };
    expect(scenarioDisplayName(custom)).toBe(custom.name);
    expect(scenarioDisplayBriefing(custom)).toBe(custom.briefing);
    expect(scenarioDisplayName({ ...custom, id: 'custom-language-test' })).toBe(custom.name);
  });

  it('translates generated v1, v2 and frontline v3 display data while keeping saved definitions', () => {
    setLocale('en');
    for (const generate of [generateSymmetricMapV1, generateSymmetricMapV2, generateSymmetricMap]) {
      const generated = generate({ size: 16, sea: 'coast', seed: 'english-test', preset: 'frontline' });
      if (!generated.ok) throw new Error(generated.error);
      const snapshot = JSON.stringify(scenarioDefinitionToData(generated.value));
      expect(scenarioDisplayName(generated.value)).not.toMatch(japanese);
      expect(scenarioDisplayBriefing(generated.value)).not.toMatch(japanese);
      expect(JSON.stringify(scenarioDefinitionToData(generated.value))).toBe(snapshot);
      const renamed = { ...generated.value, name: '利用者の名前', briefing: '占領' };
      expect(scenarioDisplayName(renamed)).toBe(renamed.name);
      expect(scenarioDisplayBriefing(renamed)).toBe(renamed.briefing);
    }
  });

  it('describes every objective and switches back to the original Japanese', () => {
    const conditions: VictoryCondition[] = [
      { type: 'eliminate' },
      { type: 'captureCapital' },
      { type: 'hold', positions: [{ x: 1, y: 1 }], turns: 3, requireOwnership: true, groundOnly: true },
      { type: 'hold', positions: [{ x: 1, y: 1 }], turns: 2 },
      { type: 'survive', untilTurn: 60 },
      { type: 'score', target: 18 },
      { type: 'control', positions: [{ x: 1, y: 1 }], target: 12 },
      { type: 'escort', unitIds: ['r1'], positions: [{ x: 1, y: 1 }], required: 1 },
      { type: 'withdraw', unitIds: ['r1', 'r3'], positions: [{ x: 1, y: 1 }], required: 2 },
    ];
    setLocale('en');
    for (const condition of conditions) expect(conditionDescription(condition)).not.toMatch(japanese);
    expect(conditionDescription(conditions[2]!)).toContain('3 consecutive turns');
    setLocale('ja');
    expect(conditionDescription(conditions[0]!)).toBe('敵部隊を全滅させる');
    expect(scenarioDisplayName(maps[0]!)).toBe(maps[0]!.name);
  });
});
