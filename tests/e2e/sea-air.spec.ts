import { expect, test } from '@playwright/test';
import { defaultFourArmyCpuSettings } from '../../src/ai/fourArmyCpu';
import { createExpandedBattleMap, latestExpandedBattleLayout } from '../../src/game/expandedBattleMap';
import { fourArmyControllers } from '../../src/game/fourArmyControl';
import { applyFourArmyCommand, createFourArmyState, type FourArmyCommand } from '../../src/game/fourArmyEngine';
import { advanceFourArmyExperience, fourArmyExperienceManifest, initialFourArmyExperience } from '../../src/game/fourArmyExperience';
import { FOUR_ARMY_IDS } from '../../src/game/fourArmyFoundation';
import { COASTAL_AIR_SETUP } from '../../src/game/fourArmySetup';
import { parseFourArmySpectatorSave, serializeFourArmySpectatorSave } from '../../src/game/fourArmySpectatorSave';
import type { ScenarioData } from '../../src/game/maps';
import type { GameResult } from '../../src/game/types';

function value<T>(result: GameResult<T>): T {
  if (!result.ok) throw Error(result.error);
  return result.value;
}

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

test('opens a classic helicopter trial and restores its two embarked units', async ({ page }, info) => {
  const opening: ScenarioData = {
    ...scenario,
    initialUnits: [
      { kind: 'transportHelicopter', owner: 'red', x: 2, y: 1 },
      { kind: 'infantry', owner: 'red', x: 3, y: 1 },
      { kind: 'engineer', owner: 'red', x: 2, y: 0 },
      { kind: 'infantry', owner: 'blue', x: 7, y: 5 },
    ],
  };
  await page.addInitScript((definition) => {
    localStorage.setItem('ministr.locale', 'en');
    localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [definition], history: [] }));
  }, opening);
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="sea-air-cargo"]').click();
  await page.locator('#briefing-advanced-summary').click();
  await page.locator('#briefing-transport-trial').selectOption('helicopter-slots-v1');
  await page.locator('#begin-operation').click();
  const helicopter = page.locator('.board .tile[data-x="2"][data-y="1"]').first();
  await helicopter.click();
  const cargo = page.locator('.sea-air-cargo');
  await expect(cargo).toContainText('Cargo 0/2');
  await cargo.locator('[data-cargo-open="embarkCargo"]').click();
  const sheet = cargo.locator('dialog[open]');
  await sheet.getByLabel('Infantry', { exact: false }).check();
  await sheet.getByLabel('Engineer', { exact: false }).check();
  await page.screenshot({ path: info.outputPath('systems-helicopter-two-slots.png') });
  await sheet.getByRole('button', { name: 'Load selected units' }).click();
  await expect(cargo).toContainText('Cargo 2/2');
  await page.locator('#save').click();
  await page.reload();
  await page.locator('#title-continue').click();
  await helicopter.click();
  await expect(cargo).toContainText('Cargo 2/2');
});

test('saves before and after the one-cell step from a four-army beach and replays the move', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => localStorage.setItem('ministr.locale', 'en'));
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/');
  await page.locator('.title-map-card[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-map').selectOption('strait');
  await page.locator('#four-transport-trial').selectOption('coastal-beaches-v1');
  await page.locator('#four-deployment-trial').check();
  await page.locator('#four-start').click();
  const board = page.locator('#four-board');
  const tile = (x: number, y: number) => board.locator(`.tile[data-x="${x}"][data-y="${y}"]`);
  const screen = page.locator('#four-army-screen');
  // Scout the beach first so the step can be undone without revealing new terrain.
  await page.locator('#four-recon').click();
  await tile(6, 6).click();
  await expect(screen).toHaveAttribute('data-record-count', '1');
  const ship = board.locator('.unit-landingShip.army1').first().locator('..');
  await ship.click();
  await page.locator('#four-cargo [data-cargo-board-unload]').click();
  const beach = board.locator('.cargo-board-target[aria-label*="Beach"]').first();
  await expect(beach).toBeVisible();
  await page.screenshot({ path: info.outputPath('systems-trial-beach-target.png') });
  await beach.click();
  await expect(screen).toHaveAttribute('data-record-count', '2');
  const tools = () => page.locator('.four-tools').evaluate((node) => ((node as HTMLDetailsElement).open = true));
  const save = async (slot: number) => {
    await tools();
    await page.locator(`[data-save-slot="${slot}"]`).click();
    await expect(page.locator('#four-notice')).toHaveText('Saved to the four-army slot.');
    return value(parseFourArmySpectatorSave(await page.evaluate((slot) => localStorage.getItem(`ministr.fourArmy.save.${slot + 1}`)!, slot))).archive.payload;
  };
  const landed = await save(0);
  expect(landed.map.rules).toMatchObject({ transportTrial: 'coastal-beaches-v1', deploymentMove: 1 });
  const unit = landed.state.units.find((candidate) => candidate.deploymentStep)!;
  await page.locator('[data-load-slot="0"]').click();
  await expect(page.locator('#four-notice')).toHaveText('Loaded and paused.');
  await tile(unit.position!.x, unit.position!.y).click();
  const step = board.locator('.tile.reachable').first();
  const x = Number(await step.getAttribute('data-x'));
  const y = Number(await step.getAttribute('data-y'));
  await step.click();
  await expect(screen).toHaveAttribute('data-record-count', '3');
  const moved = await save(1);
  expect(moved.state.units.find((candidate) => candidate.id === unit.id)).toMatchObject({ position: { x, y }, deploymentStep: false });
  await page.locator('#four-undo').click();
  await expect(screen).toHaveAttribute('data-record-count', '2');
  await tools();
  await page.locator('[data-load-slot="1"]').click();
  await expect(page.locator('#four-notice')).toHaveText('Loaded and paused.');
  await page.locator('.four-playback-options').evaluate((node) => ((node as HTMLDetailsElement).open = true));
  await page.locator('#four-replay').click();
  await page.locator('#four-replay-end').click();
  await expect(page.locator('#four-replay-count')).toHaveText('3/3');
  await expect(tile(x, y).locator('.unit-infantry.army1')).toHaveCount(1);
});

test.describe('board transport in the practice missions', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  for (const sea of [false, true]) {
    test(`${sea ? 'lands at the neutral port' : 'unloads an APC'} after two own turns`, async ({ page }, info) => {
      test.slow();
      await page.addInitScript((english) => {
        localStorage.setItem('ministr.locale', english ? 'en' : 'ja');
        localStorage.setItem('ministr.confirmEndTurnWithUnacted', 'false');
        localStorage.setItem('ministr.actionScene.settings', '{"twoArmy":false,"multiArmy":false}');
        localStorage.setItem('ministr.battleScene.settings', '{"twoArmy":false,"multiArmy":false}');
      }, sea);
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('lang', sea ? 'en' : 'ja');
      await page.locator(sea ? '#title-sea-air-training' : '#title-training').tap();
      await page.locator('#begin-operation').tap();
      const tile = (x: number, y: number) => page.locator(`.board .tile[data-x="${x}"][data-y="${y}"]`);
      const infantry = sea ? tile(2, 4) : tile(0, 1);
      const transport = sea ? tile(3, 4) : tile(1, 1);
      await infantry.tap();
      await expect(transport).toHaveClass(/embark-target/);
      await transport.tap();
      const loading = page.locator('#transport-load-confirmation');
      await expect(loading).toBeVisible();
      await loading.getByRole('button', { name: sea ? 'Load' : '搭載', exact: true }).tap();
      await expect(loading).toHaveCount(0);
      await expect(transport).toHaveClass(/selected/);
      await expect(transport.locator('.cargo-marker')).toBeVisible();
      await expect(page.locator('#command-panel')).toHaveAttribute('data-sheet', 'closed');
      const end = page.locator('#mobile-end');
      await end.tap();
      await expect(end).toBeEnabled({ timeout: 15_000 });
      await transport.tap();
      const moved = sea ? tile(4, 4) : tile(1, 2);
      await moved.tap();
      await page
        .locator('#unit-action-menu')
        .getByRole('button', { name: sea ? 'Land' : '降車', exact: true })
        .tap();
      const landing = sea ? tile(5, 4) : tile(0, 2);
      await expect(landing).toHaveClass(/cargo-board-target/);
      await page.screenshot({ path: info.outputPath(sea ? 'systems-sea-practice-landing.png' : 'systems-basic-practice-unload.png') });
      await landing.tap();
      await expect(landing.locator('.unit-infantry.red')).toBeVisible();
      await expect(moved).toHaveClass(/selected/);
      await expect(moved.locator('.cargo-marker')).toHaveCount(0);
      await expect(page.locator('.cargo-board-target')).toHaveCount(0);
      await expect(page.locator('#command-panel')).toHaveAttribute('data-sheet', 'closed');
    });
  }
  test('moves to a carrier and boards in three taps with one undo checkpoint', async ({ page }) => {
    const setup: ScenarioData = {
      ...scenario,
      board: { ...scenario.board, cells: [...scenario.board.cells, [4, 2, 'sea']] },
      initialUnits: scenario.initialUnits.map((unit) => (unit.kind === 'carrier' ? { ...unit, x: 4 } : unit)),
    };
    await page.addInitScript((definition) => {
      localStorage.setItem('ministr.locale', 'en');
      localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [definition], history: [] }));
    }, setup);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.locator('.title-map-card[data-map-id="sea-air-cargo"]').tap();
    await page.locator('#begin-operation').tap();
    const fighter = page.locator('.board .tile[data-x="1"][data-y="2"]');
    const carrier = page.locator('.board .tile[data-x="4"][data-y="2"]');
    await fighter.tap();
    await carrier.tap();
    const confirm = page.locator('#transport-load-confirmation');
    await expect(confirm).toContainText('Boarding tile Sea (4, 3)');
    await confirm.getByRole('button', { name: 'Move and load' }).tap();
    await expect(carrier.locator('.cargo-marker')).toBeVisible();
    await page.locator('#match-options-link').tap();
    await page.locator('#save').tap();
    const commands = () => page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual') ?? '{}').commands);
    await expect.poll(commands).toEqual([
      { type: 'move', unitId: 'r2', destination: { x: 3, y: 2 } },
      { type: 'embarkCargo', transportId: 'r1', unitIds: ['r2'] },
    ]);
    await page.locator('#undo').tap();
    await expect(carrier.locator('.cargo-marker')).toHaveCount(0);
    await expect(fighter.locator('.unit-fighter')).toBeVisible();
    await expect(page.locator('#undo')).toBeDisabled();
  });
});

for (const both of [true, false])
  test(
    both ? 'boards two aircraft, resumes, and launches both carrier slots' : 'boards two aircraft, resumes, and launches only the selected carrier slot',
    async ({ page }, info) => {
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
      await expect
        .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('ministr.save.manual') ?? '{}').commands?.map((command: { type: string }) => command.type)))
        .toEqual(['embarkCargo', 'endTurn', 'endTurn']);
      const resumeCarrier = () =>
        test.step('Resume the saved two-aircraft carrier and open the launch sheet', async () => {
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.locator('#title-continue').click();
          await page.locator('#handoff-start').click();
          await carrier.click();
          await expect(cargo).toContainText('Cargo 2/2');
          await cargo.locator('[data-cargo-open="deployCargo"]').click();
        });
      await resumeCarrier();
      if (both) {
        await sheet.locator('select[name="r2"]').selectOption('1,2');
        await sheet.locator('select[name="r3"]').selectOption('2,1');
        await sheet.getByRole('button', { name: 'Launch selected aircraft', exact: true }).click();
        await expect(cargo).toContainText('Cargo 0/2');
        return;
      }
      await sheet.locator('select[name="r3"]').selectOption('2,1');
      await expect(sheet.locator('select[name="r2"] option[value="2,1"]')).toHaveAttribute('disabled', '');
      await sheet.getByRole('button', { name: /Launch on board.*Transport helicopter/ }).click();
      await expect(sheet).not.toHaveAttribute('open', '');
      const tile = page.locator('.board .tile[data-x="2"][data-y="1"]').first();
      await expect(tile).toHaveClass(/cargo-board-target/);
      await tile.click();
      await expect(cargo).toContainText('Cargo 1/2');
      await expect(tile.locator('.unit-transportHelicopter')).toHaveCount(1);
    },
  );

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

  for (const count of [2, 3, 4] as const) {
    test(`moves and boards two units in ${count}-army play with one undo and compatible saves`, async ({ page }, info) => {
      test.slow();
      await page.setViewportSize({ width: 390, height: 844 });
      page.on('dialog', (dialog) => dialog.accept());
      const map = value(
        createExpandedBattleMap({
          sourceMapId: 'strait',
          participants: FOUR_ARMY_IDS.slice(0, count),
          layoutVersion: latestExpandedBattleLayout('strait', count),
          setupVersion: count === 2 ? 1 : COASTAL_AIR_SETUP,
          rules: { version: 2, tactics: true },
        }),
      );
      const passengerId = count === 4 ? 'u4' : 'u1';
      const origin = count === 2 ? { x: 3, y: 5 } : count === 3 ? { x: 9, y: 3 } : { x: 6, y: 5 };
      const commands: FourArmyCommand[] = [];
      let state = value(createFourArmyState(map));
      let experience = initialFourArmyExperience(state, 0);
      const apply = (command: FourArmyCommand) => {
        const before = state;
        state = value(applyFourArmyCommand(state, command));
        commands.push(command);
        experience = advanceFourArmyExperience(experience, before, command, state, commands.length);
      };
      apply({ actor: 'army1', type: 'move', unitId: passengerId, destination: origin });
      const shipStart = state.units.find((unit) => unit.id === 'u2')!.position!;
      const companionId = 'u3';
      const shore = [
        { x: shipStart.x - 1, y: shipStart.y },
        { x: shipStart.x, y: shipStart.y + 1 },
        { x: shipStart.x + 1, y: shipStart.y },
      ]
        .map((destination) => ({ actor: 'army1' as const, type: 'deployCargo' as const, transportId: 'u2', deployments: [{ unitId: companionId, destination }] }))
        .find((command) => applyFourArmyCommand(state, command).ok)!;
      apply(shore);
      do {
        apply({ actor: state.round.order[state.round.index]!, type: 'endTurn' });
      } while (state.round.order[state.round.index] !== 'army1');

      const controllers = fourArmyControllers(['army1']);
      const original = value(
        serializeFourArmySpectatorSave({
          format: 'ministr-four-army-configurable',
          schemaVersion: 6,
          cpuVersion: 'four-army-cpu-v16',
          controllers,
          controlHistory: { initial: controllers, events: [] },
          experience: fourArmyExperienceManifest(experience),
          name: 'Boarding practice',
          savedAt: '2026-12-09T00:00:00.000Z',
          settings: defaultFourArmyCpuSettings(),
          view: 'army1',
          speed: 4,
          archive: { format: 'ministr-four-army-save', schemaVersion: 5, ruleset: 'four-army-v5', payload: { map, state, commands } },
        }),
      );
      await page.addInitScript((record) => {
        localStorage.setItem('ministr.locale', 'en');
        localStorage.setItem('ministr.fourArmy.autosave', record);
      }, original);
      await page.goto('/');
      await page.locator('#title-continue').tap();
      await expect(page.locator('#four-turn')).toContainText('Your turn');

      const root = page.locator('#four-army-screen');
      const passenger = page.locator(`#four-board [data-x="${origin.x}"][data-y="${origin.y}"]`);
      const ship = page.locator('#four-board .unit-landingShip.army1').first().locator('..');
      const panel = page.locator('#four-mobile-panel');
      const closePanel = page.locator('#four-command-panel [data-hud-close]');
      const confirmation = page.locator('#four-transport-confirmation');
      const load = confirmation.getByRole('button', { name: 'Move and load', exact: true });
      const companion = confirmation.locator(`input[name="companion"][value="${companionId}"]`);
      await passenger.tap();
      await expect(ship).toHaveClass(/embark-target/);
      await ship.tap();
      await expect(confirmation).toContainText('Boarding tile');
      await confirmation.getByRole('button', { name: 'Cancel', exact: true }).tap();
      await expect(passenger).toBeFocused();
      await expect(root).toHaveAttribute('data-record-count', String(commands.length));

      await passenger.tap();
      await ship.tap();
      await load.tap();
      await expect(page.locator('#four-cargo strong').first()).toContainText('Cargo 1/2');
      await panel.tap();
      await page.locator('#four-undo').tap();
      await expect(root).toHaveAttribute('data-record-count', String(commands.length));
      await closePanel.tap();
      await passenger.tap();
      await page.locator('#four-unit-actions').tap();
      await page
        .locator('.unit-menu-primary')
        .getByRole('button', { name: /Move and load onto/ })
        .tap();
      await companion.tap();
      await expect(companion).toBeChecked();
      expect((await load.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: info.outputPath(`systems-sea-air-pair-${count}.png`) });
      await load.tap();
      await expect(ship).toBeFocused();
      await expect(root).toHaveAttribute('data-record-count', String(commands.length + 2));

      await panel.tap();
      await page.locator('#four-undo').tap();
      await expect(root).toHaveAttribute('data-record-count', String(commands.length));
      await closePanel.tap();
      await passenger.tap();
      await ship.tap();
      await page.setViewportSize({ width: 667, height: 375 });
      await companion.tap();
      await expect(companion).toBeChecked();
      expect((await load.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await load.tap();
      await root.locator('[data-hud-menu]').tap();
      await page.locator('.four-tools > summary').tap();
      await page.locator('[data-save-slot="0"]').tap();
      await expect(page.locator('#four-notice')).toHaveText('Saved to the four-army slot.');
      const saved = value(parseFourArmySpectatorSave(await page.evaluate(() => localStorage.getItem('ministr.fourArmy.save.1')!)));
      expect(saved.archive.payload.commands.slice(-2).map((command) => command.type)).toEqual(['move', 'embarkCargo']);
      expect(saved.archive.payload.state.units.find((unit) => unit.id === passengerId)?.embarkedIn).toBe('u2');
      expect(saved.archive.payload.state.units.find((unit) => unit.id === companionId)?.embarkedIn).toBe('u2');
      await page.locator('[data-load-slot="0"]').tap();
      await expect(page.locator('#four-notice')).toHaveText('Loaded and paused.');
      await expect(root).toHaveAttribute('data-record-count', String(commands.length + 2));
      if (await closePanel.isVisible()) await closePanel.tap();
      await ship.tap();
      await expect(page.locator('#four-cargo strong').first()).toContainText('Cargo 2/2');

      // Keep the loading commands and advance the fixture to the next own turn.
      saved.archive.payload.commands.slice(commands.length).forEach(apply);
      do {
        apply({ actor: state.round.order[state.round.index]!, type: 'endTurn' });
      } while (state.round.order[state.round.index] !== 'army1');
      const ready = value(
        serializeFourArmySpectatorSave({
          ...saved,
          experience: fourArmyExperienceManifest(experience),
          archive: { ...saved.archive, payload: { map, state, commands } },
        }),
      );
      const cargo = page.locator('#four-cargo');
      const openDeployment = async () => {
        await page.locator('#four-file').setInputFiles({ name: 'loaded-transport.json', mimeType: 'application/json', buffer: Buffer.from(ready) });
        await expect(page.locator('#four-notice')).toHaveText('Loaded and paused.');
        if (await closePanel.isVisible()) await closePanel.tap();
        await ship.tap();
        await panel.tap();
        await cargo.locator('[data-cargo-open="deployCargo"]').tap();
      };
      const dialog = cargo.locator('dialog[open]');
      await openDeployment();
      await dialog.locator(`[data-cargo-board-unload="${passengerId}"]`).tap();
      await page.locator('#four-board .cargo-board-target').first().tap();
      await expect(cargo.locator('strong').first()).toContainText('Cargo 1/2');
      await expect(root).toHaveAttribute('data-record-count', String(commands.length + 1));

      await openDeployment();
      const choose = async (id: string) => {
        const field = dialog.locator(`select[name="${id}"]`);
        await field.selectOption((await field.locator('option[value]:not([value=""]):not([disabled])').first().getAttribute('value'))!);
      };
      await choose(passengerId);
      await choose(companionId);
      await dialog.getByRole('button', { name: 'Land selected units', exact: true }).tap();
      await expect(cargo.locator('strong').first()).toContainText('Cargo 0/2');
      await expect(root).toHaveAttribute('data-record-count', String(commands.length + 1));
    });
  }

  test('moves a fighter and loads an adjacent aircraft into the second carrier slot', async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const moving = { ...scenario, initialUnits: scenario.initialUnits.map((unit) => (unit.kind === 'fighter' ? { ...unit, x: 4 } : unit)) };
    await page.addInitScript((map) => {
      localStorage.setItem('ministr.locale', 'en');
      localStorage.setItem('ministr.scenarios.custom', JSON.stringify({ schemaVersion: 1, scenarios: [map], history: [] }));
    }, moving);
    await page.goto('/');
    await page.locator('.title-map-card[data-map-id="sea-air-cargo"]').tap();
    await page.locator('#begin-operation').tap();
    const fighter = page.locator('.board .tile[data-x="4"][data-y="2"]').first();
    const carrier = page.locator('.board .tile[data-x="2"][data-y="2"]').first();
    const dialog = page.locator('#transport-load-confirmation');
    await fighter.tap();
    await carrier.tap();
    const extra = dialog.getByRole('radio', { name: /Transport helicopter/ });
    await extra.tap();
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(extra).toBeChecked();
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: info.outputPath('systems-sea-air-boarding-pair-landscape.png') });
    await dialog.getByRole('button', { name: 'Move and load', exact: true }).tap();
    await expect(page.locator('.sea-air-cargo strong').first()).toContainText('Cargo 2/2');
    await expect(carrier).toBeFocused();
  });

  test('chooses one of two landing ship passengers on the four-army board', async ({ page }, info) => {
    await page.setViewportSize({ width: 667, height: 375 });
    const map = value(createExpandedBattleMap({ sourceMapId: 'strait', layoutVersion: latestExpandedBattleLayout('strait', 4), rules: { version: 2, tactics: true } }));
    const commands: FourArmyCommand[] = [];
    let state = value(createFourArmyState(map));
    let experience = initialFourArmyExperience(state, 0);
    const apply = (command: FourArmyCommand) => {
      const before = state;
      state = value(applyFourArmyCommand(state, command));
      commands.push(command);
      experience = advanceFourArmyExperience(experience, before, command, state, commands.length);
    };
    apply({ actor: 'army1', type: 'embarkCargo', transportId: 'u2', unitIds: ['u4'] });
    do {
      apply({ actor: state.round.order[state.round.index]!, type: 'endTurn' });
    } while (state.round.order[state.round.index] !== 'army1');
    const controllers = fourArmyControllers(['army1']);
    const original = value(
      serializeFourArmySpectatorSave({
        format: 'ministr-four-army-configurable',
        schemaVersion: 6,
        cpuVersion: 'four-army-cpu-v17',
        controllers,
        controlHistory: { initial: controllers, events: [] },
        experience: fourArmyExperienceManifest(experience),
        name: 'Landing practice',
        savedAt: '2026-12-09T00:00:00.000Z',
        settings: defaultFourArmyCpuSettings(),
        view: 'army1',
        speed: 4,
        archive: { format: 'ministr-four-army-save', schemaVersion: 5, ruleset: 'four-army-v5', payload: { map, state, commands } },
      }),
    );
    await page.addInitScript((record) => {
      localStorage.setItem('ministr.locale', 'en');
      localStorage.setItem('ministr.fourArmy.autosave', record);
    }, original);
    await page.goto('/');
    await page.locator('#title-continue').tap();
    await expect(page.locator('#four-turn')).toContainText('Your turn');
    const ship = page.locator('#four-board .unit-landingShip.army1').first().locator('..');
    const cargo = page.locator('#four-cargo');
    await ship.tap();
    await page.locator('#four-unit-actions').tap();
    await page.locator('.unit-menu-primary').getByRole('button', { name: 'Land', exact: true }).tap();
    const sheet = cargo.locator('dialog[open]');
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: /Land on board.*Engineer/ }).tap();
    const tile = page.locator('#four-board .cargo-board-target').first();
    await expect(tile).toBeVisible();
    await page.screenshot({ path: info.outputPath('systems-sea-air-single-slot-4-armies.png') });
    const destination = page.locator(`#four-board .tile[data-x="${await tile.getAttribute('data-x')}"][data-y="${await tile.getAttribute('data-y')}"]`);
    await tile.tap();
    await expect(destination.locator('.unit-engineer.army1')).toHaveCount(1);
    await expect(cargo.locator('strong').first()).toContainText('Cargo 1/2');
  });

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
    const land = dock.locator('[data-cargo-board-unload]');
    await expect(land).toBeInViewport();
    await land.tap();
    await expect(page.locator('#four-command-panel')).toHaveAttribute('data-sheet', 'closed');
    await expect(page.locator('.cargo-board-target').first()).toBeVisible();
    await page.locator('#four-cancel-transport-target').tap();
    await expect(page.locator('.cargo-board-target')).toHaveCount(0);
    await expect(ship).toBeFocused();
    await page.locator('#four-mobile-panel').tap();
    const sheet = dock.locator('dialog');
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
    await page.locator('.unit-menu-primary').getByRole('button', { name: 'Land', exact: true }).tap();
    const destination = page.locator('#four-board .cargo-board-target').first();
    await expect(destination).toBeVisible();
    const x = await destination.getAttribute('data-x');
    const y = await destination.getAttribute('data-y');
    const deployed = page.locator(`#four-board .tile[data-x="${x}"][data-y="${y}"] .unit-infantry.army1`);
    await expect(deployed).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('systems-landing-ship-deploy-360.png') });
    await destination.tap();
    await expect(deployed).toHaveCount(1);
    await expect(ship).toBeFocused();
    await expect(page.locator('#four-cargo strong').first()).toContainText('Cargo 0/2');
  });
});
