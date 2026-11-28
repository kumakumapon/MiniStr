import { expect, test } from '@playwright/test';

const autoSave = 'ministr.fourArmy.autosave';

test('a waiting human can cancel a reserved army on mobile and reload its public status', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('[data-map-id="multiplayer:delayed-power"]').click();
  await page.locator('#four-human-army').selectOption('army4');
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-manage-arrival').check();
  await expect(page.locator('#four-arrival-army4')).toHaveValue('reserve');
  await page.locator('[data-reservation-round="army4"]').fill('5');
  await page.locator('[data-reservation-round="army4"]').press('Tab');
  await page.locator('#four-start').click();
  await expect(page.locator('.four-reservation-status')).toContainText('第5ラウンド以降');
  await expect(page.locator('.four-reservation-status')).not.toContainText('第8ラウンド');
  await expect(page.locator('#four-board .unit')).toHaveCount(0);
  await page.locator('[data-cancel-reservation="army4"]').click();
  await expect(page.locator('.four-reservation-status')).toContainText('予約取消');
  await expect(page.locator('[data-cancel-reservation="army4"]')).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate((key) => {
        const save = JSON.parse(localStorage.getItem(key) ?? '{}');
        return { version: save.schemaVersion, cancelled: save.archive?.payload.state.mobilization?.cancelled };
      }, autoSave),
    )
    .toEqual({ version: 8, cancelled: ['army4'] });
  await page.screenshot({ path: info.outputPath('arrival-cancelled-mobile.png') });
  await page.reload();
  await page.locator('#title-continue').click();
  await expect(page.locator('.four-reservation-status')).toContainText('予約取消');
});

test('surrender resolves at the round boundary and a rematch restores the reservation', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('[data-map-id="multiplayer:canal-crossroads"]').click();
  await page.locator('#four-mode').selectOption('custom');
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-manage-arrival').check();
  await page.locator('#four-arrival-army3').selectOption('reserve');
  await page.locator('#four-arrival-army4').selectOption('out');
  await page.locator('#four-start').click();
  await page.locator('#four-handoff-start').click();
  await expect(page.locator('#four-board > .tile')).toHaveCount(252);
  await page.locator('#four-surrender').click();
  await expect(page.locator('.four-reservation-status')).toContainText('降伏を予約済み');
  await expect(page.locator('#four-army-info > .army1')).toContainText('生存');
  await page.locator('.hud-status [data-human-action="endTurn"]').click();
  await expect(page.locator('#four-handoff-title')).toContainText('第2軍');
  await page.locator('#four-handoff-start').click();
  await page.locator('.hud-status [data-human-action="endTurn"]').click();
  await expect(page.locator('.four-reservation-status')).toContainText('第2ラウンドの境界で降伏');
  await expect(page.locator('#four-result-host')).toContainText('第2軍');
  await page.screenshot({ path: info.outputPath('surrender-at-boundary.png') });
  await page.locator('.four-playback-options summary').click();
  await page.locator('#four-replay').click();
  await expect(page.locator('#four-position')).toBeVisible();
  await page.locator('#four-replay-end').click();
  await expect(page.locator('.four-reservation-status')).toContainText('第2ラウンドの境界で降伏');
  await page.locator('#four-replay-close').click();
  await page.locator('#four-rematch').click();
  await page.locator('#four-handoff-start').click();
  await expect(page.locator('.four-reservation-status')).toContainText('第4ラウンド以降');
  await expect(page.locator('.four-reservation-status')).not.toContainText('境界で降伏');
});
