import { translateText } from './locale';
import { createDeploymentScenario, deploymentBudget, deploymentSlots, type PlayerId, type ScenarioDefinition, type UnitKind } from '../game/classic';
import { unitCost } from '../game/units';
import type { RuleVersion } from '../game/types';
import { unitNames } from './labels';
import { escapeHtml } from './strings';
import { renderPresetControls, type PresetView } from './standaloneSystems';
import { renderDeploymentPositionArea, renderDeploymentPositionChoice, renderDeploymentPositionNote, type DeploymentPositionView } from './deploymentPositions';

export function renderDeployment(
  scenario: ScenarioDefinition,
  choices: Readonly<Record<PlayerId, readonly UnitKind[]>>,
  players: readonly PlayerId[],
  open: boolean,
  notice: string,
  presets?: PresetView,
  positionView?: DeploymentPositionView,
  ruleVersion?: RuleVersion,
): string {
  return `<details class="deployment-panel" id="briefing-deployment" ${open ? 'open' : ''}><summary>${positionView ? escapeHtml(translateText('出撃前編成：兵科・配置・予算')) : '出撃前編成：兵科と予算を確認'}</summary><p>初期配置の各枠で兵科を選べます。未使用の編成予算は開始資金へ加算します。護衛対象と輸送艦は固定。占領用の歩兵系を必要数残してください。</p>${positionView ? renderDeploymentPositionNote() : ''}${players
    .map((side) => {
      // Only canonical army names may be used in IDs and data attributes.
      const player = side === 'blue' ? 'blue' : 'red';
      const slots = deploymentSlots(scenario, player, ruleVersion);
      const budget = deploymentBudget(scenario, player, ruleVersion);
      const selected = choices[player];
      const cost = selected.reduce((sum, kind) => sum + unitCost(kind, ruleVersion), 0);
      const result = createDeploymentScenario(scenario, selected, player, undefined, ruleVersion);
      return `<fieldset><legend data-ui-copy>${player === 'red' ? '赤軍' : '青軍'}の編成（${slots.length}枠）</legend><p class="deployment-budget" aria-live="polite">予算 ${budget}G ／ 使用 ${cost}G ／ 残り ${budget - cost}G</p>${positionView ? renderDeploymentPositionArea(scenario, player, positionView) : ''}${slots.map((slot) => `${positionView ? '<div class="deployment-unit-slot">' : ''}<label class="deployment-slot"><span>${escapeHtml(slot.id)} (${Number(positionView?.placements[player][slot.index]?.x ?? slot.x) + 1}, ${Number(positionView?.placements[player][slot.index]?.y ?? slot.y) + 1})${slot.fixed ? ` ${escapeHtml(translateText('固定部隊'))}` : ''}</span><select data-ui-copy id="briefing-deployment-${player}-${slot.index}" data-deployment-player="${player}" data-deployment-slot="${slot.index}" aria-label="${player === 'red' ? '赤軍' : '青軍'} ${escapeHtml(slot.id)}の出撃兵科" ${slot.fixed ? 'disabled' : ''}>${slot.choices.map((kind) => `<option value="${escapeHtml(kind)}" ${selected[slot.index] === kind ? 'selected' : ''}>${escapeHtml(unitNames[kind])} (${unitCost(kind, ruleVersion)}G)</option>`).join('')}</select></label>${positionView ? renderDeploymentPositionChoice(scenario, player, slot.index, selected[slot.index]!, positionView) : ''}${positionView ? '</div>' : ''}`).join('')}${!result.ok ? `<p class="deployment-error" role="alert">${escapeHtml(result.error)}</p>` : ''}${presets ? renderPresetControls(scenario.id, player, result.ok, presets) : ''}</fieldset>`;
    })
    .join(
      '',
    )}${notice ? `<p class="deployment-error" role="alert">${escapeHtml(notice)}</p>` : ''}<button id="briefing-deployment-reset" class="save-action">既定編成に戻す</button></details>`;
}
