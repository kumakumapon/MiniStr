import { expect, test } from '@playwright/test';
import type { ScenarioData } from '../../src/game/maps';

const scenario: ScenarioData = {
  id: 'sea-air-cargo',
  name: 'Sea air cargo',
  briefing: 'Load the carrier and select a launch destination.',
  theme: 'coastal',
  startingGold: 25000,
  board: {
    width: 8,
    height: 6,
    cells: [
      [2, 2, 'sea'],
      [3, 2, 'sea'],
      [2, 3, 'sea'],
      [4, 3, 'port', 'red'],
      [1, 3, 'airport', 'red'],
    ],
  },
  initialUnits: [
    { kind: 'carrier', owner: 'red', x: 2, y: 2 },
    { kind: 'fighter', owner: 'red', x: 1, y: 2 },
    { kind: 'transportHelicopter', owner: 'red', x: 2, y: 1 },
    { kind: 'infantry', owner: 'blue', x: 7, y: 5 },
  ],
  victoryConditions: [{ type: 'eliminate' }],
  defeatConditions: [{ type: 'eliminate' }],
};

test('boards two aircraft, resumes, and launches only the selected carrier slot', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript((scenario) => {
    localStorage.setItem('ministr.locale', 'en');
    localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [scenario], history: [] }));
  }, scenario);
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="sea-air-cargo"]').click();
  await page.locator('input[name="match-mode"][value="hotseat"]').check();
  await page.locator('#begin-operation').click();
  const carrier = page.locator('.board .tile[data-x="2"][data-y="2"]').first();
  await carrier.click();
  const cargo = page.locator('.sea-air-cargo');
  await expect(cargo).toContainText('Cargo 0/2');
  await cargo.locator('[data-cargo-open="embarkCargo"]').click();
  const sheet = cargo.locator('dialog');
  await expect(sheet.getByRole('button', { name: 'Load selected units' })).toBeDisabled();
  await sheet.getByLabel('Fighter', { exact: false }).check();
  await sheet.getByLabel('Transport helicopter', { exact: false }).check();
  await sheet.getByRole('button', { name: 'Load selected units' }).click();
  await expect(cargo).toContainText('Cargo 2/2');
  await cargo.locator('[data-cargo-open="deployCargo"]').click();
  await expect(sheet.locator('.cargo-rows:visible')).toContainText('Fuel');
  await expect(sheet.locator('.cargo-rows:visible')).toContainText('Ammo');
  await sheet.screenshot({ path: info.outputPath('systems-sea-air-two-loaded.png') });
  await sheet.getByRole('button', { name: 'Close' }).click();
  await page.locator('#end').click();
  await page.locator('#handoff-start').click();
  await page.locator('#end').click();
  await page.locator('#handoff-start').click();
  await page.locator('#save').click();
  await page.reload();
  await page.locator('#title-continue').click();
  await page.locator('#handoff-start').click();
  await carrier.click();
  await expect(cargo).toContainText('Cargo 2/2');
  await cargo.locator('[data-cargo-open="deployCargo"]').click();
  await sheet.locator('select[name="r3"]').selectOption('2,1');
  await expect(sheet.locator('select[name="r2"] option[value="2,1"]')).toHaveAttribute('disabled', '');
  await sheet.getByRole('button', { name: 'Launch selected aircraft' }).click();
  await expect(cargo).toContainText('Cargo 1/2');
  await expect(page.locator('.board .tile[data-x="2"][data-y="1"] .unit-transportHelicopter')).toHaveCount(1);
});

for (const count of [3, 4])
  test(`loads the second landing ship slot in actual ${count}-army play`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
    await page.goto('/');
    await page.locator('.title-map-card[data-map-id="skirmish"]').click();
    await page.locator(`#briefing-match-variants label:has(input[value="${count}"])`).click();
    await page.locator('#four-setup-summary').click();
    await page.locator('#four-map').selectOption('strait');
    await page.locator('#four-start').click();
    const ship = page.locator('#four-board .unit-landingShip.army1').first().locator('..');
    await ship.click();
    const cargo = page.locator('#four-cargo .sea-air-cargo');
    await expect(cargo).toContainText('Cargo 1/2');
    await cargo.locator('[data-cargo-open="embarkCargo"]').click();
    const sheet = cargo.locator('dialog');
    await sheet.locator('input[type="checkbox"]').first().check();
    await sheet.getByRole('button', { name: 'Load selected units' }).click();
    await expect(cargo).toContainText('Cargo 2/2');
    await cargo.screenshot({ path: info.outputPath(`systems-sea-air-${count}-armies.png`) });
    const saved = await page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave'));
    expect(saved).not.toBeNull();
  });

test.describe('touch transport sheets', () => {
  test.use({ hasTouch: true });

  for (const locale of ['ja', 'en'] as const) {
    test(`fits the carrier sheet, preserves choices on rotation, and loads two units in ${locale}`, async ({ page }, info) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.addInitScript(
        ({ locale, scenario }) => {
          localStorage.setItem('ministr.locale', locale);
          localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [scenario], history: [] }));
        },
        {
          locale,
          scenario: {
            ...scenario,
            initialUnits: scenario.initialUnits
              .map((unit) => (unit.kind === 'transportHelicopter' ? { ...unit, kind: 'fighter' } : unit))
              .concat({
                kind: 'fighter',
                owner: 'red',
                x: 3,
                y: 2,
              }),
          },
        },
      );
      page.on('dialog', (dialog) => dialog.accept());
      await page.goto('/');
      await page.locator('.title-map-card[data-map-id="sea-air-cargo"]').tap();
      await page.locator('label:has(input[name="match-mode"][value="hotseat"])').tap();
      await page.locator('#begin-operation').tap();
      const carrier = page.locator('#board-viewport .tile[data-x="2"][data-y="2"]');
      await carrier.tap();
      await page.locator('#open-unit-actions').tap();
      await page.locator('.unit-menu-primary [data-unit-order="cargo-0"]').tap();
      const sheet = page.locator('#classic-cargo-sheet');
      const load = sheet.locator('[data-cargo-action="embarkCargo"]');
      const confirm = load.locator('button[type="submit"]');
      const rows = load.locator('.cargo-choice');
      await expect(load.locator('h2')).toHaveText(locale === 'ja' ? '空母に搭載' : 'Load carrier');
      await expect(confirm).toBeDisabled();
      await expect(rows).toHaveCount(3);
      await expect(rows.first()).toContainText('(2, 3)');
      await rows.first().locator('span').tap();

      for (const [width, height] of [
        [320, 568],
        [360, 640],
        [390, 844],
        [430, 932],
        [667, 375],
      ] as const) {
        await page.setViewportSize({ width, height });
        await expect(rows.first().locator('input')).toBeChecked();
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '125%';
        });
        await sheet.evaluate((el) => {
          el.style.setProperty('--cargo-top', '44px');
          el.style.setProperty('--cargo-bottom', '34px');
          el.style.setProperty('--cargo-left', '18px');
          el.style.setProperty('--cargo-right', '18px');
        });
        const frame = (await sheet.boundingBox())!;
        expect(frame.x).toBeGreaterThanOrEqual(18);
        expect(frame.x + frame.width).toBeLessThanOrEqual(width - 18 + 1);
        expect(frame.y).toBeGreaterThanOrEqual(44);
        expect(frame.y + frame.height).toBeLessThanOrEqual(height - 34 + 1);
        const row = (await rows.first().boundingBox())!;
        expect(row.height).toBeGreaterThanOrEqual(44);
        for (const control of [confirm, load.locator('[data-cargo-close]')]) {
          await expect(control).toBeInViewport();
          expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
        if (width === 320 || width === 667) await page.screenshot({ path: info.outputPath(`systems-carrier-sheet-${locale}-${width}.png`) });
      }
      await rows.nth(1).locator('span').tap();
      await expect(rows.nth(2).locator('input')).toBeDisabled();
      await rows.nth(1).locator('span').tap();
      await expect(rows.nth(2).locator('input')).toBeEnabled();
      await rows.nth(2).locator('span').tap();
      await confirm.tap();
      await expect(sheet).not.toBeVisible();
      await expect(carrier).toBeFocused();
      await expect(page.locator('.sea-air-cargo > strong')).toContainText('2/2');
    });
  }

  test('reaches loading and landing in the four-army operation sheet at a short landscape height', async ({ page }, info) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await page.goto('/');
    await page.locator('.title-map-card[data-map-id="skirmish"]').tap();
    await page.locator('#briefing-match-variants label:has(input[value="4"])').tap();
    await page.locator('#four-setup-summary').tap();
    await page.locator('#four-map').selectOption('strait');
    await page.locator('#four-start').tap();
    const ship = page.locator('#four-board .unit-landingShip.army1').first().locator('..');
    await ship.tap();
    await page.locator('#four-mobile-panel').tap();
    const dock = page.locator('#four-cargo');
    const land = dock.locator('[data-cargo-open="deployCargo"]');
    await expect(land).toBeInViewport();
    await land.tap();
    const sheet = dock.locator('dialog');
    await expect(sheet.locator('form:visible h2')).toHaveText('輸送艦から上陸');
    await sheet.locator('form:visible [data-cargo-close]').tap();
    await expect(land).toBeFocused();
    const load = dock.locator('[data-cargo-open="embarkCargo"]');
    await expect(load).toBeInViewport();
    await load.tap();
    await expect(sheet.locator('form:visible h2')).toHaveText('輸送艦に搭載');
    await sheet.locator('.cargo-choice span').first().tap();
    await page.screenshot({ path: info.outputPath('systems-landing-ship-loading-landscape.png') });
    await sheet.locator('form:visible button[type="submit"]').tap();
    await expect(page.locator('#four-command-panel')).toHaveAttribute('data-sheet', 'closed');
    await expect(ship).toBeFocused();
    await expect(dock.locator('strong').first()).toContainText('2/2');
  });

  test('lands an embarked infantry from the four-army action menu at 360px', async ({ page }, info) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
    await page.goto('/');
    await page.locator('.title-map-card[data-map-id="skirmish"]').tap();
    await page.locator('#briefing-match-variants label:has(input[value="4"])').tap();
    await page.locator('#four-setup-summary').tap();
    await page.locator('#four-map').selectOption('strait');
    await page.locator('#four-start').tap();
    const ship = page.locator('#four-board .unit-landingShip.army1').first().locator('..');
    await ship.tap();
    await page.locator('#four-unit-actions').tap();
    await page.locator('.unit-menu-primary [data-unit-order="cargo-1"]').tap();
    const sheet = page.locator('#four-cargo-sheet');
    const land = sheet.getByRole('button', { name: 'Land selected units' });
    await expect(land).toBeDisabled();
    const destination = sheet.locator('select');
    const first = (await destination.locator('option').nth(1).getAttribute('value'))!;
    const [x, y] = first.split(',');
    const deployed = page.locator(`#four-board .tile[data-x="${x}"][data-y="${y}"] .unit-infantry.army1`);
    await expect(deployed).toHaveCount(0);
    await destination.selectOption(first);
    await page.screenshot({ path: info.outputPath('systems-landing-ship-deploy-360.png') });
    await land.tap();
    await expect(deployed).toHaveCount(1);
    await expect(ship).toBeFocused();
    await expect(page.locator('#four-cargo strong').first()).toContainText('Cargo 0/2');
  });
});
