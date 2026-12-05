import { expect, type Page } from '@playwright/test';
import { test } from './helpers/engineTest';
import { fourArmyBattleFixture } from './helpers/fourArmyBattleFixture';
import { applyGameCommand, createScenarioInitialState, saveGame, type GameCommand, type Position } from '../../src/game';
import { operation, valueOf } from '../../src/game/operations.fixture';
import { parseFourArmySpectatorSave } from '../../src/game/fourArmySpectatorSave';

test.use({ hasTouch: true });

const tile = (page: Page, { x, y }: Position) => page.locator(`.board > button.tile[data-x="${x}"][data-y="${y}"]`);
const menu = (page: Page) => page.locator('#unit-action-menu');
const order = (page: Page, action: string) => menu(page).locator(`[data-unit-order="${action}"]`);

async function settings(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('ministr.locale', 'en');
    localStorage.setItem('ministr.battleScene.settings', '{"twoArmy":false,"multiArmy":false}');
    localStorage.setItem('ministr.actionScene.settings', '{"twoArmy":false,"multiArmy":false}');
  });
  page.on('dialog', (dialog) => dialog.accept());
}

async function checkBounds(page: Page) {
  await expect(menu(page)).toBeVisible();
  await expect
    .poll(async () => {
      const bounds = (await menu(page).boundingBox())!;
      const visibleBar = page.locator('.mobile-action-bar:visible');
      const bar = (await visibleBar.count()) ? await visibleBar.boundingBox() : null;
      const { width, height } = page.viewportSize()!;
      return bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= (bar?.y ?? height);
    })
    .toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

for (const { width, height, at, action } of [
  { width: 1280, height: 844, at: { x: 0, y: 1 }, action: 'attack' },
  { width: 320, height: 720, at: { x: 17, y: 1 }, action: 'wait' },
  { width: 390, height: 844, at: { x: 17, y: 12 }, action: 'capture' },
  { width: 667, height: 375, at: { x: 0, y: 12 }, action: 'attack' },
] as const) {
  test(`two-army next action at ${width}×${height} ${action}`, async ({ page }, info) => {
    const desktop = width === 1280;
    const waitOnly = action === 'wait';
    const from = { x: at.x === 0 ? 1 : 16, y: at.y };
    const enemy = waitOnly ? { x: 0, y: 13 } : { x: at.x, y: at.y === 1 ? 0 : 13 };
    const scenario = operation({
      board: { width: 18, height: 14, cells: waitOnly ? [] : [[at.x, at.y, 'city']] },
      initialUnits: [
        { kind: 'infantry', owner: 'red', ...from },
        { kind: 'infantry', owner: 'red', x: 8, y: 7 },
        { kind: 'infantry', owner: 'blue', ...enemy },
      ],
      victoryConditions: [{ type: 'eliminate' }],
      defeatConditions: [{ type: 'eliminate' }],
    });
    const initial = createScenarioInitialState(scenario);
    const saved = valueOf(
      saveGame({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, 'fixture', {
        mapId: scenario.id,
        difficulty: 'normal',
        initialState: initial,
        gameState: initial,
        commands: [],
      }),
    );
    const move: GameCommand = { type: 'move', unitId: 'r1', destination: at };
    await settings(page);
    await page.setViewportSize({ width, height });
    await page.addInitScript((data) => localStorage.setItem('ministr.save.manual', JSON.stringify(data)), saved);
    await page.goto('/');
    await page.locator('#title-continue').click();
    const hit = async (control: ReturnType<Page['locator']>) => (desktop ? control.click() : control.tap());
    await hit(tile(page, from));
    await hit(tile(page, at));
    await checkBounds(page);
    await expect(menu(page)).toHaveAttribute('data-placement', desktop ? 'tile' : 'bottom');
    await expect(order(page, 'wait')).toBeVisible();
    if (waitOnly) {
      await expect(menu(page)).toContainText('This unit can wait.');
      await expect(order(page, 'target')).toHaveCount(0);
      await expect(order(page, 'capture')).toHaveCount(0);
    } else {
      await expect(order(page, 'target')).toBeVisible();
      await expect(order(page, 'capture')).toBeVisible();
      await expect(menu(page)).toContainText(/20 → 10/);
    }
    await page.screenshot({ path: info.outputPath(`systems-unit-menu-${width}.png`), animations: 'disabled' });

    const save = async () => {
      await page.locator('#match-options-link').click();
      await page.locator('#save').click();
      return page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual')!));
    };
    if (action === 'attack') {
      if (desktop) await expect(order(page, 'target')).toBeFocused();
      await hit(order(page, 'target'));
      await expect(page.locator('.unit-menu-target')).toHaveCount(1);
      await expect(tile(page, enemy)).toHaveClass(/unit-menu-target/);
      if (desktop) await page.keyboard.press('Enter');
      else await hit(tile(page, enemy));
      await expect(menu(page)).toHaveAttribute('data-stage', 'forecast');
      await expect(menu(page)).toContainText('Predicted damage');
      await expect(menu(page)).toContainText('Counter damage');
      await checkBounds(page);
      if (desktop) {
        await page.keyboard.press('Escape');
        await expect(menu(page)).toHaveAttribute('data-stage', 'target');
        await page.keyboard.press('Escape');
        await expect(menu(page)).toHaveAttribute('data-stage', 'actions');
        await hit(tile(page, enemy));
        await expect(menu(page)).toHaveCount(0);
        await expect(tile(page, at)).toBeFocused();
        const afterDismiss = await save();
        expect(afterDismiss.commands).toEqual([move]);
        expect(afterDismiss.gameState).toEqual(valueOf(applyGameCommand(initial, move)));
        await page.locator('#open-unit-actions').click();
        await order(page, 'target').press('Enter');
        await page.keyboard.press('Enter');
      }
      await hit(order(page, 'confirm'));
    } else await hit(order(page, action));
    await expect(menu(page)).toHaveCount(0);
    if (action === 'capture') await expect(page.locator('.status-message')).toContainText('10 points remaining');
    const result = await save();
    const command: GameCommand = action === 'attack' ? { type: 'attack', unitId: 'r1', targetId: 'b1', weaponSlot: 0 } : { type: action, unitId: 'r1' };
    expect(result.commands).toEqual([move, command]);
    expect(result.gameState).toEqual(valueOf(applyGameCommand(valueOf(applyGameCommand(initial, move)), command)));
  });
}

for (const armies of [2, 3, 4]) {
  test(`${armies}-army next action preserves a reversible wait`, async ({ page }) => {
    await settings(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('.title-map-card[data-map-id="skirmish"]').click();
    await page.locator(`#briefing-match-variants label:has(input[value="${armies}"])`).click();
    await page.locator('#four-start').click();
    const screen = page.locator('#four-army-screen');
    const infantry = page.locator('#four-board > button:has(.unit-infantry.army1)').first();
    await infantry.tap();
    await infantry.tap();
    await expect(menu(page)).toHaveAttribute('data-stage', 'actions');
    await order(page, 'close').tap();
    await expect(infantry).toBeFocused();
    await page.locator('#four-board > button.reachable').first().tap();
    await expect(screen).toHaveAttribute('data-record-count', '1');
    await checkBounds(page);
    await order(page, 'wait').tap();
    await expect(screen).toHaveAttribute('data-record-count', '2');
    await expect(menu(page)).toHaveCount(0);
    await page.locator('#four-undo').click();
    await expect(screen).toHaveAttribute('data-record-count', '1');
  });
}

test('four-army forecast commits one attack and replay stays read-only', async ({ page }, info) => {
  const fixture = fourArmyBattleFixture();
  await settings(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  const showTools = () => page.locator('.four-tools').evaluate((details) => ((details as HTMLDetailsElement).open = true));
  await showTools();
  await page.locator('#four-file').setInputFiles({ name: 'next-action.json', mimeType: 'application/json', buffer: Buffer.from(fixture.text) });
  await expect(page.locator('#four-notice')).toHaveText('Loaded and paused.');
  const screen = page.locator('#four-army-screen');
  await tile(page, fixture.attacker.position!).tap();
  await page.locator('#four-unit-actions').tap();
  await order(page, 'target').tap();
  const defender = tile(page, fixture.defender.position!);
  await expect(defender).toHaveClass(/unit-menu-target/);
  await defender.tap();
  await expect(menu(page)).toContainText('Predicted damage');
  await expect(screen).toHaveAttribute('data-record-count', String(fixture.count));
  await page.screenshot({ path: info.outputPath('systems-four-unit-forecast.png'), animations: 'disabled' });
  await order(page, 'confirm').tap();
  await expect(screen).toHaveAttribute('data-record-count', String(fixture.count + 1));
  await showTools();
  await page.locator('[data-save-slot="0"]').click();
  await expect(page.locator('#four-notice')).toHaveText('Saved to the four-army slot.');
  const saved = valueOf(parseFourArmySpectatorSave(await page.evaluate(() => localStorage.getItem('ministr.fourArmy.save.1')!)));
  expect(saved.archive.payload.commands.at(-1)).toMatchObject(fixture.command);
  expect(saved.archive.payload.state).toEqual(fixture.after);
  await page.locator('.four-playback-options').evaluate((details) => ((details as HTMLDetailsElement).open = true));
  await page.locator('#four-replay').click();
  await expect(page.locator('#four-unit-actions')).toBeHidden();
  await expect(menu(page)).toHaveCount(0);
});
