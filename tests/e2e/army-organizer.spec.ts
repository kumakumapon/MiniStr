import { expect } from '@playwright/test';
import { test } from './helpers/engineTest';

test('private production queue needs confirmation on the next turn and a favorite focuses without ordering', async ({ page }, info) => {
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('input[name="match-mode"][value="hotseat"]').check();
  await page.locator('#begin-operation').click();
  const assist = page.locator('#classic-assist');
  const menu = assist.locator('[data-assist=organizer]');
  const stars = assist.locator('.army-stars button');
  const book = assist.locator('[data-organize=book]');
  await menu.click();
  const original = await page.evaluate(() => localStorage.getItem('ministr.save.auto'));
  await assist.locator('[data-roster=site]').selectOption('1');
  await expect(assist.locator('[data-roster=kind]')).not.toContainText('歩兵');
  await assist.locator('[data-roster=site]').selectOption('0');
  await expect(assist.locator('[data-roster=kind] option:checked')).toContainText('歩兵');
  await book.click();
  await expect(assist.locator('.army-row')).toContainText('予約中');
  await book.click();
  await expect(assist).toContainText('予約があります');
  await assist.locator('[data-organize=add]').click();
  await expect(stars).toHaveCount(1);
  await assist.screenshot({ path: info.outputPath('systems-organizer-desktop.png') });
  await stars.click();
  await expect(page.locator('.tile.selected')).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem('ministr.save.auto'))).toBe(original);
  for (let turn = 0; turn < 2; turn++) {
    page.once('dialog', (d) => d.accept());
    await page.locator('#end').click();
    await expect(page.locator('#handoff-start')).toBeVisible();
    await expect(stars).toHaveCount(0);
    await page.locator('#handoff-start').click();
    if (!turn) {
      await expect(stars).toHaveCount(0);
      await menu.click();
      await expect(assist.locator('.army-row')).toHaveCount(0);
    }
  }
  await expect(stars).toHaveCount(1);
  await expect(menu).toContainText('期日1件');
  const infantry = page.locator('.tile[data-x="1"][data-y="0"] .unit-infantry');
  await expect(infantry).toHaveCount(0);
  await menu.click();
  page.once('dialog', (d) => d.dismiss());
  await assist.locator('[data-organize=build-0]').click();
  await expect(infantry).toHaveCount(0);
  page.once('dialog', (d) => d.accept());
  await assist.locator('[data-organize=build-0]').click();
  await expect(infantry).toHaveCount(1);
  await expect(menu).not.toContainText('期日1件');
});

test('four-army mobile favorites and reservations stay with the current army', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  await page.goto('/');
  await page.locator('[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-mode').selectOption('custom');
  for (const id of [1, 2, 3, 4]) await page.locator('#four-controller-army' + id).selectOption('human');
  await page.locator('#four-start').click();
  await page.locator('#four-handoff-start').click();
  const assist = page.locator('#four-assist');
  const menu = assist.locator('[data-assist=organizer]');
  await menu.click();
  await assist.locator('[data-organize=add]').click();
  await assist.locator('[data-organize=book]').click();
  await expect(assist).toContainText('Scheduled');
  expect(await assist.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await assist.screenshot({ path: info.outputPath('systems-organizer-mobile.png') });
  await assist.locator('[data-organize=drop-0]').click();
  await expect(assist).not.toContainText('Scheduled');
  await assist.locator('[data-organize=book]').click();
  await assist.locator('.army-stars button').click();
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
  page.on('dialog', (d) => d.accept());
  // Initiative rotates. Army 1 acts last in round two.
  for (let turn = 0; turn < 7; turn++) {
    await page.locator('.hud-status [data-human-action=endTurn]').click();
    await expect(page.locator('#four-handoff-start')).toBeVisible();
    await expect(assist.locator('.army-stars')).toHaveCount(0);
    await page.locator('#four-handoff-start').click();
    if (turn < 6) await expect(assist.locator('.army-stars')).toHaveCount(0);
  }
  await expect(menu).toContainText('Due 1');
  await menu.click();
  await assist.locator('[data-organize=build-0]').click();
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '8');
  await expect(menu).not.toContainText('Due 1');
});
