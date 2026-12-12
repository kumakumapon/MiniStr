import { openTitlePanel } from './helpers/titleNavigation';
import { expect, test, type Page } from '@playwright/test';
import { operation, valueOf } from '../../src/game/operations.fixture';
import { createScenarioInitialState, applyGameCommand, saveGame, type GameCommand, type ScenarioDefinition, type SavedGame } from '../../src/game';
import { combinedTactics } from '../../src/game/tactics';
import { FREE_PLAY_RULE_VERSION } from '../../src/game/types';
import { BATTLE_SCENE_DURATION_MS } from '../../src/ui/battleScene';

// Every case owns its page, clock and saved fixture; distribute independent cases across the existing workers.
test.describe.configure({ mode: 'parallel' });

async function pauseBattleClock(page: Page): Promise<void> {
  const now = new Date('2026-11-01T00:00:00Z');
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
}

function savedOperation(scenario: ScenarioDefinition, commands: GameCommand[]): SavedGame {
  const initial = createScenarioInitialState(scenario);
  const state = commands.reduce((current, command) => valueOf(applyGameCommand(current, command)), initial);
  return valueOf(
    saveGame({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, 'fixture', {
      mapId: scenario.id,
      difficulty: 'normal',
      initialState: initial,
      gameState: state,
      commands,
    }),
  );
}
async function resume(page: Page, saved: SavedGame, locale: string) {
  await page.addInitScript(
    ({ saved, locale }) => {
      localStorage.setItem('ministr.locale', locale);
      if (localStorage.getItem('ministr.save.manual') === null) localStorage.setItem('ministr.save.manual', JSON.stringify(saved));
    },
    { saved, locale },
  );
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await openTitlePanel(page, 'settings');
  await expect(page.locator('#title-tactical-preset')).toBeChecked();
  await openTitlePanel(page, 'home');
  await page.locator('#title-continue').click();
}
const tile = (page: Page, x: number, y: number) => page.locator(`.tile[data-x="${x}"][data-y="${y}"]`);

for (const width of [1280, 390])
  for (const locale of ['ja', 'en']) {
    test(`starts a localized combined-tactics map and saves its snapshot at ${width}/${locale}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript((locale) => localStorage.setItem('ministr.locale', locale), locale);
      page.on('dialog', (dialog) => dialog.accept());
      await page.goto('/');
      await openTitlePanel(page, 'settings');
      await expect(page.locator('#title-tactical-preset')).toBeChecked();
      await openTitlePanel(page, 'home');
      await page.locator('.title-map-card[data-map-id="skirmish"]').click();
      await expect(page.locator('#briefing-supply-mode option[value="unlimited"]')).toBeDisabled();
      await page.locator('#begin-operation').click();
      await expect(page.locator('.tactics-status')).toContainText(locale === 'en' ? 'Next round' : '次ラウンド');
      await page.locator('#save').click();
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
      expect(saved.gameState.ruleVersion).toBe(FREE_PLAY_RULE_VERSION);
      expect(saved.initialState.scenarioSnapshot.tacticalOptions).toEqual(combinedTactics);
      await page.reload();
      await page.locator('#title-continue').click();
      await expect(page.locator('.tactics-status')).toBeVisible();
      await page.locator('.tactics-status summary').click();
      if (locale === 'en') expect(await page.locator('.tactics-status').innerText()).not.toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u);
      if (locale === 'en') await expect(page.locator('.battlefield-heading h2')).toContainText('Green Border');
      await page.screenshot({ path: info.outputPath(`systems-tactics-${width}-${locale}.png`) });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    });

    test(`explicitly starts OFF and preserves that saved match at ${width}/${locale}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript((locale) => localStorage.setItem('ministr.locale', locale), locale);
      page.on('dialog', (dialog) => dialog.accept());
      await page.goto('/');
      await openTitlePanel(page, 'settings');
      await expect(page.locator('#title-tactical-preset')).toBeChecked();
      await page.locator('#title-tactical-preset').uncheck();
      await openTitlePanel(page, 'home');
      await page.locator('.title-map-card[data-map-id="skirmish"]').click();
      await page.locator('#begin-operation').click();
      await expect(page.locator('.tactics-status')).toHaveCount(0);
      await page.locator('#save').click();
      const before = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
      expect(before.initialState.ruleVersion).toBe(FREE_PLAY_RULE_VERSION);
      expect(before.initialState.scenarioSnapshot.tacticalOptions).toBeUndefined();
      await page.reload();
      await openTitlePanel(page, 'settings');
      await expect(page.locator('#title-tactical-preset')).toBeChecked();
      await openTitlePanel(page, 'home');
      await page.locator('#title-continue').click();
      await expect(page.locator('.tactics-status')).toHaveCount(0);
      await page.locator('#save').click();
      const after = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
      expect(after.initialState).toEqual(before.initialState);
      expect(after.commands).toEqual(before.commands);
    });

    for (const kind of ['apc', 'landingShip', 'transportHelicopter'] as const) {
      test(`unloads a moved ${kind} and resumes both spent actions at ${width}/${locale}`, async ({ page }) => {
        const scenario = operation({
          tacticalOptions: { ...combinedTactics },
          board: { width: 9, height: 6, cells: kind === 'landingShip' ? Array.from({ length: 9 }, (_, x) => [x, 2, 'sea']) : [] },
          initialUnits: [
            { kind: 'infantry', owner: 'red', x: 1, y: 1 },
            { kind, owner: 'red', x: 1, y: 2 },
            { kind: 'infantry', owner: 'blue', x: 8, y: 5 },
          ],
          victoryConditions: [{ type: 'eliminate' }],
          defeatConditions: [{ type: 'eliminate' }],
        });
        const commands: GameCommand[] = [
          { type: 'embark', unitId: 'r1', transportId: 'r2' },
          { type: 'endTurn' },
          { type: 'endTurn' },
          { type: 'move', unitId: 'r2', destination: { x: 3, y: 2 } },
        ];
        await page.setViewportSize({ width, height: 844 });
        await resume(page, savedOperation(scenario, commands), locale);
        await tile(page, 3, 2).click();
        await page.locator('#open-unit-actions').click();
        const unload = kind === 'landingShip' ? (locale === 'en' ? 'Land' : '上陸') : locale === 'en' ? 'Unload' : '降車';
        await page.locator('#unit-action-menu').getByRole('button', { name: unload, exact: true }).click();
        const destination = tile(page, 3, 1);
        await expect(destination).toHaveClass(/cargo-board-target/);
        await destination.click();
        await expect(destination.locator('.unit-infantry.red')).toBeVisible();
        // Opening the menu hides the cargo strip and moves the save controls.
        await page.locator('[data-hud-menu]').click();
        await expect(page.locator('#classic-hud-menu')).toHaveAttribute('aria-current', 'true');
        await page.locator('#save').click();
        // Resume seeds a manual save ending in move. Wait for this save to replace it.
        const readSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
        await expect.poll(async () => (await readSave()).commands.at(-1)).toEqual({ type: 'disembark', transportId: 'r2', destination: { x: 3, y: 1 } });
        const saved = await readSave();
        expect(saved.gameState.units.find((u: { id: string }) => u.id === 'r1')).toMatchObject({ position: { x: 3, y: 1 }, hasMoved: true, hasActed: true });
        expect(saved.gameState.units.find((u: { id: string }) => u.id === 'r2')).toMatchObject({ hasMoved: true, hasActed: true });
        await page.reload();
        await page.locator('#title-continue').click();
        await expect(tile(page, 3, 1).locator('.unit.red')).toHaveCount(1);
        await tile(page, 3, 2).click();
        await expect(page.locator('#open-unit-actions')).toBeDisabled();
        await expect(page.locator('[data-cargo-board-unload], .cargo-board-target')).toHaveCount(0);
      });
    }

    test(`shows submarine details only in an explicit full spectator view at ${width}/${locale}`, async ({ page }) => {
      const scenario = operation({
        tacticalOptions: { ...combinedTactics, weather: false },
        board: { width: 9, height: 6, cells: Array.from({ length: 54 }, (_, i) => [i % 9, Math.floor(i / 9), 'sea']) },
        initialUnits: [
          { kind: 'submarine', owner: 'red', x: 1, y: 2 },
          { kind: 'fighter', owner: 'red', x: 3, y: 1 },
          { kind: 'submarine', owner: 'blue', x: 4, y: 2 },
        ],
        victoryConditions: [{ type: 'eliminate' }],
        defeatConditions: [{ type: 'eliminate' }],
      });
      const saved = savedOperation(scenario, [{ type: 'endTurn' }, { type: 'dive', unitId: 'b1' }, { type: 'endTurn' }]);
      await page.setViewportSize({ width, height: 844 });
      await resume(page, { ...saved, mode: 'spectate' }, locale);
      const full = page.locator('#spectate-whole-board');
      if ((await full.getAttribute('aria-pressed')) === 'true') await full.click();
      await expect(tile(page, 4, 2).locator('.unit.blue')).toHaveCount(0);
      await full.click();
      await expect(tile(page, 4, 2).locator('.unit.blue')).toHaveCount(1);
      await page.locator('#spectate-locate-unit').selectOption('b1');
      await expect(page.locator('#unit-brief')).toHaveAttribute('data-unit-id', 'b1');
      await expect(page.locator('.tile-inspector-unit')).toContainText(locale === 'en' ? 'Submarine' : '潜水艦');
      await full.click();
      await expect(tile(page, 4, 2).locator('.unit.blue')).toHaveCount(0);
      await expect(page.locator('#unit-brief')).not.toHaveAttribute('data-unit-id', 'b1');
      await expect(page.locator('.tile-inspector-unit')).toHaveCount(0);
    });

    for (const dismissal of ['skip', 'elapsed'] as const)
      test(`presents simultaneous return fire and saves both magazines after ${dismissal} at ${width}/${locale}`, async ({ page }, info) => {
        const scenario = operation({
          tacticalOptions: { ...combinedTactics, weather: false },
          board: {
            width: 9,
            height: 6,
            cells: [
              [1, 2, 'road'],
              [2, 2, 'road'],
            ],
          },
          initialUnits: [
            { kind: 'tank', owner: 'red', x: 1, y: 2 },
            { kind: 'tank', owner: 'blue', x: 2, y: 2 },
          ],
          victoryConditions: [{ type: 'eliminate' }],
          defeatConditions: [{ type: 'eliminate' }],
        });
        await page.setViewportSize({ width, height: 844 });
        // Keep the scene alive during a slow screenshot; its lifetime has its own check below.
        await pauseBattleClock(page);
        await resume(page, savedOperation(scenario, []), locale);
        await tile(page, 1, 2).click();
        await tile(page, 2, 2).click();
        await expect(page.locator('#battle-scene-title')).toHaveText(locale === 'en' ? 'Simultaneous fire' : '同時射撃');
        if (dismissal === 'skip') {
          await page.screenshot({ path: info.outputPath(`systems-simultaneous-${width}-${locale}.png`) });
          await expect(page.locator('#battle-scene-skip')).toBeVisible();
          await page.locator('#battle-scene-skip').press('Enter');
        } else {
          await page.clock.runFor(BATTLE_SCENE_DURATION_MS - 1);
          await expect(page.locator('#battle-scene-title')).toHaveCount(1);
          await page.clock.runFor(1);
        }
        await expect(page.locator('#battle-scene-title')).toHaveCount(0);
        await page.locator('#save').click();
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
        expect(saved.gameState.units).toHaveLength(2);
        for (const u of saved.gameState.units) {
          expect(u.ammo).toBe(5);
          expect(u.hp).toBeLessThan(100);
        }
      });

    test(`presents a prepared hidden encounter without an automatic counter at ${width}/${locale}`, async ({ page }) => {
      const scenario = operation({
        tacticalOptions: { ...combinedTactics, weather: false },
        board: { width: 9, height: 6, cells: Array.from({ length: 9 }, (_, x) => [x, 2, 'road']) },
        initialUnits: [
          { kind: 'tank', owner: 'red', x: 0, y: 2 },
          { kind: 'infantry', owner: 'blue', x: 5, y: 2 },
        ],
        victoryConditions: [{ type: 'eliminate' }],
        defeatConditions: [{ type: 'eliminate' }],
      });
      const commands: GameCommand[] = [{ type: 'endTurn' }, { type: 'ambush', unitId: 'b1' }, { type: 'endTurn' }];
      await page.setViewportSize({ width, height: 844 });
      await pauseBattleClock(page);
      await resume(page, savedOperation(scenario, commands), locale);
      await tile(page, 0, 2).click();
      await tile(page, 5, 2).click();
      await expect(page.locator('#battle-scene-title')).toHaveText(locale === 'en' ? 'Ambush' : '待伏せ射撃');
      await expect(page.locator('#unit-action-menu')).toHaveCount(0);
      await page.locator('#battle-scene-skip').press('Enter');
      await expect(page.locator('#battle-scene-title')).toHaveCount(0);
      await expect(page.locator('#unit-action-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(tile(page, 4, 2)).toBeFocused();
      await page.locator('#save').click();
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
      expect(saved.gameState.units.find((u: { id: string }) => u.id === 'r1')).toMatchObject({ ammo: 6, position: { x: 4, y: 2 } });
      expect(saved.gameState.units.find((u: { id: string }) => u.id === 'b1')).toMatchObject({ ammo: 8, hp: 100 });
    });

    test(`spends and restores its own dive action at ${width}/${locale}`, async ({ page }) => {
      const scenario = operation({
        tacticalOptions: { ...combinedTactics },
        board: { width: 9, height: 6, cells: Array.from({ length: 54 }, (_, i) => [i % 9, Math.floor(i / 9), 'sea']) },
        initialUnits: [
          { kind: 'submarine', owner: 'red', x: 1, y: 2 },
          { kind: 'submarine', owner: 'blue', x: 8, y: 5 },
        ],
        victoryConditions: [{ type: 'eliminate' }],
        defeatConditions: [{ type: 'eliminate' }],
      });
      await page.setViewportSize({ width, height: 844 });
      await resume(page, savedOperation(scenario, []), locale);
      await tile(page, 1, 2).click();
      await page.locator('#tactical-dive').click();
      await expect(page.locator('#tactical-dive')).toBeDisabled();
      await page.locator('#save').click();
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
      expect(saved.gameState.units[0]).toMatchObject({ submerged: true, diveTurns: 0, hasMoved: true, hasActed: true });
      await page.reload();
      await page.locator('#title-continue').click();
      await tile(page, 1, 2).click();
      await expect(page.locator('#tactical-dive')).toBeDisabled();
      await expect(page.locator('#tactical-dive')).toContainText(locale === 'en' ? 'Surface' : '浮上');
    });

    test(`detects a submerged enemy with sonar after movement and reload at ${width}/${locale}`, async ({ page }, info) => {
      const scenario = operation({
        tacticalOptions: { ...combinedTactics, weather: false },
        board: { width: 9, height: 6, cells: Array.from({ length: 54 }, (_, i) => [i % 9, Math.floor(i / 9), 'sea']) },
        initialUnits: [
          { kind: 'submarine', owner: 'red', x: 1, y: 2 },
          { kind: 'fighter', owner: 'red', x: 3, y: 1 },
          { kind: 'submarine', owner: 'blue', x: 4, y: 2 },
        ],
        victoryConditions: [{ type: 'eliminate' }],
        defeatConditions: [{ type: 'eliminate' }],
      });
      await page.setViewportSize({ width, height: 844 });
      await resume(page, savedOperation(scenario, [{ type: 'endTurn' }, { type: 'dive', unitId: 'b1' }, { type: 'endTurn' }]), locale);
      await expect(tile(page, 4, 2).locator('.unit.blue')).toHaveCount(0);
      await tile(page, 1, 2).click();
      await tile(page, 2, 2).click();
      await expect(tile(page, 4, 2).locator('.unit.blue')).toHaveCount(1);
      await expect(page.locator('#tactical-dive')).toBeDisabled();
      await page.locator('#save').click();
      await page.reload();
      await page.locator('#title-continue').click();
      await expect(tile(page, 4, 2).locator('.unit.blue')).toHaveCount(1);
      await page.screenshot({ path: info.outputPath(`systems-sonar-${width}-${locale}.png`) });
    });
  }

for (const { width, locale } of [
  { width: 1280, locale: 'en' },
  { width: 390, locale: 'ja' },
]) {
  test(`two-army battle preference persists without changing combat ${width}/${locale}`, async ({ page }, info) => {
    const scenario = operation({
      tacticalOptions: { ...combinedTactics, weather: false },
      initialUnits: [
        { kind: 'tank', owner: 'red', x: 1, y: 1 },
        { kind: 'infantry', owner: 'red', x: 0, y: 2 },
        { kind: 'heavyTank', owner: 'blue', x: 2, y: 1 },
        { kind: 'infantry', owner: 'blue', x: 7, y: 3 },
      ],
      victoryConditions: [{ type: 'eliminate' }],
      defeatConditions: [{ type: 'eliminate' }],
    });
    const saved = savedOperation(scenario, []);
    await page.setViewportSize({ width, height: 900 });
    await resume(page, saved, locale);
    await expect(page.locator('#battle-scenes-twoArmy')).toBeChecked();
    await page.locator('#battle-scenes-twoArmy').uncheck();
    await tile(page, 1, 1).click();
    await tile(page, 2, 1).click();
    await expect(page.locator('.battle-scene')).toHaveCount(0);
    await page.locator('#save').click();
    const off = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
    expect(off.gameState).toEqual(valueOf(applyGameCommand(saved.gameState, { type: 'attack', unitId: 'r1', targetId: 'b1' })));
    await page.evaluate((source) => localStorage.setItem('ministr.save.manual', JSON.stringify(source)), saved);
    await page.reload();
    await openTitlePanel(page, 'settings');
    await expect(page.locator('#battle-scenes-twoArmy-title')).not.toBeChecked();
    await page.locator('#battle-scenes-twoArmy-title').check();
    await openTitlePanel(page, 'home');
    await page.locator('#title-continue').click();
    await pauseBattleClock(page);
    await tile(page, 1, 1).click();
    await tile(page, 2, 1).click();
    await expect(page.locator('.battle-scene')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`systems-two-battle-${width}.png`), animations: 'disabled' });
    await page.locator('#battle-scenes-twoArmy-overlay').press('Space');
    await expect(page.locator('.battle-scene')).toHaveCount(0);
    await page.locator('#save').click();
    const on = await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
    expect(on.gameState).toEqual(off.gameState);
    expect(on.commands).toEqual(off.commands);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.battleScene.settings')!))).toEqual({ twoArmy: false, multiArmy: true });
  });
}
