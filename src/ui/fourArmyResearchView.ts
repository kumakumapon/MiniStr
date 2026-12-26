import type { FourResearchOrigin } from '../game/fourArmyResearch';
import { fourArmyName } from './fourArmyBattleView';
import { getLocale } from './locale';

const text = (ja: string, en: string) => (getLocale() === 'en' ? en : ja);

export function researchSlotTools(): string {
  return `<section class="four-auto-tools four-research-tools">
    <h3>${text('3・4軍研究専用枠', '3 / 4-army research slot')}</h3>
    <p class="four-hint">${text('リプレイを手番開始で一時停止すると、その軍で続きを試せます。専用枠は手動保存のみです。', 'Pause a replay at a turn start to try playing that army. This separate slot is manual only.')}</p>
    <div class="four-buttons">
      <button id="four-research-load">${text('研究を再開', 'Resume research')}</button>
      <button id="four-research-import">${text('研究JSONを読込', 'Import research JSON')}</button>
      <button id="four-research-original">${text('研究枠の原本を書出し', 'Export original research save')}</button>
      <button id="four-research-delete">${text('研究枠を削除', 'Delete research save')}</button>
    </div>
  </section>`;
}

export function researchBanner(origin: FourResearchOrigin, replay: boolean): string {
  const army = fourArmyName(origin.army);
  return `<section id="four-research-banner" class="four-research-bar">
    <div><strong>${text('研究対局', 'Research')} · ${army} · R${origin.state.round.round} · ${text('分岐位置', 'Fork')} ${origin.index}</strong>
    <p>${text('戦績・日替わり・攻略記録の対象外。自動保存なし。', 'No results, daily credit or battlefield records. No autosave.')}</p></div>
    ${
      replay
        ? ''
        : `<button id="four-research-retry">${text('分岐からやり直す', 'Retry from fork')}</button>
    <button id="four-research-save" class="four-primary">${text('研究枠に保存', 'Save research')}</button>`
    }
  </section>`;
}

export function researchForkControls(): string {
  return `<section class="four-research-bar" id="four-research-fork">
    <div><strong>${text('研究対局', 'Research')}</strong>
    <p>${text('全体表示または手番の軍の視点で、手番開始時に停止。ほかの軍はCPUです。', 'Pause at a turn start in Whole board or the active army’s view. Other armies use CPUs.')}</p></div>
    <button id="four-research-previous">${text('直前の手番開始へ', 'Back to turn start')}</button>
    <button id="four-research-start" disabled></button>
  </section>`;
}
