import type { uiText } from './strings';
import { englishResources } from './english';

export const formatNumber = new Intl.NumberFormat('en').format;

const japaneseCharacters = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const exactEnglish = new Map(englishResources.filter(([source]) => !/\{\d+\}/.test(source)));
const escapeExpression = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const englishFragments = new RegExp(
  [...exactEnglish.keys()]
    .filter((value) => value.length >= 8)
    .sort((a, b) => b.length - a.length)
    .map(escapeExpression)
    .join('|'),
  'gu',
);
const englishTemplates = englishResources
  .filter(([source]) => /\{\d+\}/.test(source))
  .map(([source, english]) => {
    const captures = new Map<string, number>();
    let groups = 0;
    let previousParameter = false;
    const expression = source
      .split(/(\{\d+\})/)
      .map((part, index, parts) => {
        if (/^\{\d+\}$/.test(part)) {
          // Adjacent fields have no observable boundary. Keep their combined text
          // in the first field instead of creating ambiguous backtracking groups.
          captures.set(part, previousParameter ? 0 : ++groups);
          const numeric = /^\s*(?:ターン|部隊|件|点|回|枠|G\b|HP\b)/.test(parts[index + 1] ?? '');
          const capture = previousParameter ? '' : numeric ? '(-?[0-9][0-9,.]*)' : '([\\s\\S]*?)';
          previousParameter = true;
          return capture;
        }
        if (part) previousParameter = false;
        return escapeExpression(part);
      })
      .join('');
    return { expression: new RegExp(`^${expression}$`, 'u'), english, captures, specificity: source.replace(/\{\d+\}/g, '').length };
  })
  .sort((left, right) => right.specificity - left.specificity);

function englishDisplayText(value: string, owned: boolean, depth = 0): string {
  if (!japaneseCharacters.test(value) || value.length > 8192) return value;
  const text = value.trim();
  const exact = exactEnglish.get(text);
  if (exact !== undefined) return value.replace(text, () => exact);
  for (const template of englishTemplates) {
    if (template.specificity < 2) continue;
    const match = template.expression.exec(text);
    if (!match) continue;
    const translated = template.english.replace(/\{\d+\}/g, (parameter) => {
      const index = template.captures.get(parameter);
      const captured = index ? (match[index] ?? '') : '';
      return owned && depth < 6 ? englishDisplayText(captured, true, depth + 1) : captured;
    });
    return value.replace(text, () => translated);
  }
  if (owned && depth < 6) {
    const composed = text.replace(englishFragments, (fragment) => `${exactEnglish.get(fragment)!}${fragment.endsWith('。') ? ' ' : ''}`);
    if (composed !== text) return value.replace(text, () => englishDisplayText(composed, true, depth + 1));
    const bracketed = text.replace(/（([^（）]*)）/g, (_, inside: string) => ` (${englishDisplayText(inside, true, depth + 1)})`);
    if (bracketed !== text) return value.replace(text, () => englishDisplayText(bracketed, true, depth + 1));
    const parts = text.split(/(?=[、・／：\n])|(?= — )/u);
    if (parts.length > 1)
      return value.replace(text, () =>
        parts
          .map((part) => {
            const translated = englishDisplayText(part, true, depth + 1);
            if (translated !== part) return translated;
            const separated = /^([、・／：\n]+| — )([\s\S]+)$/.exec(part);
            return separated
              ? `${separated[1] === '\n' ? '\n' : separated[1] === '：' ? ': ' : separated[1] === ' — ' ? ' — ' : '; '}${englishDisplayText(separated[2]!, true, depth + 1)}`
              : part;
          })
          .join(''),
      );
    const relation = /^(.*?)の(.*?)$/.exec(text);
    if (relation) return value.replace(text, () => `${englishDisplayText(relation[1]!, true, depth + 1)} ${englishDisplayText(relation[2]!, true, depth + 1)}`);
  }
  return value;
}

// Keep one bounded working set, never an unbounded history of match messages or
// imported prose. Ownership is part of the key: authored names stay verbatim.
const displayCache = new Map<string, string>();
export function englishDisplay(value: string, owned: boolean): string {
  if (!japaneseCharacters.test(value) || value.length > 8192) return value;
  const key = `${Number(owned)}:${value}`;
  const previous = displayCache.get(key);
  if (previous !== undefined) return previous;
  const result = englishDisplayText(value, owned);
  if (displayCache.size >= 512) displayCache.delete(displayCache.keys().next().value!);
  displayCache.set(key, result);
  return result;
}

export const englishUiText: typeof uiText = {
  defaultInstruction: 'Select a unit to give an order.',
  playerTurnTitle: 'Your turn',
  playerTurnHint: 'Give your orders, then end the turn to let the enemy act.',
  enemyTurnTitle: 'Enemy turn: planning and acting',
  enemyTurnPausedTitle: 'Enemy turn: paused',
  enemyTurnHint: 'Moves and production outside your vision remain hidden. Your turn resumes when the enemy finishes.',
  boardEndTurn: 'End turn and let the enemy act',
  turnStopped: 'Another tab changed the data. Back up your data, then reload to continue.',
  enemyTurnComplete: 'The enemy turn has ended.',
  enemyTurnUnseen: 'The enemy turn has ended. No movement or combat was reported within your vision.',
  saveManager: 'Saved games',
  saveSlot: 'New save',
  storageUsage: 'Storage',
  storageWarning: 'Storage is nearly full. Export a backup and remove unused saves or maps.',
  player: 'Player',
  cpu: 'CPU',
  playerVictory: 'Player victory',
  cpuVictory: 'CPU victory',
  resultMap: 'Map',
  resultDifficulty: 'Difficulty',
  resultWinner: 'Winner',
  resultTurns: 'Rounds',
  resultScore: (kills, captures) => `Destroyed ${formatNumber(kills)} / Captured ${formatNumber(captures)}`,
  resultUnavailable: 'The match summary is unavailable.',
  viewReplay: 'View replay',
  exportReplay: 'Export replay',
  campaignTitle: 'Border campaign',
  campaignDescription: (count) => `Complete ${formatNumber(count)} operations, secure supply routes, and carry veteran experience and logistics support into the next battle.`,
  campaignSkirmish: 'Skirmish',
  campaign: 'Campaign',
  close: 'Close',
  victoryConditions: 'Victory conditions',
  defeatConditions: 'Defeat conditions',
  startingGold: 'Starting funds',
  turnLimit: 'Round limit',
  difficulty: 'Difficulty',
  none: 'None',
  beginOperation: 'Start operation',
  beginCampaignOperation: 'Start campaign operation',
  selectedUnitActions: 'Selected unit actions',
  unitBriefTitle: 'Unit information',
  unitBriefPrompt: 'Select a unit to see its weapon, HP, ammunition and fuel here.',
  unitBriefHp: 'HP',
  unitBriefFuel: 'Fuel',
  unitBriefRange: 'Range',
  unitBriefMovement: 'Movement',
  unitBriefUnknown: 'Hidden',
  unitBriefReady: 'Ready',
  unitBriefMoved: 'Moved',
  unitBriefDone: 'Acted',
  unitProduction: 'Production',
  decisionRule: (round) => `After round ${formatNumber(round)}, more properties wins; ties compare remaining unit value; complete ties continue.`,
  decisionVictory: 'Decision victory',
  sideVictory: (side) => `${side} wins`,
  matchMode: 'Match format',
  matchModeCpu: 'Against CPU',
  matchModeHotseat: 'Two players on one device',
  hotseatDifficulty: 'Two players',
  matchModeSpectate: 'Watch CPUs',
  spectateDifficulty: (red, blue) => `Spectating · Red ${red} / Blue ${blue}`,
  spectateDifficultyLegend: 'CPU difficulty',
  spectateRedDifficulty: 'Red CPU',
  spectateBlueDifficulty: 'Blue CPU',
  spectateStarted: 'Spectating started. The CPUs alternate turns.',
  spectatePause: 'Pause spectating',
  spectateWholeBoard: 'Whole board',
  spectateWholeBoardOn: 'Showing both armies without fog.',
  spectateWholeBoardOff: 'Showing the active side’s view.',
  spectateResume: 'Resume spectating',
  spectatePaused: 'Spectating paused. Menus are available.',
  spectateResumed: 'Spectating resumed.',
  spectateSaveToSlot: 'Save to slot',
  spectateCamera: 'Spectator camera',
  spectateFollow: 'Follow acting units',
  spectateFollowOn: 'Following acting units.',
  spectateFollowOff: 'Following stopped. Scroll the map freely.',
  spectateLocate: 'Go to unit',
  spectateChooseUnit: 'Choose a unit to view',
  spectateLocated: (name) => `Centered on ${name}. Following is off.`,
  weapon: 'Weapon',
  ammo: 'Ammo',
  ammoCapacity: 'Ammo capacity',
  ammoEmpty: 'Empty · resupply needed',
  unarmed: 'Unarmed',
  resupply: 'Resupply',
  supplyStock: 'Supply stock',
  resupplyAt: (facilities) => `Fully replenished at owned ${facilities} at turn start`,
  resupplyByApc: '; also beside or aboard an allied APC',
  ammoGuide:
    'Units carry up to two weapons, each with its own power, range and ammunition. Only the fired weapon uses a round. Choose a weapon in unit information; Auto and counterattacks pick the strongest available weapon for the target. Indirect weapons cannot fire after moving, but direct secondary weapons can. Compatible facilities or APCs refill both magazines. Older matches keep one weapon. Landing ships are unarmed.',
  titleKicker: 'TACTICAL COMMAND',
  titleHeading: 'MiniStr',
  titleLead: 'Choose a battlefield to start an operation.',
  titleMapsHeading: 'Choose a battlefield',
  titleMenu: 'Menu',
  titleResume: 'Return to match',
  titleContinue: 'Continue',
  titleCampaign: 'Campaign',
  titleImportReplay: 'Import replay / research JSON',
  titleEditor: 'Map editor',
  titleCustom: 'Custom',
  customMapDelete: 'Delete map',
  customMapDeleteLabel: (name) => `Delete map "${name}"`,
  customMapDeleteConfirm: (name) => `Remove "${name}" from the map list? Your current match, saved matches and replays will be kept.`,
  customMapDeleted: (name) => `Removed "${name}" from the map list.`,
  titleBoard: (width, height) => `${width}×${height}`,
  titleGold: (gold) => `Starting funds ${formatNumber(gold)}G`,
  titleTurnLimit: (turns) => (turns === undefined ? 'No round limit' : `${formatNumber(turns)}-round limit`),
  titleOpen: 'Title',
  titleBackFromBriefing: 'Map selection',
  titleInvalidSave: 'No valid save is available. Back up or remove the invalid entry from the save list.',
  spectateNoSaveDeletion: 'Match saves cannot be deleted while spectating',
  invalidSaveWarning: 'No valid save is available. Export a backup or delete the invalid entry.',
  invalidSaveWarningSpectating: 'Match saves are protected while spectating. Choose a player match to manage them.',
  spectateLoaded: 'Spectated save loaded and paused. Choose Resume spectating to continue.',
  spectateTurnLimit: (turn) => `Paused at round ${formatNumber(turn)}. Resume to continue.`,
  spectateTurnEnded: (side) => `${side} CPU ended its turn.`,
  handoffTitle: (side) => `${side}’s turn`,
  handoffBody: 'Pass the device to the next player. The board stays hidden until they start.',
  handoffStart: 'Start',
};
