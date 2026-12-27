import { getLocale, translateText } from './locale';
import { escapeHtml } from './strings';

export function renderTurnProgress(title: string, options: { id?: string; hint?: string; action?: string; tone?: string } = {}): string {
  const label = getLocale() === 'en' ? 'Turn progress' : '手番の進行';
  return `<section class="map-turn-status ${escapeHtml(options.tone ?? '')}" aria-label="${label}"><div role="status"><strong${options.id ? ` id="${escapeHtml(options.id)}"` : ''}>${escapeHtml(title)}</strong>${options.hint ? `<p>${escapeHtml(options.hint)}</p>` : ''}</div>${options.action ?? ''}</section>`;
}

interface MatchAction {
  label: string;
  id?: string;
  command?: 'wait' | 'capture' | 'endTurn';
  enabled?: boolean;
  primary?: boolean;
  icon?: string;
  count?: number;
}

export function renderMatchActionBar(actions: readonly MatchAction[]): string {
  const label = getLocale() === 'en' ? 'Quick actions' : 'クイック操作';
  return `<nav class="mobile-action-bar" aria-label="${label}">${actions
    .map(
      (action) =>
        `<button type="button"${action.id ? ` id="${escapeHtml(action.id)}"` : ''}${action.command ? ` data-quick-action="${action.command}"` : ''} class="mobile-action${action.primary ? ' mobile-action-primary' : ''}"${action.enabled === false ? ' disabled' : ''}>${action.icon ? `<span aria-hidden="true">${escapeHtml(action.icon)}</span>` : ''}${escapeHtml(action.label)}${action.count === undefined ? '' : ` <strong>${action.count}</strong>`}</button>`,
    )
    .join('')}</nav>`;
}

/** The mobile action bar uses an in-game confirmation with a safe default. */
export function confirmMobileEndTurn(root: HTMLElement, readyUnits: number, confirm: () => void, opportunities = ''): void {
  if (root.querySelector('#mobile-end-confirmation')) return;
  const dialog = root.ownerDocument.createElement('dialog');
  dialog.id = 'mobile-end-confirmation';
  dialog.setAttribute('aria-labelledby', 'mobile-end-title');
  dialog.setAttribute('aria-describedby', 'mobile-end-detail');
  dialog.innerHTML = `<h2 id="mobile-end-title">${escapeHtml(translateText('ターン終了'))}</h2>
    <p id="mobile-end-detail">${escapeHtml(translateText(`未行動の自軍ユニットが ${readyUnits} 部隊あります。ターンを終了しますか？`))}${opportunities ? `<br>${escapeHtml(opportunities)}` : ''}</p>
    <form method="dialog"><button class="save-action" value="cancel" autofocus>${getLocale() === 'en' ? 'Cancel' : '取消'}</button>
    <button class="end-turn" value="end">${escapeHtml(translateText('ターン終了'))}</button></form>`;
  root.append(dialog);
  // Escape dismisses the dialog. Board shortcuts must not change the selection behind it.
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  dialog.addEventListener('close', () => {
    if (!dialog.isConnected) return;
    dialog.remove();
    if (dialog.returnValue === 'end') confirm();
    else root.querySelector<HTMLElement>('#mobile-end, [data-quick-action="endTurn"]')?.focus({ preventScroll: true });
  });
  dialog.showModal();
}
