import { fieldMissions } from '../game/fieldMissions';
import { quickBattle } from '../game/quickBattle';
import type { ScenarioDefinition } from '../game/maps';
import { renderMapPreview } from './mapPreview';
import { escapeHtml } from './escapeHtml';
import './fieldMenu.css';

export function openFieldMenu(button: HTMLButtonElement, en: boolean, confirm: () => boolean, start: (map: ScenarioDefinition) => void) {
  const t = (ja: string, eng: string) => (en ? eng : ja);
  const maps = [quickBattle(en), ...fieldMissions(en)];
  const captions: Record<string, [string, string]> = {
    'quick-hill-v1': [
      t('短時間対局 · 5〜10分', 'Quick match · 5–10 min'),
      t('各軍4部隊。中央の町を占領して3回連続で守るか、敵を全滅させる。', 'Four units per side. Capture and hold the town for three consecutive turns, or eliminate Blue.'),
    ],
    'field-rescue-v1': [
      t('救出作戦', 'Rescue'),
      t('駆逐艦で航路を開き、輸送ヘリで離島の歩兵を西岸へ連れ戻す。', 'Clear the crossing with a destroyer. Airlift the stranded infantry back to the west shore.'),
    ],
    'field-defense-v1': [t('防衛戦', 'Defense'), t('北と南の峠を塞ぎ、第6ラウンド終了まで司令部を守る。', 'Block both passes and hold headquarters through round 6.')],
    'field-withdraw-v1': [
      t('撤退戦', 'Withdrawal'),
      t('市街地の包囲を突破し、指定3部隊のうち2部隊を北西か南東へ逃がす。', 'Break through the city and evacuate two of three marked units to the northwest or southeast.'),
    ],
  };
  const dialog = document.createElement('dialog');
  dialog.id = 'field-menu';
  dialog.setAttribute('aria-labelledby', 'field-heading');
  dialog.innerHTML = `<header><h2 id="field-heading">${t('短時間対局・特別作戦', 'Quick match & missions')}</h2><button type="button" class="save-action" autofocus>${t('閉じる', 'Close')}</button></header>
  <p>${t('赤軍を指揮して青軍CPUに挑みます。難易度は普通、補給は有限、初期配置は固定です。', 'Lead Red against a normal Blue CPU. Finite supplies and fixed deployment.')}</p>
  <div class="field-grid">${maps
    .map((map) => {
      const [label, summary] = captions[map.id]!;
      const defense = map.victoryConditions.find((c) => c.type === 'survive');
      const limit = defense ? defense.untilTurn - 1 : map.turnLimit;
      return `<button type="button" data-field="${map.id}">
      <span class="field-terrain">${renderMapPreview(map.board, [], map.theme, true)}</span>
      <span class="field-copy"><small>${label}</small><strong>${escapeHtml(map.name)}</strong>
      <span>${summary}</span><span class="field-limit">${map.board.width} × ${map.board.height} · ${t('上限', 'Limit ')}${limit}${t('ラウンド', ' rounds')}</span></span>
      </button>`;
    })
    .join('')}</div>`;
  dialog.querySelector('header button')!.addEventListener('click', () => dialog.close());
  dialog.querySelectorAll<HTMLButtonElement>('[data-field]').forEach((card, i) => {
    card.onclick = () => {
      if (!button.isConnected || !confirm()) return;
      dialog.close();
      start(maps[i]!);
    };
  });
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  const close = () => dialog.close();
  window.addEventListener('pagehide', close, { once: true });
  dialog.onclose = () => {
    window.removeEventListener('pagehide', close);
    dialog.remove();
    if (button.isConnected) button.focus({ preventScroll: true });
  };
  document.body.append(dialog);
  dialog.showModal();
}
