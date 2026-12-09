import { authoredArmyCounts, authoredBattlefield, authoredFourSources, isAuthoredFourSource } from '../game/asymmetricFourSites';
import { isAsymmetricSource, isFixedFourArmySource, isRidgeOrWetland, RIDGE_AND_WETLAND_LAYOUT_VERSION, type AsymmetricSource } from '../game/asymmetricBattlefield';
import type { FourArmyId } from '../game/fourArmyFoundation';
import { expandedBattleDimensions, isExpandedBattle, type SmallBattle } from '../game/smallBattle';
import { getLocale, localized } from './locale';
import { escapeHtml } from './strings';

export type ArmyCount = 2 | 3 | 4;
export type MultiplayerMap = 'compact' | 'outpost' | 'strait' | 'frontier' | 'wide' | AsymmetricSource;

const displayLanguage = () => (getLocale() === 'en' ? 1 : 0);

const names = localized(
  {
    encirclement: '覇権国と包囲同盟',
    crown: '中央の大国',
    river: '渡河作戦',
    tundra: '凍土の防衛線',
    canyon: '峡谷の関門',
    marsh: '湿地の突破',
    compact: '緑の平原',
    outpost: '中央都市の争奪',
    strait: '交差海峡',
    frontier: '新・四方の前線',
    wide: '四方の前線',
  },
  {
    encirclement: 'Hegemon and Encircling Alliance',
    crown: 'Central Power',
    river: 'River Crossing',
    tundra: 'Frozen Defense Line',
    canyon: 'Canyon Checkpoint',
    marsh: 'Marsh Breakthrough',
    compact: 'Green Plains',
    outpost: 'Contest for the Central Towns',
    strait: 'Cross Strait',
    frontier: 'New Four Fronts',
    wide: 'Four Fronts',
  },
);

const briefings = localized(
  {
    encirclement: '北の覇権国は工場2か所と空港を持ち、山脈の3つの峠を守る。西・東・南の3軍は包囲同盟として通常視界を共有し、それぞれの峠から北へ進む。',
    crown: '中央は複数の都市と放射状の道路を持ち、三方が開けています。外縁の三国は森や山を背に、中央へ進路を取れます。',
    compact: '平原では四方に進軍できます。各軍の司令部近くにある工場と都市から前線を広げます。',
    outpost: '各軍は同格で開戦します。中央に集まる都市と、森の近くにある工場を争います。前哨基地の攻守を楽しむなら「前哨基地強襲・改」を選べます。',
    canyon: '南北に延びる山壁が戦域を分けます。北の広い峠、中央の街道、南の狭い峠から進みます。',
    marsh: '中央の湿地帯を貫く堤道が近道です。部隊によっては外周の乾いた道に回ると進軍しやすくなります。',
    river: '各岸の司令部から川に向かって進みます。橋を押さえると対岸の拠点へ進めます。',
    tundra: '北の守備軍に対し、西と東の攻撃軍がチームを組んで両側の峠から進みます。',
    strait: '入り江と岬が続く海峡です。位置によって陸地と航路の幅が異なります。各軍は港から出発し、橋と航路を使い分けます。',
    frontier: '蛇行する大河が西の氾濫原と東の山林を分けます。北・中央・南の渡河路を使い、前線の工場や都市へ進みます。',
    wide: '斜めに延びる山脈を挟み、西側には湿地、東側には街道と森林があります。四隅の陣地から峠や谷を通って進みます。',
  },
  {
    encirclement:
      'The northern hegemon has two factories and an airport behind three mountain passes. The western, eastern and southern armies form an alliance, share ordinary vision and advance north along separate approaches.',
    crown: 'The central power holds more cities and radial roads, with three exposed approaches. Three border powers can advance from the shelter of woods and mountains.',
    compact: 'Advance across open plains from the factories and towns near each headquarters.',
    outpost: 'All armies begin on equal terms. Fight for central towns and factories near the woods. For an attack on a defended outpost, choose Outpost Assault Revised.',
    canyon: 'A north–south ridge divides the battlefield. Cross at the broad northern pass, along the central highway, or through the narrow southern pass.',
    marsh: 'A causeway cuts across the central marsh. Some units travel more easily along the dry perimeter roads.',
    river: 'Advance from the banks toward the river. Control a bridge to reach properties on the opposite bank.',
    tundra: 'The western and eastern attackers advance through the passes together against the northern defender.',
    strait: 'Bays and headlands form a strait with channels of different widths. Each army starts at a port and can advance by bridge or by sea.',
    frontier: 'A winding river separates the western floodplain from the eastern wooded hills. Cross in the north, center, or south to reach forward factories and towns.',
    wide: 'A diagonal ridge separates western wetlands from eastern roads and woods. Advance from the four corners through the passes and valleys.',
  },
);
const historicalThemeBriefings = localized(
  { canyon: '中央へ向かう街道と、山沿いの迂回路があります。出発地点から進路を選びます。', marsh: '沼地と道路が点在します。足の速い部隊は道路から前線へ進めます。' },
  {
    canyon: 'Choose between roads toward the center and detours along the hills.',
    marsh: 'Scattered swamps and roads shape the approaches. Faster units can advance along the roads.',
  },
);
export function multiplayerBriefing(map: MultiplayerMap, layoutVersion?: number): string {
  if (isAuthoredFourSource(map)) return authoredBattlefield(map, layoutVersion).briefing[displayLanguage()];
  if (isRidgeOrWetland(map) && layoutVersion !== undefined && layoutVersion < RIDGE_AND_WETLAND_LAYOUT_VERSION) return historicalThemeBriefings[map];
  return briefings[map];
}

const independentMaps = ['strait', 'frontier', 'wide', 'crown', 'encirclement'] as const;
export const multiplayerOnlyMaps = [...independentMaps, ...authoredFourSources.filter((source) => source !== 'outpost-assault')] as const;
export const multiplayerMaps = ['compact', 'outpost', 'canyon', 'marsh', 'river', 'tundra', ...independentMaps, ...authoredFourSources] as const;
export const encirclementTeamName = (hegemon: boolean) => (hegemon ? encirclementTeams.hegemon : encirclementTeams.alliance);
const encirclementTeams = localized({ hegemon: '覇権国', alliance: '包囲同盟' }, { hegemon: 'Hegemon', alliance: 'Encircling alliance' });
export const multiplayerName = (map: MultiplayerMap): string => (isAuthoredFourSource(map) ? authoredBattlefield(map).title[displayLanguage()] : names[map]);

export const authoredTeamLabel = (map: unknown, site: number): string | undefined =>
  isAuthoredFourSource(map) ? authoredBattlefield(map).teamNames?.[site]?.[displayLanguage()] : undefined;
export const teamLetters = { army1: 'A', army2: 'B', army3: 'C', army4: 'D' } as const;
export const teamLetterLabel = (team: FourArmyId): string => (displayLanguage() ? 'Team ' : 'チーム') + teamLetters[team];
export function fourArmyTeamLabel(match: SmallBattle | undefined, army: FourArmyId): string | undefined {
  if (!isExpandedBattle(match) || !match.participants.includes(army) || (match.allianceRules !== 1 && new Set(Object.values(match.teams)).size === match.participants.length))
    return;
  if (match.allianceRules === 1 || match.variant === 'open') return teamLetterLabel(match.teams[army]);
  const site = match.siteArmies?.indexOf(army) ?? -1;
  if (match.sourceMapId === 'encirclement') return encirclementTeamName(site === 0);
  if (match.sourceMapId === 'tundra') return (site === 0 ? ['守備側', 'Defender'] : ['攻撃側', 'Attackers'])[displayLanguage()];
  return authoredTeamLabel(match.sourceMapId, site) ?? teamLetterLabel(match.teams[army]);
}
export const fixedTeamFormat = (map: unknown, count = 4): string | undefined => {
  const language = displayLanguage();
  if (map === 'outpost-assault')
    return count === 3 ? ['守備1軍・強襲2軍', '1 defender vs 2 assault armies'][language] : ['守備2軍・強襲2軍', '2 defenders vs 2 assault armies'][language];
  if (map === 'encirclement') return ['覇権国1軍・包囲同盟3軍', '1 hegemon vs 3 allied armies'][language];
  if (map === 'ocean-alliance') return ['海洋同盟2軍・大陸同盟2軍', '2 oceanic vs 2 continental armies'][language];
  if (map === 'sandwiched-alliance') return ['単独2軍・同盟2軍（1対1対2）', 'Two independent armies vs a two-army alliance'][language];
  return undefined;
};
export const multiplayerSize = (map: MultiplayerMap): { width: number; height: number } =>
  map === 'wide' ? { width: 32, height: 32 } : expandedBattleDimensions(map === 'compact' ? 'skirmish' : map);
export const classicVariant = (map: MultiplayerMap): string | undefined =>
  map === 'compact' ? 'skirmish' : map === 'outpost' || map === 'outpost-assault' || (isAsymmetricSource(map) && !isFixedFourArmySource(map)) ? map : undefined;
export const multiplayerVariant = (id: string): MultiplayerMap | undefined =>
  id === 'skirmish' ? 'compact' : id === 'outpost' || id === 'outpost-assault' || (isAsymmetricSource(id) && !isFixedFourArmySource(id)) ? id : undefined;
export const multiplayerCardId = (map: MultiplayerMap): string => `multiplayer:${map}`;

export function armyCountOptions(map: MultiplayerMap): readonly ArmyCount[] {
  return isAuthoredFourSource(map)
    ? authoredArmyCounts(map)
    : map === 'wide' || isFixedFourArmySource(map)
      ? [4]
      : map === 'tundra'
        ? [3]
        : isAsymmetricSource(map)
          ? [3, 4]
          : [2, 3, 4];
}

const labels = localized(
  {
    standard: '通常の2軍',
    two: '2軍（複数軍ルール）',
    three: '3軍',
    four: '4軍',
    label: '参加軍数・規則',
    range: '2〜4軍',
    variable: '3・4軍',
    fixed: '固定4軍',
    defense: '2・3軍',
  },
  {
    standard: 'Standard two-army',
    two: '2 armies (multiplayer rules)',
    three: '3 armies',
    four: '4 armies',
    label: 'Army count and rules',
    range: '2–4 armies',
    variable: '3 or 4 armies',
    fixed: 'Fixed 4 armies',
    defense: '2 or 3 armies',
  },
);

export const armyCountLabel = (map: MultiplayerMap): string =>
  map === 'outpost-assault'
    ? labels.range
    : isAuthoredFourSource(map) && authoredArmyCounts(map).length === 2
      ? labels.variable
      : map === 'wide' || isFixedFourArmySource(map)
        ? labels.fixed
        : map === 'tundra'
          ? labels.defense
          : labels.range;

export function renderMatchVariants(map: MultiplayerMap, current: 'standard' | ArmyCount, id: string): string {
  const variants: { value: string; label: string }[] = armyCountOptions(map).map((count) => ({
    value: String(count),
    label: count === 2 ? labels.two : count === 3 ? labels.three : labels.four,
  }));
  if (classicVariant(map)) variants.unshift({ value: 'standard', label: labels.standard });
  const group = escapeHtml(id);
  return `<fieldset id="${group}" class="match-variants"><legend>${labels.label}</legend>${variants.map(({ value, label }) => `<label><input type="radio" id="${group}-${value}" name="${group}" data-match-variant="${value}" value="${value}" ${value === String(current) ? 'checked' : ''}><span>${label}</span></label>`).join('')}</fieldset>`;
}
