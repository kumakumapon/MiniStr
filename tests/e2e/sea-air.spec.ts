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
  await cargo.getByLabel('Fighter', { exact: false }).check();
  await cargo.getByLabel('Transport helicopter', { exact: false }).check();
  await cargo.getByRole('button', { name: 'Load selected units' }).click();
  if (!(await cargo.count())) await carrier.click();
  await expect(cargo).toContainText('Cargo 2/2');
  await expect(cargo).toContainText('Fuel');
  await expect(cargo).toContainText('Ammo');
  await cargo.screenshot({ path: info.outputPath('systems-sea-air-two-loaded.png') });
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
  await cargo.locator('select[name="r3"]').selectOption('2,1');
  await cargo.getByRole('button', { name: 'Launch selected aircraft' }).click();
  if (!(await cargo.count())) await carrier.click();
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
    const cargo = page.locator('#four-human-panel .sea-air-cargo');
    await expect(cargo).toContainText('Cargo 1/2');
    await cargo.locator('input[type="checkbox"]').first().check();
    await cargo.getByRole('button', { name: 'Load selected units' }).click();
    if (!(await cargo.count())) await ship.click();
    await expect(cargo).toContainText('Cargo 2/2');
    await cargo.screenshot({ path: info.outputPath(`systems-sea-air-${count}-armies.png`) });
    const saved = await page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave'));
    expect(saved).not.toBeNull();
  });
