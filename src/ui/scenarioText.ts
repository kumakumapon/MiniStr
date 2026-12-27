import { fieldTitle } from '../game/fieldTitles';
import { northCorridorChapters, northCorridorSeaAirConvoy } from '../game/northCorridorMaps';
import { seaAirTraining } from '../game/training';
import { revisedClassicBriefing } from '../game/revisedClassicMaps';
import { generatedHeight } from '../game/mapGenerator';
import { campaignOperations } from '../game/campaignOperations';
import { dailyConditionsForScenario } from '../game/dailyChallenge';
import { dailyTerrainTitle } from '../game/dailyTerrainD5';
import { maps, operationScenarios, scenarioHistory, trainingScenario, type ScenarioDefinition, type VictoryCondition } from '../game/maps';
import { isThemedOperation } from '../game/themedOperations';
import { describeVictoryCondition } from '../game/victory';
import { getLocale, translateGameText } from './locale';

const builtIns = [...maps, ...operationScenarios, trainingScenario, ...[...maps, ...operationScenarios].flatMap((scenario) => scenarioHistory(scenario.id))];
const chapterCopy = [...northCorridorChapters, northCorridorSeaAirConvoy, seaAirTraining];

// Presentation-only corrections keep recorded operation versions and campaign snapshots intact.
const correctedTitles: Readonly<Record<string, readonly [ja: string, en: string]>> = {
  'north-corridor-fortress': ['二稜要塞', 'Twin Ridge Fortress'],
  'north-corridor-works': ['南部の二工区', 'The Two Southern Works'],
  'fighting-withdrawal': ['追撃を振り切れ', 'Outrun the Pursuit'],
  'tactics-supply': ['戦術演習・都市の確保', 'Tactical Exercise: Securing a City'],
};
const themedBriefings: Readonly<Record<string, string>> = {
  'supply-ridge':
    'A two-lane pass through the central ridge connects both supply depots. Hold the depot at (8, 6) with ground units for eight consecutive turns. Blue wins by capturing and holding that depot for two turns. The deadline is 60 rounds. At the start of a turn, depots replenish fuel and all weapon ammunition for ground units on or adjacent to the depot. They provide no repairs, income, or production. Engineers that have neither moved nor acted may fortify a plain tile for 500G, up to four per army. Fortifications grant friendly ground units one defense star and disappear when enemy ground units enter. Keep a capturing unit if you change the deployment, and provide reconnaissance and artillery support.',
  'encirclement-breakout':
    'Blue surrounds Red from the north and south, with tanks guarding the two eastern passes. Evacuate two of the three designated units at the eastern exits at (15, 5) and (15, 8). Clear the passes with your vanguard and resupply during the breakout. A unit that has moved may still evacuate if it has not acted. You lose if fewer than two designated units can escape.',
  'control-coast':
    'Contest the neutral ports on the north and south shores at (7, 3) and (10, 10). Each objective port you own earns one point after both armies finish a round. No garrison is required. Reach 12 points to win. If both sides reach 12 together, the higher score wins and ties continue. Ownership and scores are public. Move infantry along the highways to both shores and support the capture with port supplies and naval gunfire.',
};

function generatedMetadata(scenario: ScenarioDefinition) {
  const match = /^generated-v([123])-(frontline-)?(16|20|24|32)-(none|coast|ocean)-([A-Za-z0-9_-]{1,24})$/.exec(scenario.id);
  if (!match) return undefined;
  const [, version, frontline, width, sea, seed] = match;
  if (Number(width) !== scenario.board.width || generatedHeight(Number(width)) !== scenario.board.height) return undefined;
  const name = `${frontline ? '前線補給・工兵' : '生成戦域'} ${seed}（${scenario.board.width}×${scenario.board.height}）`;
  const base = `生成v1 / seed: ${seed} / ${scenario.board.width}×${scenario.board.height} / 海域: ${sea === 'none' ? 'なし' : sea === 'coast' ? '少なめ' : '多め'}。両軍の地形・施設・初期兵力は180度回転対称。二つの進軍路から敵司令部へ迫れ。後攻補償 +2000G。60ターン終了時に判定する。`;
  const extra = '中立補給所2か所と各軍の工兵を追加。補給所の確保と防御陣地で進軍を支援せよ。内陸河川は生成しない。';
  const heading = version === '1' ? '生成v1' : version === '2' ? `生成v2 / 戦闘seed: ${scenario.battleSeed}` : `生成v3 / 前線補給・工兵 / 戦闘seed: ${scenario.battleSeed}`;
  return {
    name,
    briefing: base.replace('生成v1', heading) + (frontline ? extra : ''),
    english:
      translateGameText(base).replace(
        'Generation v1',
        `Generation v${version}${frontline ? ' / frontline supply and engineers' : ''}${version === '1' ? '' : ` / combat seed: ${scenario.battleSeed}`}`,
      ) + (frontline ? ` ${translateGameText(extra)}` : ''),
  };
}

function isNaturalDailyTitle(id: string, name: string): boolean {
  const daily = dailyConditionsForScenario(id);
  return !!daily && daily.generation !== 'd1' && dailyTerrainTitle(daily.generation, daily.template) === name;
}

/** Translate known app-provided metadata without modifying its saved definition. */
export function scenarioDisplayName(scenario: ScenarioDefinition): string {
  const name = scenario.tacticalOptions ? scenario.name.replace(/ \/ Tactical v[12]$/, '') : scenario.name;
  if (isNaturalDailyTitle(scenario.id, name)) return translateGameText(name);
  const chapter = chapterCopy.find(({ data }) => data.id === scenario.id && data.name === name);
  const canonical = builtIns.filter((entry) => entry.id === scenario.id);
  const corrected = correctedTitles[scenario.id];
  if (corrected && (chapter?.data.briefing === scenario.briefing || canonical.some((entry) => entry.name === name && entry.briefing === scenario.briefing)))
    return corrected[getLocale() === 'en' ? 1 : 0];
  if (getLocale() === 'en' && chapter) return chapter.english[0];
  const operation = campaignOperations[scenario.id];
  return canonical.some((entry) => entry.name === name) || operation?.title === name || generatedMetadata(scenario)?.name === name ? translateGameText(name) : name;
}

export function scenarioDisplayBriefing(scenario: ScenarioDefinition): string {
  if (getLocale() === 'en') {
    if (isNaturalDailyTitle(scenario.id, scenario.name)) return translateGameText(scenario.briefing);
    const chapter = chapterCopy.find(({ data }) => data.id === scenario.id && data.briefing === scenario.briefing);
    if (chapter) return chapter.english[1];
    const revised = revisedClassicBriefing(scenario.id, scenario.briefing);
    if (revised) return revised;
    const themed = themedBriefings[scenario.id];
    if (themed && isThemedOperation(scenario.id, scenario.briefing)) return themed;
  }
  const canonical = builtIns.filter((entry) => entry.id === scenario.id);
  const operation = campaignOperations[scenario.id];
  const orders = operation && `${operation.orders} 別途、敵司令部の占領でも勝利。補給方針：${operation.logistics} 敵軍の作戦：${operation.enemyOrders}`;
  const generated = generatedMetadata(scenario);
  if (getLocale() === 'en' && generated?.briefing === scenario.briefing) return generated.english;
  if (!canonical.some((entry) => entry.briefing === scenario.briefing) && orders !== scenario.briefing) return scenario.briefing;
  if (scenario.id === 'control-crossroads')
    return getLocale() === 'en'
      ? translateGameText(scenario.briefing).replace('Control the designated cities', 'Control the designated cities along the main road')
      : scenario.briefing.replace('指定都市', '幹線沿いの指定都市');
  if (getLocale() === 'en') return translateGameText(scenario.briefing);
  return scenario.briefing
    .replace(/指定部隊 ([rb]\d+(?:・[rb]\d+)*) のうち/g, (_, ids: string) => `指定の${ids.split('・').length}部隊のうち`)
    .replace('護衛対象 r1 の補給車', '護衛対象の補給車')
    .replace('指定歩兵 r2 を', '指定の歩兵を');
}

export function conditionDescription(condition: VictoryCondition, fromOpponent = false): string {
  const en = getLocale() === 'en';
  if (condition.type === 'escort' || condition.type === 'withdraw') {
    const total = condition.unitIds.length;
    if (en) {
      const targets = total === 1 ? 'the designated unit' : `${condition.required} of the ${total} designated units`;
      return fromOpponent ? `The enemy evacuates ${targets} through an exit` : `Evacuate ${targets} through an exit (losing too many targets means defeat)`;
    }
    const targets = total === 1 ? '指定の部隊' : `指定の${total}部隊のうち${condition.required}部隊`;
    return fromOpponent ? `敵軍が${targets}を脱出地点から撤退させる` : `${targets}を脱出地点から撤退させる（対象不足で敗北）`;
  }
  if (!en && !fromOpponent) return condition.type === 'survive' ? `${condition.untilTurn}ラウンド開始まで生存する` : describeVictoryCondition(condition);
  switch (condition.type) {
    case 'eliminate':
      return fromOpponent ? (en ? 'All your units are eliminated' : '自軍の部隊が全滅する') : 'Eliminate all enemy units';
    case 'captureCapital':
      return fromOpponent ? (en ? 'Your headquarters is captured' : '自軍の司令部を占領される') : 'Capture enemy headquarters';
    case 'hold': {
      if (!en) return `敵軍が${describeVictoryCondition(condition)}`;
      const action = condition.requireOwnership
        ? fromOpponent
          ? 'The enemy captures the designated property, then holds it'
          : 'Capture the designated property, then hold it'
        : fromOpponent
          ? 'The enemy holds the designated location'
          : 'Hold the designated location';
      return `${action}${condition.groundOnly ? ' with ground units' : ''} for ${condition.turns} consecutive turns`;
    }
    case 'survive':
      return en ? `${fromOpponent ? 'The enemy survives' : 'Survive'} to the start of round ${condition.untilTurn}` : `敵軍が${condition.untilTurn}ラウンド開始まで生存する`;
    case 'score':
      return en ? `${fromOpponent ? 'The enemy earns' : 'Earn'} ${condition.target} points` : `敵軍がスコア${condition.target}を獲得する`;
    case 'control':
      if (!en) return `敵軍が指定拠点の所有でラウンド終了時に加点し、${condition.target}点に到達する`;
      return fromOpponent
        ? `The enemy earns points for owned objectives at the end of each round and reaches ${condition.target} points`
        : `Earn points for owned objectives at the end of each round and reach ${condition.target} points`;
  }
}

/** Use publisher titles only. Author text and generator seeds stay off the exported image. */
export function publicBattlefieldName(scenario: ScenarioDefinition): string {
  const title = scenario.name.replace(/ \/ Tactical v[12]$/, '');
  if (
    builtIns.some((m) => m.id === scenario.id && m.name === title) ||
    chapterCopy.some((m) => m.data.id === scenario.id && m.data.name === title) ||
    isNaturalDailyTitle(scenario.id, title)
  )
    return scenarioDisplayName(scenario);
  return fieldTitle(scenario) ?? (getLocale() === 'en' ? 'Two-army match' : '2軍対局');
}
