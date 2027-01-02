import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('commander issues one real order, allows undo and stops before ending a standard turn', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#begin-operation').click();
  const button = page.locator('#classic-assist [data-assist=commander]');
  const dialog = page.locator('#commander');
  await button.click();
  await dialog.locator('select').selectOption('offensive');
  await expect(dialog.locator('.commander-hint')).toContainText('前進');
  await page.screenshot({ path: info.outputPath('systems-commander-mobile.png') });
  await expect(page.locator('#undo')).toBeDisabled();
  await dialog.locator('[data-delegate=one]').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#undo')).toBeEnabled();
  await page.locator('#undo').evaluate((e) => (e as HTMLButtonElement).click());
  await expect(page.locator('#undo')).toBeDisabled();
  await button.click();
  await expect(dialog.locator('select')).toHaveValue('offensive');
  await dialog.locator('[data-delegate=rest]').click();
  await expect(dialog.locator('output')).toContainText('委任できる命令はありません', { timeout: 16000 });
  await dialog.locator('[data-delegate=stop]').click();
  await expect(button).toBeVisible();
  await expect(page.locator('#undo')).toBeEnabled();
  await expect(page.locator('.turn-indicator')).toHaveClass(/red/);
});

test('multiplayer delegation remains a human order and leaves control with the same player', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-start').click();
  const button = page.locator('#four-assist [data-assist=commander]');
  await button.click();
  await page.locator('#commander-policy').selectOption('defensive');
  await page.locator('#commander [data-delegate=one]').click();
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '1');
  await expect(page.locator('#four-turn')).toContainText('Your turn');
  await button.click();
  await expect(page.locator('#commander-policy')).toHaveValue('defensive');
  await page.keyboard.press('Escape');
  await expect(page.locator('#commander')).toHaveCount(0);
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '1');
});
for (const multi of [false, true])
  test('delegate only to a saved group · ' + (multi ? 'four' : 'standard'), async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-map-id="skirmish"]').click();
    if (multi) {
      await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
      await page.locator('#four-start').click();
    } else await page.locator('#begin-operation').click();
    const assist = page.locator(multi ? '#four-assist' : '#classic-assist');
    await assist.locator('[data-assist=groups]').click();
    await assist.locator('[data-organize=newgroup]').click();
    await assist.locator('[data-group-name]').fill('先遣隊');
    await assist.locator('[data-group-member]').first().check();
    await assist.locator('[data-organize=savegroup]').click();
    await assist.locator('[data-assist=commander]').click();
    await page.locator('#commander-scope').selectOption('0');
    await page.locator('[data-delegate=one]').click();
    if (multi) await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '1');
    else await expect(page.locator('#undo')).toBeEnabled();
  });
test('direct a multiplayer march along the player’s drawn route', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-start').click();
  const assist = page.locator('#four-assist');
  await assist.locator('[data-assist=plan]').click();
  await assist.locator('[data-plan=route]').click();
  for (const x of [3, 4]) await page.locator(`#four-board .tile[data-x="${x}"][data-y="4"]`).click();
  await assist.locator('[data-assist=close]').click();
  await assist.locator('[data-assist=commander]').click();
  await page.locator('#commander-destination').selectOption('0');
  await page.locator('#commander-mission').selectOption('guard');
  await page.locator('#commander-continue').check();
  await page.screenshot({ path: info.outputPath('systems-commander-route.png') });
  await page.locator('[data-delegate=one]').click();
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '1');
  await page.locator('#commander [data-delegate=stop]').click();
  await assist.locator('[data-assist=commander]').click();
  await expect(page.locator('#commander-continue')).toBeChecked();
  await expect(page.locator('#commander-mission')).toHaveValue('guard');
});

test('priority run skips an invalid objective then issues a march without passing the turn', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('[data-map-id=skirmish]').click();
  await page.locator('#begin-operation').click();
  const assist = page.locator('#classic-assist');
  await assist.locator('[data-assist=plan]').click();
  await assist.locator('[data-plan=defend]').click();
  await page.locator('.board .tile[data-x="3"][data-y="3"]').click();
  await assist.locator('[data-assist=close]').click();
  await assist.locator('[data-assist=commander]').click();
  await page.locator('#commander-destination').selectOption('0');
  for (const mission of ['march', 'capture']) {
    await page.locator('#commander-mission').selectOption(mission);
    await page.locator('#mission-add').click();
  }
  const dialog = page.locator('#commander');
  await expect(dialog.locator('.commander-missions > div')).toHaveCount(2);
  await expect(dialog.locator('.mission-preview svg')).toBeVisible();
  await expect(dialog.locator('.mission-check').first()).toContainText('占領対象外');
  await expect(dialog.locator('.commander-missions').getByRole('button', { name: '実行', exact: true })).toHaveCount(2);
  await expect(dialog.locator('.commander-missions small')).toHaveText(['未実行', '未実行']);
  await dialog.screenshot({ path: info.outputPath('systems-priority.png') });
  const chain = dialog.getByRole('checkbox', { name: /達成・防衛確保/ });
  await expect(chain).not.toBeChecked();
  await chain.check();
  await page.locator('#mission-run').click();
  await expect(dialog.locator('output')).toContainText('占領できない地点');
  await expect(dialog.locator('.commander-missions small').last()).toHaveText('未実行');
  await chain.uncheck();
  await page.locator('#mission-run').click();
  await expect(dialog.locator('output')).toContainText('2. ', { timeout: 15000 });
  await expect(dialog.locator('output')).toContainText('占領できない地点');
  await expect(dialog.locator('.commander-missions small').first()).toContainText('前回');
  await dialog.locator('[data-delegate=stop]').click();
  await expect(page.locator('#undo')).toBeEnabled();
  await expect(page.locator('.turn-indicator')).toHaveClass(/red/);
});
