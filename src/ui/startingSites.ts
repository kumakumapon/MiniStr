import { authoredBattlefield, isAuthoredFourSource } from '../game/asymmetricFourSites';
import { armyEmblem } from './fourArmyEmblems';
import {
  asymmetricBoard,
  BALANCED_PASS_LAYOUT_VERSION,
  PASS_APPROACH_LAYOUT_VERSION,
  isAsymmetricSource,
  isFixedFourArmySource,
  isRidgeOrWetland,
  isPassLayout,
  type AsymmetricSource,
  startingSiteResources,
} from '../game/asymmetricBattlefield';
import type { FourArmyId } from '../game/fourArmyFoundation';
import type { FourArmyControllers } from '../game/fourArmyControl';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../game/expandedBattleMap';
import { createLatestFourArmyMap32 } from '../game/fourArmyMap32';
import type { FourArmyMap, FourArmyUnit } from '../game/fourArmyEngine';
import { fourArmyArrival, withoutReserve } from '../game/fourArmyArrival';
import { fourArmyUnentered } from '../game/fourArmyMobilization';
import { fourArmyRuleVersion } from '../game/fourArmyRules';
import { alliedArmies, fourArmyUnitLimit, isExpandedBattle } from '../game/smallBattle';
import { authoredTeamLabel, encirclementTeamName, fourArmyTeamLabel, teamLetterLabel, teamLetters, type MultiplayerMap } from './matchVariants';
import { terrainNames, unitNames } from './labels';
import { getLocale } from './locale';
import { renderMapPreview } from './mapPreview';
import { briefingWaterLegend } from './briefingShell';
import { countedNames, renderBriefingAvailability, renderBriefingLoadout } from './briefingAvailability';
const copy = {
  encirclement: [
    ['北・3つの峠を守る山脈の奥', 'North · holds the ridge behind three mountain passes'],
    ['西・西の峠への街道', 'West · road to the western pass'],
    ['東・東の峠への街道', 'East · road to the eastern pass'],
    ['南・中央の峠へ伸びる道', 'South · road to the central pass'],
  ],
  crown: [
    ['中央・三方に開けた街道網', 'Center · a crossroads with three exposed approaches'],
    ['北西・山林に守られた外縁', 'Northwest · a foothold behind woods and mountains'],
    ['北東・山沿いの進路', 'Northeast · an approach along the ridge'],
    ['南・北へ延びる街道', 'South · the road north'],
  ],
  river: [
    ['北岸・北の橋頭堡', 'North bank · northern bridgehead'],
    ['西岸道・西の橋への進路', 'Western road · western crossing'],
    ['東岸道・東の橋への進路', 'Eastern road · eastern crossing'],
    ['南岸・中央と東の橋への進路', 'South bank · central and eastern crossings'],
  ],
  tundra: [
    ['北の守備軍・司令部を15ラウンド防衛', 'Northern defender · hold headquarters for 15 rounds'],
    ['西の攻撃軍・西峠から同盟軍と攻める', 'Western attacker · advance through the western pass'],
    ['東の攻撃軍・東峠から同盟軍と攻める', 'Eastern attacker · advance through the eastern pass'],
  ],
  canyon: [
    ['北の峠口・工場手前の山道', 'Northern pass · mountain approaches to the factory'],
    ['西の街道口・中央へ通じる道路', 'Western highway · roads toward the center'],
    ['東の山麓・山沿いの迂回路', 'Eastern foothills · skirt the ridge'],
    ['南の谷口・街道と外周路', 'Southern valley · highway or perimeter route'],
  ],
  marsh: [
    ['北の堤・湿地沿いの工場', 'Northern bank · factory on the wetland edge'],
    ['西の入口・湿地を横切る近道', 'Western approach · shortcut through the marsh'],
    ['東の低地・外周の乾いた道', 'Eastern lowland · dry route around the perimeter'],
    ['南の土手・中央への道路', 'Southern levee · road to the center'],
  ],
} as const;
const themedSites = {
  canyon: [
    ['北・広い峠への西口', 'North · western approach to the broad pass'],
    ['西・中央街道と南の峠への進路', 'West · access to the central highway and southern pass'],
    ['東・中央街道につながる山麓', 'East · foothills leading to the central highway'],
    ['南・狭い峠の東口', 'South · eastern approach to the narrow pass'],
  ],
  marsh: [
    ['北・湿地北縁の周回路', 'North · dry road along the northern edge'],
    ['西・堤道の西口', 'West · western entrance to the causeway'],
    ['東・堤道の東口', 'East · eastern entrance to the causeway'],
    ['南・湿地南縁の周回路', 'South · dry road along the southern edge'],
  ],
} as const;
export function battlefieldTheme(source: unknown) {
  return isAuthoredFourSource(source)
    ? authoredBattlefield(source).theme
    : source === 'tundra'
      ? 'snow'
      : source === 'canyon'
        ? 'desert'
        : source === 'strait'
          ? 'coastal'
          : 'temperate';
}
const cardinalNames = [
  ['北', 'North'],
  ['西', 'West'],
  ['東', 'East'],
] as const;
const cornerNames = [
  ['北西', 'Northwest'],
  ['北東', 'Northeast'],
  ['南東', 'Southeast'],
  ['南西', 'Southwest'],
] as const;

function previewLayout(source: MultiplayerMap, armies: readonly FourArmyId[]) {
  if (isAsymmetricSource(source)) return asymmetricBoard(source, armies, latestExpandedBattleLayout(source, armies.length));
  const sourceMapId = source === 'compact' ? 'skirmish' : source;
  const made =
    sourceMapId === 'wide'
      ? createLatestFourArmyMap32()
      : createExpandedBattleMap({
          sourceMapId,
          participants: armies,
          layoutVersion: latestExpandedBattleLayout(sourceMapId, armies.length),
        });
  if (made.ok) return { board: made.value.board, homes: made.value.capitals, bridges: made.value.bridges ?? [] };
}

function siteFunds(gold: number, en: boolean): string {
  return `<dt>${en ? 'Starting funds' : '初期資金'}</dt><dd>${gold.toLocaleString(en ? 'en-US' : 'ja-JP')}G</dd>`;
}

function siteResources(source: AsymmetricSource, site: number, en: boolean, army: FourArmyId, layoutVersion: number, opening?: FourArmyMap): string {
  const { gold, units, facilities } = startingSiteResources(source, site, layoutVersion);
  const roster = opening ? opening.units.filter((unit) => unit.owner === army).map((unit) => unit.kind) : units.map(([kind]) => kind);
  const properties = opening
    ? opening.board.terrain
        .flat()
        .filter((tile) => tile.owner === army)
        .map((tile) => tile.kind)
    : ['capital' as const, ...facilities.map(([kind]) => kind)];
  const initialUnits = countedNames(roster.map((kind) => unitNames[kind]));
  const buildings = countedNames(properties.map((kind) => terrainNames[kind]));
  return `<dl class="four-site-resources">${siteFunds(opening?.players[army]?.gold ?? gold, en)}<dt>${en ? 'Starting units' : '初期部隊'}</dt><dd>${initialUnits}</dd><dt>${en ? 'Owned properties' : '保有施設'}</dt><dd>${buildings}</dd></dl>`;
}

export function renderStartingSites(
  source: MultiplayerMap,
  armies: readonly FourArmyId[],
  controllers: FourArmyControllers,
  selectedArmy: FourArmyId,
  mode: 'human' | 'custom' | 'spectator',
  teams?: Readonly<Record<FourArmyId, FourArmyId>>,
  participation?: { armies: readonly FourArmyId[]; reservations: Partial<Record<FourArmyId, number>> },
  opening?: FourArmyMap,
  reinforcements: readonly FourArmyUnit[] = [],
): { diagram: string; roster: string } {
  const layout =
    opening && armies.every((army) => opening.capitals[army]) ? { board: opening.board, homes: opening.capitals, bridges: opening.bridges ?? [] } : previewLayout(source, armies);
  if (!layout) return { diagram: '', roster: '' };
  const { homes } = layout;
  const board = opening ? withoutReserve(opening).board : layout.board;
  const bridges = opening?.bridges ?? layout.bridges;
  const reserve = fourArmyArrival(opening?.match);
  const forces = opening
    ? {
        board: opening.board,
        units: opening.units,
        productionRule: 'facility-v2' as const,
        ruleVersion: fourArmyRuleVersion(opening.rules),
        submarines: opening.rules?.version === 2 && opening.rules.tactics,
        reserves: fourArmyUnentered(opening),
        allied: (army: FourArmyId, owner: FourArmyId) => alliedArmies(opening.match, army, owner),
      }
    : undefined;
  const en = getLocale() === 'en';
  const loc = en ? 1 : 0;
  const armyName = (army: FourArmyId) => (en ? `Army ${army.slice(-1)}` : `第${army.slice(-1)}軍`);
  const authored = isAsymmetricSource(source);
  const match = opening?.match;
  const open = isExpandedBattle(match) && match.variant === 'open';
  const layoutVersion = isExpandedBattle(match) ? match.layoutVersion : latestExpandedBattleLayout(source === 'compact' ? 'skirmish' : source, armies.length);
  const names = armies.map((army, i) => {
    if (open && source === 'tundra') return cardinalNames[i]![loc];
    if (open && source === 'delayed-power' && i === 3) return en ? 'South · southern approach' : '南・南部の進路';
    if (isAuthoredFourSource(source)) return authoredBattlefield(source, layoutVersion).regions[i]![loc];
    if ((layoutVersion === BALANCED_PASS_LAYOUT_VERSION || layoutVersion === PASS_APPROACH_LAYOUT_VERSION) && armies.length === 3) {
      if (source === 'canyon' && i === 0) return en ? 'North · broad pass' : '北・広い峠の中央';
      if (source === 'marsh' && i === 1) return en ? 'Southwest · western bank' : '南西・湿地の西岸';
      if (source === 'marsh' && i === 2) return en ? 'Southeast · eastern bank' : '南東・湿地の東岸';
    }
    if (isRidgeOrWetland(source) && isPassLayout(layoutVersion)) return themedSites[source][i]![loc];
    if (authored) return copy[source][i]![loc];
    if (armies.length === 3) return cardinalNames[i]![loc];
    const { x, y } = homes[army];
    return cornerNames[y < board.height / 2 ? (x < board.width / 2 ? 0 : 1) : x < board.width / 2 ? 3 : 2]![loc];
  });
  const teamLabel = (army: FourArmyId, i: number) => {
    if (teams) return teamLetterLabel(teams[army]);
    const label = fourArmyTeamLabel(opening?.match, army);
    if (label) return label;
    if (open) return en ? 'Free-for-all' : '個人戦';
    if (source === 'encirclement') return encirclementTeamName(i === 0);
    if (source === 'tundra') return i === 0 ? (en ? 'Defender' : '守備側') : en ? 'Attackers' : '攻撃側';
    const named = authoredTeamLabel(source, i);
    if (named) return named;
    return en ? 'Free-for-all' : '個人戦';
  };
  const diagramTeams = teams ?? (isExpandedBattle(match) && new Set(Object.values(match.teams)).size < match.participants.length ? match.teams : undefined);
  const isActive = (army: FourArmyId) => !participation || participation.armies.includes(army);
  const role = (army: FourArmyId, i: number) => {
    const round = participation?.reservations[army] ?? (reserve?.army === army ? reserve.round : undefined);
    return [
      armyName(army),
      isActive(army) ? (controllers[army] === 'human' ? (en ? 'Human' : '人間') : 'CPU') : en ? 'Inactive' : '不参加',
      teamLabel(army, i),
      round === undefined ? '' : en ? `Arrival from R${round}` : `第${round}ラウンド以降に参入`,
    ]
      .filter(Boolean)
      .join(' · ');
  };
  const markers = armies
    .map((army, i) => {
      const { x, y } = homes[army];
      const team = diagramTeams?.[army];
      return `<button type="button" id="four-site-marker-${i}" data-site-index="${i}" class="four-site-marker four-army-label ${army}" style="left:${((x + 0.5) / board.width) * 100}%;top:${((y + 0.5) / board.height) * 100}%" aria-pressed="${army === selectedArmy}" aria-label="${names[i]} · ${role(army, i)}">${armyEmblem(army)}<span aria-hidden="true">${army.slice(-1)}</span>${team ? `<span class="four-site-team" aria-hidden="true">${teamLetters[team]}</span>` : ''}</button>`;
    })
    .join('');
  const label = mode === 'human' ? (en ? 'Your army' : '操作する軍') : en ? 'Selected army' : '選択中の軍';
  const picker = `<label>${label}<select id="four-human-army">${armies
    .filter(isActive)
    .sort()
    .map((army) => `<option value="${army}" ${selectedArmy === army ? 'selected' : ''}>${armyName(army)}</option>`)
    .join('')}</select></label>`;
  const rows = armies
    .map((army, i) => {
      const site = authored
        ? `<label>${en ? 'Starting site' : '出発地点'}<select id="four-site-${army}" data-site-army="${army}">${names.map((name, j) => `<option value="${j}" ${i === j ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`
        : `<span>${names[i]}</span>`;
      const controller =
        mode === 'custom' && isActive(army)
          ? `<label>${en ? 'Controller' : '操作担当'}<select id="four-controller-${army}" data-controller="${army}"><option value="human" ${controllers[army] === 'human' ? 'selected' : ''}>${en ? 'Human' : '人間'}</option><option value="cpu" ${controllers[army] === 'cpu' ? 'selected' : ''}>CPU</option></select></label>`
          : '';
      const showsSiteResources = isFixedFourArmySource(source) || (isRidgeOrWetland(source) && isPassLayout(layoutVersion));
      const assets = !isActive(army)
        ? ''
        : forces && opening && army === selectedArmy
          ? renderBriefingLoadout(forces, army, showsSiteResources ? siteFunds(opening.players[army].gold, en) : '') + renderBriefingAvailability(forces, army)
          : showsSiteResources
            ? siteResources(source, i, en, army, layoutVersion, opening)
            : '';
      const count = isActive(army) ? opening?.units.filter((unit) => unit.owner === army).length : undefined;
      const limit = isActive(army) && opening?.setup ? fourArmyUnitLimit(match, opening.setup.unitLimitPerArmy, army, opening.setup.version) : undefined;
      const capacity =
        count === undefined || limit === undefined
          ? ''
          : `<span class="four-site-capacity">${en ? 'Starting units / limit' : '初期部隊数／上限'} <b>${count} / ${limit}</b></span>`;
      return `<li class="four-army-label ${army}" data-start-army="${army}" data-start-units="${count ?? ''}" data-unit-limit="${limit ?? ''}"><strong>${armyEmblem(army)} ${role(army, i)}</strong>${site}${capacity}${assets}${controller}</li>`;
    })
    .join('');
  const hint = authored
    ? en
      ? 'Select an army, then its starting headquarters on the map.'
      : '軍を選び、地図上の司令部を押すと、その軍の出発地点を入れ替えます。'
    : mode === 'human'
      ? en
        ? 'Choose a headquarters on the map to play as its army.'
        : '地図上の司令部を押して、操作する軍を選びます。'
      : en
        ? 'Select a headquarters to inspect its army.'
        : '地図上の司令部を押して、担当する軍を確認できます。';
  const legend = briefingWaterLegend(board.terrain, bridges.length);
  const reinforcementMarkers = reinforcements.flatMap((unit) => (unit.position ? [{ owner: unit.owner, ...unit.position }] : []));
  return {
    diagram: `<div class="briefing-map-viewport" tabindex="0" role="region" aria-label="${en ? 'Battlefield map' : '戦域図'}"><div class="briefing-map-surface four-site-map">${renderMapPreview(board, reinforcementMarkers, battlefieldTheme(source), false, bridges)}${markers}</div></div>${legend ? `<div class="briefing-map-legend">${legend}</div>` : ''}${forces ? renderBriefingAvailability(forces) : ''}`,
    roster: `<fieldset class="four-start-sites"><legend>${en ? 'Starting headquarters' : '出発地点・司令部'}</legend><p class="four-hint">${hint}</p>${picker}<ul>${rows}</ul></fieldset>`,
  };
}
