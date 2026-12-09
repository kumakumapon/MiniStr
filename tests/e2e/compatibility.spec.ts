import { openEditorJson, openTitlePanel } from './helpers/titleNavigation';
import { expect, test } from '@playwright/test';
import { crossingScenarioData } from '../crossing.fixture';
import { createCampaignProgress, NORTH_CORRIDOR_ID, NORTH_CORRIDOR_PROGRESS_KEY, recordCampaignVictory } from '../../src/game/campaign';
import { valueOf } from '../../src/game/operations.fixture';
import { freePlayCapacityData } from '../../src/game/freePlayUnitLimit.fixture';
import { FREE_PLAY_RULE_VERSION } from '../../src/game/types';

for (const width of [1280, 390]) {
  test(`shows and enforces the free-play unit ceiling at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript((map) => {
      localStorage.setItem('ministr.locale', 'en');
      localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [map], history: [] }));
    }, freePlayCapacityData);
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto('/');
    await page.locator(`.title-map-card[data-map-id="${freePlayCapacityData.id}"]`).click();
    await expect(page.locator('#briefing-unit-limit')).toHaveAttribute('data-unit-limit', '32');
    await page.locator('#begin-operation').click();
    await page.locator(width === 390 ? '#mobile-production' : '#open-production').click();
    const menu = page.locator('#production-menu');
    await expect(menu.locator('[data-unit-count="31"]')).toHaveAttribute('data-unit-limit', '32');
    await menu.locator('.produce-infantry').click();
    await expect(menu.locator('[data-unit-count="32"]')).toHaveAttribute('data-unit-limit', '32');
    await expect(menu.locator('#production-facility')).toHaveValue('2,0');
    await expect(menu.locator('.produce-infantry')).toBeDisabled();
    await expect(menu.locator('.produce-infantry')).toHaveAccessibleName(/Unit limit reached/i);
    await menu.screenshot({ path: info.outputPath(`systems-free-play-unit-ceiling-${width}.png`) });
    await page.locator('#production-menu-close').click();
    await page.locator('#save').click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
    expect(saved.initialState.ruleVersion).toBe(FREE_PLAY_RULE_VERSION);
    expect(saved.commands.map((command: { type: string }) => command.type)).toEqual(['produce']);
  });
}

test('title speed, half-size map and disabled spectator skip work together', async ({ page }) => {
  // Keep the 4x CPU timer deterministic while exercising the visible controls.
  const now = new Date('2026-10-22T00:00:00Z');
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1_000));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openTitlePanel(page, 'settings');
  await page.locator('#title-cpu-speed').focus();
  await page.locator('#title-cpu-speed').selectOption('4');
  await page.clock.runFor(50);
  await expect(page.locator('#title-cpu-speed')).toBeFocused();
  await page.locator('#title-board-zoom').focus();
  await page.locator('#title-board-zoom').selectOption('50');
  await page.clock.runFor(50);
  await expect(page.locator('#title-board-zoom')).toBeFocused();
  await openTitlePanel(page, 'home');
  await page.locator('.title-map-card[data-map-id="skirmish"]').click();
  await page.locator('input[name="match-mode"][value="spectate"]').check();
  await page.locator('#begin-operation').click();
  await expect(page.locator('#cpu-speed')).toHaveValue('4');
  await expect(page.locator('.board')).toHaveAttribute('data-zoom', '50');
  await expect(page.locator('#skip-cpu')).toBeDisabled();
  await page.locator('#spectate-toggle').click();
  for (let step = 0; step < 6 && (await page.locator('#board-zoom-out').isEnabled()); step++) await page.locator('#board-zoom-out').click();
  await expect(page.locator('.board')).toHaveAttribute('data-zoom', '50');
  expect((await page.locator('.tile').first().boundingBox())!.width).toBe(22);
  await page.locator('#open-title').click();
  await openTitlePanel(page, 'settings');
  await expect(page.locator('#title-cpu-speed')).toHaveValue('4');
  await expect(page.locator('#title-board-zoom')).toHaveValue('50');
  await page.locator('#title-cpu-speed').selectOption('0.5');
  await page.locator('#title-board-zoom').selectOption('auto');
  await openTitlePanel(page, 'home');
  await page.locator('#title-resume').click();
  await expect(page.locator('#cpu-speed')).toHaveValue('0.5');
  await expect(page.locator('.board')).toHaveAttribute('data-zoom', '100');
  await page.locator('#spectate-toggle').click();
  await expect(page.locator('#skip-cpu')).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('starts sea and air practice while keeping the basic training entry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#title-training')).toBeVisible();
  await page.locator('#title-sea-air-training').click();
  await expect(page.locator('#briefing-title')).toHaveText('海空の練習');
  await page.locator('#begin-operation').click();
  await page.locator('.tile[data-x="2"][data-y="4"]').click();
  await page.locator('.tile[data-x="2"][data-y="5"]').click();
  await expect(page.locator('#unit-action-menu [data-unit-order="wait"]')).toBeVisible();
});

test.describe('touch practice at 390px', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('keeps the practice board in view and confirms the turn in the app', async ({ page }, info) => {
    let nativeConfirmations = 0;
    page.on('dialog', async (dialog) => {
      nativeConfirmations++;
      await dialog.dismiss();
    });
    await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
    await page.goto('/');
    await page.locator('#title-sea-air-training').tap();
    await page.locator('#begin-operation').tap();
    const viewport = page.locator('#board-viewport');
    expect(await viewport.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    const endTurn = page.locator('#mobile-end');
    await expect(page.locator('#end')).toBeHidden();
    await expect(endTurn).toHaveAccessibleName('End turn');
    const height = (await endTurn.boundingBox())!.height;
    expect(height).toBeGreaterThanOrEqual(40);
    expect(height).toBeLessThan(54);
    await page.locator('#board-zoom-in').tap();
    expect(await viewport.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
    await page.locator('#board-zoom-out').tap();
    await endTurn.tap();
    const confirmation = page.getByRole('dialog', { name: 'End turn' });
    await expect(confirmation).toContainText(/friendly units have not acted/);
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.screenshot({ path: info.outputPath('systems-sea-air-practice-mobile-confirmation.png') });
    await confirmation.getByRole('button', { name: 'Cancel' }).tap();
    await expect(confirmation).toHaveCount(0);
    await expect(endTurn).toBeFocused();
    await expect(page.locator('.turn-indicator')).toHaveClass(/\bred\b/);
    await endTurn.tap();
    await confirmation.getByRole('button', { name: 'End turn' }).tap();
    await expect(confirmation).toHaveCount(0);
    expect(nativeConfirmations).toBe(0);
    await expect(page.locator('.turn-indicator')).toHaveClass(/\bblue\b/);
  });

  test('previews the attack before a tapped enemy takes damage', async ({ page }, info) => {
    await page.addInitScript(() => {
      localStorage.setItem('ministr.locale', 'en');
      localStorage.setItem('ministr.battleScene.settings', '{"twoArmy":false,"multiArmy":false}');
    });
    await page.goto('/');
    await page.locator('#title-training').tap();
    await page.locator('#begin-operation').tap();
    await page.locator('.tile[data-x="3"][data-y="1"]').tap();
    const defender = page.locator('.tile[data-x="4"][data-y="1"]');
    const menu = page.locator('#unit-action-menu');
    await defender.tap();
    await expect(menu).toHaveAttribute('data-stage', 'forecast');
    await expect(menu).toContainText('Predicted damage');
    await expect(page.locator('#unit-brief')).toBeHidden();
    await expect(defender.locator('.unit small')).toHaveText('100');
    await page.screenshot({ path: info.outputPath('systems-basic-practice-mobile-attack-preview.png') });
    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('data-stage', 'target');
    await expect(defender.locator('.unit small')).toHaveText('100');
    await defender.tap();
    await menu.getByRole('button', { name: 'Confirm attack' }).tap();
    await expect(menu).toHaveCount(0);
    await expect(page.locator('.status-message')).toHaveText('Attack completed.');
    await expect(defender.locator('.unit small')).not.toHaveText('100');
  });
});

test('prepares the convoy with sea and air forces and resumes its recorded opening', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  const initial = createCampaignProgress('2026-12-05T00:00:00.000Z', NORTH_CORRIDOR_ID);
  const relay = valueOf(recordCampaignVictory(initial, 'north-corridor-relay', 'A'));
  const unlocked = valueOf(recordCampaignVictory(relay, 'north-corridor-rescue', 'B'));
  await page.addInitScript(
    ({ key, unlocked }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(unlocked));
    },
    { key: NORTH_CORRIDOR_PROGRESS_KEY, unlocked },
  );
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto('/');
  await page.locator('#title-campaign').click();
  await expect(page.locator('.campaign-start[data-campaign-id="north-corridor-convoy"]')).toBeEnabled();
  await page.locator('[data-campaign-sea-air]').click();
  await expect(page.locator('#briefing-title')).toHaveText('灯台列島の護送・海空編成');
  await page.locator('#begin-operation').click();
  await page.locator('#match-options-link').click();
  await page.locator('#save').click();
  const opening = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!).initialState);
  expect(opening.scenarioId).toBe('north-corridor-convoy');
  expect(opening.ruleVersion).toBe(15);
  expect(opening.units.find((unit: { id: string }) => unit.id === 'r8')?.kind).toBe('carrier');
  await page.reload();
  await page.locator('#title-continue').click();
  await expect(page.locator('.battlefield-heading h2')).toHaveText('灯台列島の護送・海空編成');
});

test('bridge keyboard confirmation and saved state survive reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#title-editor').click();
  await openEditorJson(page);
  await page.locator('#editor-json').fill(JSON.stringify(crossingScenarioData()));
  await page.locator('#editor-import').click();
  await page.locator('#editor-start').click();
  await page.locator('#begin-operation').click();
  await page.locator('.tile[data-x="3"][data-y="2"]').click();
  await page.locator('#bridge-unit').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#bridge-unit')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.tile[data-x="4"][data-y="2"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#bridge-confirm')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.bridge-marker')).toHaveCount(1);
  await page.locator('#save').click();
  await page.reload();
  await openTitlePanel(page, 'records', true);
  await page.locator('.load-save-slot[data-save-slot="manual"]').click();
  await expect(page.locator('.bridge-marker')).toHaveCount(1);
  await expect(page.locator('.tile[data-x="8"][data-y="4"] .unit')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

for (const viewport of [
  { width: 360, height: 780 },
  { width: 430, height: 850 },
  { width: 844, height: 390 },
]) {
  test(`practice/save/resume at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    page.on('dialog', (dialog) => dialog.accept());
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: '基本操作を練習' }).click();
    await page.locator('#begin-operation').click();
    await page.locator('.tile[data-x="0"][data-y="1"]').click();
    const destination = page.locator('.tile[data-x="0"][data-y="2"]');
    await destination.click();
    await page.locator('#unit-action-menu [data-unit-order="close"]').click();
    await expect(destination).toBeFocused();
    await page.locator('#save').click();
    await expect(page.locator('.status-message')).toContainText('セーブしました');
    await page.locator('#open-title').click();
    await openTitlePanel(page, 'records', true);
    await page.locator('.load-save-slot[data-save-slot="manual"]').click();
    await expect(page.locator('.title-overlay')).toHaveCount(0);
    await expect(page.locator('.tile[data-x="0"][data-y="2"]')).toContainText('歩');
    const overflow = await page.evaluate(() => ({
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      elements: [...document.querySelectorAll<HTMLElement>('body *')]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.right > window.innerWidth + 1 && !element.closest('.board-viewport, .unit-reference');
        })
        .map((element) => ({
          tag: element.tagName,
          class: element.className,
          width: element.getBoundingClientRect().width,
        }))
        .slice(0, 20),
    }));
    expect(overflow.scrollWidth, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.width + 1);
    await page.locator('#open-title').click();
    await openTitlePanel(page, 'records');
    await page.locator('#title-editor').click();
    await page.locator('#editor-start').click();
    await expect(page.locator('.editor-notice')).toContainText('司令部');
    await page.locator('#editor-close').click();
    await expect(page.locator('.title-overlay')).toBeVisible();
    await page.screenshot({
      path: test.info().outputPath('title-verified.png'),
      fullPage: true,
    });
  });
}

test('keyboard navigation and enlarged text retain primary actions', async ({ page }) => {
  await page.goto('/');
  await openTitlePanel(page, 'records');
  const beforeScale = Number.parseFloat(await page.locator('#title-editor').evaluate((element) => getComputedStyle(element).fontSize));
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const afterScale = Number.parseFloat(await page.locator('#title-editor').evaluate((element) => getComputedStyle(element).fontSize));
  expect(afterScale).toBeGreaterThanOrEqual(beforeScale * 1.9);
  await openTitlePanel(page, 'home');
  await page.locator('.title-map-card[data-map-id="skirmish"]').focus();
  await page.keyboard.press('Enter');
  await page.locator('#begin-operation').focus();
  await page.keyboard.press('Enter');
  const tile = page.locator('.tile[data-x="0"][data-y="1"]');
  await tile.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('.status-message')).toContainText('移動');
  await page.locator('#save').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.status-message')).toContainText('セーブ');
  await page.locator('#open-title').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#title-resume')).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('keyboard-verified.png'),
    fullPage: true,
  });
});

test('modal keyboard focus stays inside and wraps in both directions', async ({ page }) => {
  await page.goto('/');
  const focusAt = (index: 'first' | 'last') =>
    page.evaluate((which) => {
      const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')!;
      const items = [
        ...dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
      items[which === 'first' ? 0 : items.length - 1]?.focus();
    }, index);
  const isFocused = (index: 'first' | 'last') =>
    page.evaluate((which) => {
      const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')!;
      const items = [
        ...dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
      return document.activeElement === items[which === 'first' ? 0 : items.length - 1];
    }, index);
  await page.evaluate(() => {
    document.body.tabIndex = -1;
    document.body.focus();
  });
  await page.keyboard.press('Tab');
  expect(
    await page.evaluate(() => {
      const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]')!;
      const first = [
        ...dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')[0];
      return document.activeElement === first;
    }),
  ).toBe(true);
  await focusAt('last');
  await page.keyboard.press('Tab');
  expect(await isFocused('first')).toBe(true);
  await page.keyboard.press('Shift+Tab');
  expect(await isFocused('last')).toBe(true);
});

test('editor text edits have live undo and export status is announced', async ({ page }) => {
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#title-editor').click();
  const name = page.locator('#editor-name');
  const original = await name.inputValue();
  await name.fill('Review scenario');
  await expect(page.locator('#editor-undo')).toBeEnabled();
  await page.locator('#editor-undo').click();
  await expect(name).toHaveValue(original);
  await name.fill('Review scenario');
  await page.locator('#editor-export').click();
  await expect(page.locator('#editor-notice')).toBeVisible();
  await expect(page.locator('#editor-notice')).toContainText('JSONを書き出しました');
});

test('editor resize rejects invalid dimensions and lists cropped hold objectives', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#title-editor').click();
  const source = JSON.parse(await page.locator('#editor-json').inputValue()) as {
    board: { width: number; height: number; cells: unknown[] };
    victoryConditions: unknown[];
  } & Record<string, unknown>;
  source.board.width = 32;
  source.board.height = 32;
  source.victoryConditions = [{ type: 'hold', positions: [{ x: 31, y: 31 }], turns: 2 }];
  await openEditorJson(page);
  await page.locator('#editor-json').fill(JSON.stringify(source));
  await page.locator('#editor-import').click();
  await expect(page.locator('#editor-notice')).toContainText('JSONを反映しました');

  await page.locator('#editor-width').fill('1');
  await page.locator('#editor-resize').click();
  await expect(page.locator('#editor-notice')).toContainText('2〜32の整数');
  await expect(page.locator('#editor-width')).toHaveValue('32');

  await page.locator('#editor-width').fill('12');
  await page.locator('#editor-height').fill('9');
  await page.locator('#editor-resize').click();
  await expect(page.locator('#editor-notice')).toContainText('(32, 32)');
  await expect(page.locator('#editor-notice')).toContainText('勝利条件を修正');
});

test('dense 32×32 editor boards render within the interactive budget', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await openTitlePanel(page, 'records');
  await page.locator('#title-editor').click();
  const source = JSON.parse(await page.locator('#editor-json').inputValue()) as {
    board: { width: number; height: number; fill?: string; cells: unknown[] };
  } & Record<string, unknown>;
  source.board = {
    width: 32,
    height: 32,
    fill: 'plain',
    cells: Array.from({ length: 32 * 32 }, (_, index) => [index % 32, Math.floor(index / 32), 'forest']),
  };
  await openEditorJson(page);
  await page.locator('#editor-json').fill(JSON.stringify(source));
  const started = await page.evaluate(() => performance.now());
  await page.locator('#editor-import').click();
  await expect(page.locator('.editor-tile')).toHaveCount(32 * 32);
  const elapsedMs = await page.evaluate((start) => performance.now() - start, started);
  console.info(`Dense 32×32 editor render: ${elapsedMs.toFixed(1)} ms`);
  expect(elapsedMs).toBeLessThan(5_000);
});
