import type { FourArmyMap } from '../game/fourArmyEngine';
import { FOUR_ARMY_UNIT_CEILING } from '../game/fourArmySetup';
import { allowsManualFourArmyHandicap, fourArmyHandicapRequests, fourArmyOpeningResources, MANUAL_HANDICAP_GOLD_LIMIT, unevenFourArmyTeams } from '../game/fourArmyHandicap';
import { defendingFourArmy, isExpandedBattle } from '../game/smallBattle';
import { fourArmyTeamLabel, teamLetterLabel } from './matchVariants';
import { getLocale } from './locale';
import { unitNames } from './labels';
import { escapeHtml } from './strings';

export function renderFourArmyHandicap(base: FourArmyMap, opening: FourArmyMap): { controls: string; preview: string } {
  const match = opening.match;
  if (!isExpandedBattle(match) || !allowsManualFourArmyHandicap(match)) return { controls: '', preview: '' };
  const en = getLocale() === 'en';
  const text = (ja: string, english: string) => (en ? english : ja);
  const uneven = unevenFourArmyTeams(match);
  const previewVisible = uneven || match.handicap?.mode === 'manual';
  const handicap = match.handicap;
  const requests = fourArmyHandicapRequests(base, handicap);
  const option = (value: string, current: string, label: string) => `<option value="${value}" ${current === value ? 'selected' : ''}>${label}</option>`;
  const teamName = ({ team, members }: (typeof requests)[number]) => escapeHtml(fourArmyTeamLabel(match, members[0]!) ?? teamLetterLabel(team));
  const fields =
    handicap?.mode === 'manual'
      ? `<div class="four-handicap-fields">${requests
          .map((request) => {
            const { team, extraGold, extraUnits, removeUnits } = request;
            return `<fieldset><legend>${teamName(request)}</legend>
      <label>${text('追加資金（G）', 'Extra funds (G)')}<input id="four-handicap-gold-${team}" data-handicap-team="${team}" data-handicap-amount="gold" type="number" min="0" max="${MANUAL_HANDICAP_GOLD_LIMIT}" step="1" value="${extraGold}"></label>
      <label>${text('初期部隊数の増減', 'Starting unit adjustment')}<input id="four-handicap-units-${team}" data-handicap-team="${team}" data-handicap-amount="units" aria-describedby="four-handicap-unit-help" type="number" min="${-FOUR_ARMY_UNIT_CEILING}" max="${FOUR_ARMY_UNIT_CEILING}" step="1" value="${extraUnits - removeUnits}"></label></fieldset>`;
          })
          .join(
            '',
          )}<p id="four-handicap-unit-help" class="four-hint">${text('チーム全体の初期部隊数を調整します。正の数で追加、負の数で削減します。', 'Enter a positive number to add units or a negative number to remove units from the team.')}</p></div>`
      : '';
  const scoring =
    uneven && match.roundLimit !== undefined && !defendingFourArmy(match)
      ? `<label>${text('期限判定の集計', 'Round-limit scoring')}<select id="four-deadline-scoring">${option('total', match.deadlineScoring ?? 'total', text('拠点数・残存HPの合計', 'Total properties and remaining HP'))}${option('gains', match.deadlineScoring ?? 'total', text('開始時からの増減', 'Changes since deployment'))}</select></label>`
      : '';
  const mode = handicap?.mode ?? 'none';
  const status = uneven ? '' : `<p id="four-handicap-status" class="four-hint">${text('人数差なし', 'Teams are the same size')}</p>`;
  const auto = uneven ? option('auto', mode, text('自動で少数側を支援', 'Support smaller teams automatically')) : '';
  const controls = `<div class="four-handicap-controls">${status}<label>${text('同盟ハンデ', 'Alliance handicap')}<select id="four-handicap-mode" aria-describedby="${previewVisible ? 'four-handicap-preview' : 'four-handicap-status'}">${option('none', mode, text('なし', 'None'))}${auto}${option('manual', mode, text('手動', 'Manual'))}</select></label>${fields}${scoring}</div>`;
  if (!previewVisible) return { controls, preview: '' };

  const gold = (value: number) => `${value.toLocaleString(en ? 'en-US' : 'ja-JP')}G`;
  const reserveRound = (army: (typeof match.participants)[number]) =>
    match.reservations?.find((reservation) => reservation.army === army)?.round ?? (match.arrival?.army === army ? match.arrival.round : undefined);
  const rows = requests
    .map((request) => {
      const armyCount = request.members.length;
      const resources = request.members.map((army) => ({ army, before: fourArmyOpeningResources(base, army), after: fourArmyOpeningResources(opening, army) }));
      const unitsBefore = resources.reduce((total, army) => total + army.before.units.length, 0);
      const unitsAfter = resources.reduce((total, army) => total + army.after.units.length, 0);
      const funds = resources.reduce((total, army) => total + army.after.gold, 0);
      const unitKinds = new Map<string, number>();
      for (const { after } of resources) for (const unit of after.units) unitKinds.set(unitNames[unit.kind], (unitKinds.get(unitNames[unit.kind]) ?? 0) + 1);
      const allocations = resources
        .map(({ army, before, after }) => {
          const reserve = reserveRound(army);
          const changes = [
            ...(after.gold > before.gold ? [`+${gold(after.gold - before.gold)}`] : []),
            ...after.units
              .filter((unit) => !before.units.some(({ id }) => id === unit.id))
              .map((unit) => `+${unitNames[unit.kind]} (${unit.position!.x + 1}, ${unit.position!.y + 1})`),
            ...before.units
              .filter((unit) => !after.units.some(({ id }) => id === unit.id))
              .map((unit) => `−${unitNames[unit.kind]} (${unit.position!.x + 1}, ${unit.position!.y + 1})`),
          ];
          if (!changes.length) return '';
          const name = text(`第${army.slice(-1)}軍`, `Army ${army.slice(-1)}`);
          const arrival = reserve === undefined ? '' : text(` · 第${reserve}ラウンド以降の参入時`, ` · On arrival from round ${reserve}`);
          return `<li data-handicap-recipient="${army}">${name} · ${changes.join(' · ')}${arrival}</li>`;
        })
        .join('');
      const shortage = request.extraUnits > 0 && unitsAfter - unitsBefore < request.extraUnits;
      const protectedUnits = request.removeUnits > 0 && unitsBefore - unitsAfter < request.removeUnits;
      const reason = request.alreadySupported
        ? text('初期部隊の価値と施設収入が最多側以上のため、自動支援はありません。', 'Starting unit value and income already match or exceed the largest team.')
        : shortage
          ? text(
              `増援 ${unitsAfter - unitsBefore}／${request.extraUnits}。空きマス・部隊上限・購入価格の上限を反映しました。`,
              `Reinforcements ${unitsAfter - unitsBefore}/${request.extraUnits} after space, unit limits and the value budget.`,
            )
          : protectedUnits
            ? text(
                `部隊を ${unitsBefore - unitsAfter}／${request.removeUnits} 削減。各軍に占領部隊と輸送に必要な部隊を残します。`,
                `Removed ${unitsBefore - unitsAfter}/${request.removeUnits} units. Each army retains capture and required transport units.`,
              )
            : '';
      return `<li data-handicap-preview-team="${request.team}" data-handicap-gold="${funds}" data-handicap-units="${unitsAfter}"><strong>${teamName(request)} · ${text(`${armyCount}軍`, armyCount === 1 ? '1 army' : `${armyCount} armies`)}</strong>
      <p>${text('初期資金', 'Starting funds')} ${gold(request.gold)} → ${gold(funds)} · ${text('部隊', 'Units')} ${unitsBefore} → ${unitsAfter} · ${text('初回収入', 'First income')} ${gold(request.income)}</p>
      ${reason ? `<p class="four-hint">${reason}</p>` : ''}${allocations ? `<ul>${allocations}</ul>` : ''}
      <details><summary>${text('初期部隊の内訳', 'Starting units by type')}</summary><p>${[...unitKinds].map(([name, count]) => `${name} ×${count}`).join(' · ')}</p></details></li>`;
    })
    .join('');
  return {
    controls,
    preview: `<section id="four-handicap-preview" class="four-handicap-preview" aria-labelledby="four-handicap-preview-heading"><h3 id="four-handicap-preview-heading">${text('チーム別の開始条件', 'Team starting conditions')}</h3><ul>${rows}</ul></section>`,
  };
}
