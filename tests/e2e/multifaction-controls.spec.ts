import { openTitlePanel } from './helpers/titleNavigation';
import { expect, type Page } from '@playwright/test';
import { test } from './helpers/engineTest';
import { fourArmyBattleFixture } from './helpers/fourArmyBattleFixture';
import { freezeSceneClock } from './helpers/sceneClock';
import { normalResearchTestEntries } from './helpers/researchFixtures';
import { FOUR_ARMY_LATEST_CPU_VERSION } from '../../src/ai/fourArmyCpuVersion';
import { fourArmySpectatorFixture } from '../../src/game/fourArmySpectator.fixture';
import { researchReplayFixture } from '../../src/game/research.fixture';
import { forkResearch } from '../../src/game/research';
import { valueOf } from '../../src/game/operations.fixture';
import { parseFourArmySpectatorSave } from '../../src/game/fourArmySpectatorSave';
import { observeFourArmy } from '../../src/game/fourArmyEngine';
import { OUTPOST_DUEL_CAPACITY_SETUP } from '../../src/game/fourArmySetup';
import { fourArmyHumanChoices } from '../../src/ui/fourArmyHuman';

test.describe.configure({ mode: 'parallel' });
async function title(page: Page, locale: 'ja' | 'en') {
  page.on('dialog', (dialog) => dialog.accept());
  await page.addInitScript((language) => localStorage.setItem('ministr.locale', language), locale);
  await page.goto('/');
}
async function disclosures(page: Page, selector: string) {
  await page.locator(selector).evaluate((details) => ((details as HTMLDetailsElement).open = true));
}

test('applies and moves the previewed reinforcements for the smaller team on a narrow screen', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await title(page, 'en');
  await page.locator('[data-map-id="outpost"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('label:has(#four-team-mode)').click();
  await expect(page.locator('#four-handicap-status')).toHaveText('Teams are the same size');
  await expect(page.locator('#four-handicap-mode option[value="auto"]')).toHaveCount(0);
  await page.locator('#four-handicap-mode').selectOption('manual');
  await page.locator('#four-handicap-units-army1').fill('-3');
  const equalTeam = page.locator('[data-handicap-preview-team="army1"]');
  await expect(equalTeam).toContainText('8 → 5');
  await expect(equalTeam).toContainText('−');
  await page.locator('#four-team-preset').selectOption({ label: '3 vs 1' });
  await page.locator('#four-team-army1').selectOption('army2');
  await page.locator('#four-team-army4').selectOption('army1');
  await page.locator('#four-handicap-mode').selectOption('auto');
  await page.locator('#four-deadline-scoring').selectOption('gains');
  const team = page.locator('[data-handicap-preview-team="army2"]');
  await expect(team).toContainText('6,000G → 12,000G');
  await expect(team).toContainText('4 → 8');
  await expect(team.locator('[data-handicap-recipient="army1"]')).toContainText('Infantry');
  await team.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('systems-alliance-handicap-390.png') });
  await page.locator('#four-start').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave'))).not.toBeNull();
  const saved = valueOf(parseFourArmySpectatorSave(await page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave')!)));
  const { map, state } = saved.archive.payload;
  expect(map.match).toMatchObject({ handicap: { version: 1, mode: 'auto' }, deadlineScoring: 'gains' });
  expect(state.players.army1.gold).toBe(15000);
  expect(state.deadlineBaseline?.army1.hp).toBe(800);
  const reinforced = map.units.slice(-4).filter((unit) => unit.owner === 'army1' && unit.position);
  const observation = valueOf(observeFourArmy(state, 'army1'));
  const moves = reinforced.map((unit) => ({ start: unit.position!, target: fourArmyHumanChoices(observation, unit.position!).find((choice) => choice.action === 'move')?.target }));
  expect(moves).toHaveLength(4);
  expect(moves.every(({ target }) => !!target)).toBe(true);
  const { start, target } = moves[0]!;
  await page.locator(`#four-board .tile[data-x="${start.x}"][data-y="${start.y}"]`).click();
  await page.locator(`#four-board .tile[data-x="${target!.x}"][data-y="${target!.y}"]`).click();
  await page.locator('#unit-action-menu [data-unit-order="wait"]').click();
  await expect(page.locator('#four-turn')).toContainText('2 commands');
});

test('opens a daily coast as practice with independently editable grants and resumes without a daily record', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
  await title(page, 'en');
  await openTitlePanel(page, 'records');
  const official = 'D4-20261214-3-strait';
  await expect(page.locator('#daily-start')).toHaveAttribute('data-daily-code', official);
  await page.locator('#daily-practice').click();
  await expect(page.locator('#briefing-title')).toContainText(`Practice match · ${official}`);
  await page.locator('label:has(#four-team-mode)').click();
  await page.locator('#four-handicap-mode').selectOption('manual');
  await page.locator('#four-handicap-gold-army2').fill('4500');
  await page.locator('#four-handicap-gold-army2').press('Tab');
  await page.locator('#four-handicap-units-army2').fill('2');
  await page.locator('#four-handicap-units-army2').press('Tab');
  const team = page.locator('[data-handicap-preview-team="army2"]');
  await expect(team).toContainText('6,000G → 10,500G');
  await expect(team).toContainText('Reinforcements 0/2');
  await page.locator('#four-handicap-units-army2').fill('-2');
  await expect(team).toContainText('4 → 3');
  await expect(team).toContainText('Removed 1/2');
  await team.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('systems-alliance-handicap-reduction-1280.png') });
  await page.locator('#four-handicap-gold-army2').fill('4750');
  await expect(team).toContainText('6,000G → 10,750G');
  await expect(page.locator('#four-handicap-gold-army2')).toBeFocused();
  await page.locator('#four-start').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave'))).not.toBeNull();
  const saved = valueOf(parseFourArmySpectatorSave(await page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave')!)));
  expect(saved.archive.payload.map.match).toMatchObject({ dailyPractice: 'd4', handicap: { version: 2, mode: 'manual', teams: { army2: { gold: 4750, units: -2 } } } });
  expect(saved.archive.payload.state.players.army2.gold).toBe(10750);
  expect(saved.archive.payload.state.units.filter((unit) => unit.owner === 'army2')).toHaveLength(3);
  await page.reload();
  await page.locator('#title-continue').click();
  await expect(page.locator('.four-map-heading h2')).toContainText(`Practice ${official}`);
  await expect(page.locator('#four-menu')).toBeEnabled();
  expect(await page.evaluate(() => localStorage.getItem('ministr.daily.records'))).toBeNull();
});

test('starts a fixed defense battlefield as an open 48-round alliance on a narrow screen', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await title(page, 'en');
  await page.locator('.title-map-card[data-map-id="tundra"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="3"])').click();
  await expect(page.locator('#four-start-summary')).toContainText('Defend through round 15');
  await expect(page.locator('#four-ending')).toHaveCount(0);
  await page.locator('#four-battle-variant').selectOption('open');
  await page.locator('label:has(#four-team-mode)').click();
  await page.locator('#four-ending').selectOption('extended');
  await expect(page.locator('#four-start-summary')).toContainText('Open match · Alliance · 48-round decision');
  await expect(page.locator('.briefing-objectives')).toContainText('The last team standing wins.');
  await page.screenshot({ path: info.outputPath('systems-open-defense-390.png') });
  await page.locator('#four-start').click();
  await expect(page.locator('#four-turn')).toContainText('/48');
  await expect(page.locator('#four-army-info')).toContainText('Team A');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave'))).not.toBeNull();
  const after = valueOf(parseFourArmySpectatorSave(await page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave')!)));
  expect(after.archive.payload.map.match).toMatchObject({ variant: 'open', allianceRules: 1, roundLimit: 48, sourceMapId: 'tundra' });
});

test('shows coastal airfields and keeps the opening on save and reload', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await title(page, 'en');
  await page.locator('[data-map-id="multiplayer:strait"]').click();
  const aircraft = page.locator('.briefing-preview [data-unit-domain="air"] dd');
  await expect(aircraft).toHaveText('Unavailable');
  await page.locator('#four-setup-summary').click();
  const roster = page.locator('[data-start-army="army1"]');
  await expect(roster.locator('.four-site-capacity')).toContainText('/ 12');
  await page.locator('#four-setup-profile').selectOption({ label: 'Reinforced' });
  await expect(roster.locator('.four-site-capacity')).toContainText('/ 16');
  await page.locator('#four-setup-profile').selectOption({ label: 'Coastal airfields' });
  await expect(aircraft).toHaveText('Can produce');
  await expect(roster.locator('.four-site-capacity')).toContainText('/ 12');
  await expect(page.locator('#four-rule-summary')).toContainText('Sea and air rules');
  await page.locator('#four-setup-confirm').click();
  await page.screenshot({ path: info.outputPath('systems-coastal-airfields-1280.png') });
  await page.locator('#four-start').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave'))).not.toBeNull();
  const saved = valueOf(parseFourArmySpectatorSave(await page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave')!)));
  expect(saved.archive.payload.map.setup?.version).toBe(8);
  expect(saved.archive.payload.map.board.terrain.flat().filter((cell) => cell.kind === 'airport' && cell.owner)).toHaveLength(4);
  await page.reload();
  await page.locator('#title-continue').click();
  await expect(page.locator('#four-turn')).toContainText('Your turn');
  await expect(page.locator('#four-board .airport')).not.toHaveCount(0);
});

test('opens the weekly coastal daily by its own recorded code', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
  await title(page, 'en');
  const code = 'D4-20261214-3-strait';
  await openTitlePanel(page, 'records');
  await expect(page.locator('.daily-facts .daily-code')).toHaveText(code);
  await page.locator('#daily-start[data-daily-code]').click();
  await expect(page.locator('.four-map-heading h2')).toContainText(code);
  await expect(page.locator('#four-turn')).toContainText('Your turn');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave'))).not.toBeNull();
  const saved = valueOf(parseFourArmySpectatorSave(await page.evaluate(() => localStorage.getItem('ministr.fourArmy.autosave')!)));
  expect(saved.archive.payload.map).toMatchObject({ rules: { version: 2, tactics: true }, setup: { version: 8 }, match: { roundLimit: 21 } });
});

test('sets a three-army alliance from the mobile Japanese canyon briefing', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await title(page, 'ja');
  await page.locator('[data-map-id="canyon"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="3"])').click();
  await expect(page.locator('#four-free-for-all')).toBeChecked();
  await page.locator('label:has(#four-team-mode)').click();
  await expect(page.locator('#four-team-preset option:checked')).toHaveText('2対1');
  await page.locator('#four-team-army3').selectOption('army4');
  await expect(page.locator('#four-site-marker-2 .four-site-team')).toHaveText('D');
  await page.locator('#four-team-preset').selectOption({ label: '2対1' });
  await page.locator('#four-site-army1').selectOption('1');
  await expect(page.locator('#four-site-marker-1 .four-site-team')).toHaveText('A');
  await expect(page.locator('#four-site-marker-1')).toHaveAccessibleName(/第1軍.*チームA/);
  await expect(page.locator('#four-team-groups')).toContainText('第1軍 + 第3軍');
  await page.locator('label:has(#four-team-mode)').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('systems-alliance-canyon-ja.png') });
  await expect(page.locator('#four-start')).toBeInViewport();
  await page.locator('#four-start').click();
  await expect(page.locator('#four-view')).toHaveValue('army1');
  await expect(page.locator('#four-army-info > .army1')).toContainText('チームA');
  await expect(page.locator('#four-army-info > .army3')).toContainText('チームA');
});

test('selects the four-army presets and reopens the Cross Strait alliance on desktop', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await title(page, 'en');
  await page.locator('[data-map-id="multiplayer:strait"]').click();
  await page.locator('#four-variants label:has(input[value="4"])').click();
  await page.locator('#four-mode').selectOption('spectator');
  await page.locator('label:has(#four-team-mode)').click();
  const preset = page.locator('#four-team-preset');
  for (const [label, letters] of [
    ['2 vs 1 vs 1', ['A', 'B', 'A', 'C']],
    ['3 vs 1', ['A', 'A', 'A', 'B']],
    ['2 vs 2', ['A', 'B', 'A', 'B']],
  ] as const) {
    await preset.selectOption({ label });
    await expect(page.locator('.four-site-team')).toHaveText([...letters]);
  }
  await expect(page.locator('#four-team-groups')).toContainText('Army 1 + Army 3');
  await page.screenshot({ path: info.outputPath('systems-alliance-strait-en.png') });
  await page.locator('#four-start').click();
  await expect(page.locator('#four-view')).toHaveValue('all');
  await page.locator('#four-step').click();
  await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '1');
  await disclosures(page, '.four-tools');
  await page.locator('[data-save-slot="0"]').click();
  const record = () => page.evaluate(() => JSON.parse(localStorage.getItem('ministr.fourArmy.save.1') ?? 'null'));
  await expect.poll(record).toMatchObject({
    cpuVersion: FOUR_ARMY_LATEST_CPU_VERSION,
    archive: { payload: { map: { match: { teams: { army1: 'army1', army2: 'army2', army3: 'army1', army4: 'army2' }, allianceRules: 1 } } } },
  });
  await page.locator('[data-load-slot="0"]').click();
  await expect(page.locator('#four-notice')).toHaveText('Loaded and paused.');
  await expect(page.locator('#four-army-info > .army3')).toContainText('Team A');
  await page.locator('#four-replay').click();
  await expect(page.locator('#four-replay-count')).toHaveText('0/1');
  await page.locator('#four-replay-end').click();
  await expect(page.locator('#four-replay-count')).toHaveText('1/1');
});

for (const { width, locale } of [
  { width: 390, locale: 'ja' },
  { width: 1280, locale: 'en' },
] as const) {
  test(`starts, produces and resumes the expanded Outpost duel at ${width}/${locale}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await title(page, locale);
    await page.locator('.title-map-card[data-map-id="outpost"]').click();
    await expect(page.locator('#briefing-unit-limit')).toHaveAttribute('data-unit-limit', '32');
    await page.locator('#briefing-match-variants label:has(input[value="2"])').click();
    const army = page.locator('[data-start-army="army1"]');
    const startingUnits = await army.getAttribute('data-start-units');
    expect(Number(startingUnits)).toBeGreaterThan(0);
    await expect(army).toHaveAttribute('data-unit-limit', '8');
    await page.locator('#four-setup-summary').click();
    await page.locator('#four-setup-profile').selectOption(String(OUTPOST_DUEL_CAPACITY_SETUP));
    await expect(army).toHaveAttribute('data-unit-limit', '12');
    await expect(army).toHaveAttribute('data-start-units', startingUnits!);
    await page.locator('#four-setup-confirm').click();
    await page.locator('#four-start').click();

    const production = page.locator(width === 390 ? '#four-mobile-production' : '#four-open-production');
    await production.click();
    const menu = page.locator('#four-production-dialog');
    await expect(menu.locator('[data-unit-count]')).toHaveAttribute('data-unit-limit', '12');
    await menu.locator('[data-production-kind="infantry"]').click();
    await expect(page.locator('#four-army-info > .army1')).toContainText(`${Number(startingUnits) + 1}/12`);
    if (await menu.isVisible()) await page.locator('#four-production-close').click();
    await page.screenshot({ path: info.outputPath(`systems-outpost-duel-capacity-${width}.png`), animations: 'disabled' });

    // Autosaves preserve the start of the human turn. Save this mid-turn order in a slot.
    await page.locator('#four-army-screen [data-hud-menu]').click();
    await disclosures(page, '.four-tools');
    await page.locator('[data-save-slot="0"]').click();
    const record = () => page.evaluate(() => JSON.parse(localStorage.getItem('ministr.fourArmy.save.1') ?? 'null'));
    await expect.poll(record).toMatchObject({ archive: { payload: { map: { setup: { version: OUTPOST_DUEL_CAPACITY_SETUP, unitLimitPerArmy: 12 } } } } });
    await page.reload({ waitUntil: 'commit' });
    await openTitlePanel(page, 'records');
    await page.locator('[data-multiplayer-save="ministr.fourArmy.save.1"]').click();
    await expect(page.locator('#four-army-info > .army1')).toContainText(`${Number(startingUnits) + 1}/12`);
  });

  test(`normal two-army play exposes the board immediately ${width}/${locale}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    await title(page, locale);
    await page.locator('.title-map-card[data-map-id="skirmish"]').click();
    await page.locator('#begin-operation').click();
    const board = page.locator('#board-viewport');
    await expect(board).toBeFocused();
    const aboveBar = await board.evaluate((element) => {
      const bar = document.querySelector('.mobile-action-bar')!.getBoundingClientRect();
      const bottom = bar.height ? bar.top : innerHeight;
      return bottom - element.getBoundingClientRect().top;
    });
    expect(aboveBar).toBeGreaterThanOrEqual(88);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.locator('#objective-title')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`systems-start-two-army-${width}.png`) });
    await page.locator('#board-viewport .tile .unit.red').first().locator('..').click();
    await expect(page.locator('#unit-brief')).toHaveAttribute('data-unit-id', /.+/);
    await page.locator('#match-options-link').press('Enter');
    await expect(page.locator('#match-options')).toBeFocused();
    await expect(page.locator('#save')).toBeInViewport();
    await expect(page.locator('#sound-muted')).toBeVisible();
    await page.locator('#cpu-speed').selectOption('2');
    await expect(page.locator('#cpu-speed')).toHaveValue('2');

    await expect(page.locator('#classic-hud-menu')).toHaveAttribute('aria-current', 'true');
    await page.locator('#map').selectOption('islands');
    await page.locator('#begin-operation').click();
    await expect(board).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test(`multi-army default start and detailed setup ${width}/${locale}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await title(page, locale);
    await page.locator('.title-map-card[data-map-id="skirmish"]').click();
    await page.locator('#briefing-match-variants label:has(input[value="4"])').click();

    const start = page.locator('#four-start');
    const details = page.locator('#four-setup-options');
    const summary = page.locator('#four-start-summary');
    await expect(start).toBeInViewport({ ratio: 1 });
    await expect(details).toHaveJSProperty('open', false);
    await expect(summary).toContainText(locale === 'ja' ? '第1軍を操作・CPU 3軍' : 'Play as Army 1 · 3 CPUs');
    await page.screenshot({ path: info.outputPath(`systems-start-multi-army-${width}.png`) });
    await start.press('Enter');
    await expect(page.locator('#four-board > button')).toHaveCount(252);
    await expect(page.locator('#four-view')).toHaveValue('army1');
    await expect(page.locator('#four-toggle')).toBeHidden();

    await page.locator('#four-army-screen [data-hud-menu]').click();
    await page.locator('.four-playback-options > summary').click();
    await page.locator('#four-menu').click();
    await expect(page.locator('#four-return')).toBeInViewport();
    await page.locator('#four-setup-summary').press('Enter');
    const map = page.locator('#four-map');
    await map.focus();
    await map.selectOption('outpost');
    await expect(map).toBeFocused();
    await expect(details).toHaveJSProperty('open', true);
    await page.locator('#four-variants label:has(input[value="3"])').click();
    await page.locator('label:has(#four-team-mode)').click();
    await page.locator('[data-team="army2"]').selectOption('army1');
    await page.locator('#four-mode').selectOption('spectator');
    await expect(summary).toContainText(locale === 'ja' ? 'CPU 3軍で観戦 · 同盟戦 · 30ラウンド判定' : 'Watch 3 CPUs · Alliance match · 30-round decision');
    await page.locator('#four-setup-confirm').click();
    await expect(details).toHaveJSProperty('open', false);
    await expect(start).toBeFocused();
    await start.press('Enter');
    await expect(page.locator('#four-alliance-error')).toContainText(locale === 'ja' ? '2組以上' : 'at least two teams');
    await expect(page.locator('#four-team-army1')).toBeFocused();
    await expect(details).toHaveJSProperty('open', false);
    await page.locator('[data-team="army3"]').selectOption('army2');
    await expect(page.locator('#four-alliance-error')).toHaveCount(0);
    await start.press('Enter');
    await expect(page.locator('#four-view')).toHaveValue('all');
    await expect(page.locator('.four-map-heading h2')).toHaveText(locale === 'ja' ? '中央都市の争奪' : 'Contest for the Central Towns');
    await expect(page.locator('#four-army-info > *')).toHaveCount(3);
    await expect(page.locator('#four-toggle')).toHaveAttribute('aria-pressed', 'false');
  });

  test(`multi-army preferences, tile inspection and turn controls ${width}/${locale}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    const original = { muted: true, volume: 0.44, fieldTrack: 'dawn', armyTracks: true, blueFieldTrack: 'rock-blue' };
    await page.addInitScript((value) => localStorage.setItem('ministr.music.settings', JSON.stringify(value)), original);
    await title(page, locale);
    await openTitlePanel(page, 'settings');
    await page.locator('#title-cpu-speed').selectOption('4');
    await page.locator('#title-board-zoom').selectOption('150');
    await openTitlePanel(page, 'home');
    await page.locator('.title-map-card[data-map-id="skirmish"]').click();
    await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
    await disclosures(page, '#four-music-settings');
    await expect(page.locator('#four-music-on')).not.toBeChecked();
    await expect(page.locator('#four-music-army4')).toBeDisabled();
    await page.locator('#four-music-by-army').check();
    await page.locator('#four-music-army4').selectOption('wave-signal');
    await page.locator('#four-music-shared').selectOption('night-patrol');
    await page.locator('#four-music-volume').evaluate((e) => {
      (e as HTMLInputElement).value = '30';
      e.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.locator('#four-setup-summary').click();
    await page.locator('#four-map').selectOption(width === 390 ? 'compact' : 'strait');
    await page.locator('#four-start').click();
    await expect(page.locator('#four-speed')).toHaveValue('4');
    await expect(page.locator('#four-zoom-label')).toHaveText('150%');
    await expect(page.locator('#four-board > button').first()).toHaveCSS('width', '66px');
    await disclosures(page, '#four-terrain-legend');
    await expect(page.locator('#four-terrain-legend')).toContainText(locale === 'ja' ? '森林' : 'Forest');
    await page.locator('#four-board .unit.army1').first().locator('..').click();
    await disclosures(page, '#four-tile-info');
    await expect(page.locator('#four-tile-rows')).toContainText(locale === 'ja' ? '移動コスト' : 'Move cost');
    await expect(page.locator('#four-tile-rows')).toContainText(locale === 'ja' ? '地形防御' : 'Terrain defense');
    if (width === 390) await page.locator('#four-mobile-panel').click();
    await page.locator('#four-tile-info').screenshot({ path: info.outputPath(`systems-v161-tile-${width}.png`), animations: 'disabled' });
    if (width === 390) await page.locator('#four-command-panel [data-hud-close]').click();
    await page.locator('[aria-controls="four-hud-menu"][data-hud-menu]').click();
    await disclosures(page, '#four-music-settings');
    await expect(page.locator('#four-music-army4')).toHaveValue('wave-signal');
    await expect(page.locator('#four-music-volume')).toHaveValue('30');
    await page.locator('#four-music-settings').screenshot({ path: info.outputPath(`systems-v161-music-${width}.png`), animations: 'disabled' });
    if (width === 390) await page.locator('#four-command-panel [data-hud-close]').click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: info.outputPath(`systems-v161-controls-${width}.png`), animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    const confirmations: string[] = [];
    page.on('dialog', (dialog) => confirmations.push(dialog.message()));
    if (width === 390) {
      const end = page.locator('#four-mobile-host [data-quick-action="endTurn"]');
      await expect(end).toHaveCSS('background-color', 'rgb(201, 68, 55)');
      const ready = await page.locator('#four-mobile-next strong').innerText();
      const prompt = page.getByRole('dialog', { name: 'ターン終了' });
      await end.click();
      await expect(prompt).toContainText(`未行動の自軍ユニットが ${ready} 部隊`);
      await expect(prompt).toContainText(/占領 \d+・攻撃 \d+・自動補給 \d+・生産可能施設 \d+/);
      await expect(prompt.locator('[value=cancel]')).toBeFocused();
      await prompt.screenshot({ path: info.outputPath('systems-multi-end-confirmation.png') });
      await prompt.locator('[value=cancel]').click();
      await expect(end).toBeFocused();
      await expect(page.locator('#four-army-screen')).toHaveAttribute('data-record-count', '0');
      await freezeSceneClock(page);
      await end.click();
      await prompt.locator('[value=end]').click();
      await expect(page.locator('#four-mobile-toggle')).toHaveClass(/mobile-action-primary/);
      await expect(end).toHaveCount(0);
      await expect(page.locator('#four-mobile-host .mobile-action-primary')).toHaveCount(1);
      expect(confirmations).toEqual([]);
    } else {
      await page.locator('#four-hud-end').click();
      expect(confirmations).toHaveLength(1);
      expect(confirmations[0]).toContain('Ready units remaining');
      await expect(page.locator('#mobile-end-confirmation')).toHaveCount(0);
    }
    await page.reload();
    await page.locator('.title-map-card[data-map-id="skirmish"]').click();
    await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
    await disclosures(page, '#four-music-settings');
    await expect(page.locator('#four-music-by-army')).toBeChecked();
    await expect(page.locator('#four-music-army4')).toHaveValue('wave-signal');
    await expect(page.locator('#four-music-shared')).toHaveValue('night-patrol');
    await expect(page.locator('#four-music-volume')).toHaveValue('30');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ministr.music.settings')!))).toEqual(original);
  });
}

test('visible enemy danger and tile information stay scoped to the viewed army and saved CPU speed', async ({ page }, info) => {
  const fixture = fourArmyBattleFixture('army1');
  await page.setViewportSize({ width: 1280, height: 844 });
  await title(page, 'en');
  await openTitlePanel(page, 'settings');
  await page.locator('#title-cpu-speed').selectOption('0.5');
  await openTitlePanel(page, 'home');
  await page.locator('.title-map-card[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await disclosures(page, '.four-tools');
  await page.locator('#four-file').setInputFiles({ name: 'front.json', mimeType: 'application/json', buffer: Buffer.from(fixture.text) });
  await expect(page.locator('#four-notice')).toHaveText('Loaded and paused.');
  await expect(page.locator('#four-speed')).toHaveValue('4');
  await page.locator('#four-show-threats').check();
  await expect(page.locator('#four-threat-hint')).toBeVisible();
  await expect(page.locator('#four-board .enemy-attack-zone').first()).toBeAttached();
  await expect(page.locator('#four-board .tile.fog .unit')).toHaveCount(0);
  const unseen = page.locator('#four-board .tile.fog').first();
  await unseen.click();
  await disclosures(page, '#four-tile-info');
  await expect(page.locator('#four-tile-rows')).toContainText('Unseen.');
  await expect(page.locator('#four-tile-rows')).not.toContainText('Visible unit');
  await expect(page.locator('#four-tile-rows')).not.toContainText('Capture remaining');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: info.outputPath('systems-v161-visible-threat.png'), animations: 'disabled' });
  await page.locator('#four-show-threats').uncheck();
  await expect(page.locator('#four-board .enemy-attack-zone')).toHaveCount(0);
});

test('one map card opens standard and multiplayer variants without replacing the standard briefing on back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await title(page, 'ja');
  const card = page.locator('.title-map-card[data-map-id="outpost"]');
  await expect(card).toContainText('2〜4軍');
  await card.click();
  await expect(page.locator('#briefing-match-variants input[value="standard"]')).toBeChecked();
  await page.locator('#briefing-match-variants label:has(input[value="3"])').click();
  await expect(page.locator('#briefing-title')).toContainText('中央都市の争奪');
  await expect(page.locator('#four-start-summary')).toContainText('30ラウンド判定');
  await page.locator('#four-variants label:has(input[value="standard"])').click();
  await expect(page.locator('#briefing-match-variants input:checked')).toBeFocused();
  await page.locator('#begin-operation').click();
  await expect(page.locator('#board-viewport')).toBeFocused();
  await expect(page.locator('#app .map-turn-status')).toBeVisible();
  await expect(page.locator('#mobile-end')).toBeEnabled();
  await page.locator('#open-title').click();
  await card.click();
  await page.locator('#briefing-match-variants label:has(input[value="2"])').click();
  await page.locator('#four-start').click();
  await expect(page.locator('#four-army-info > *')).toHaveCount(2);
  await expect(page.locator('#four-turn')).toContainText('/20');
  await expect(page.locator('#four-army-screen .mobile-action-primary')).toContainText('ターン終了');
  await page.locator('#four-mobile-panel').click();
  await expect(page.locator('#four-command-panel')).toBeFocused();
  await page.locator('#four-title').click();
  await expect(page.locator('#title-heading')).toBeFocused();
  await page.locator('#title-resume-multiplayer').click();
  await expect(page.locator('#four-army-info > *')).toHaveCount(2);
});

test('the common list keeps the three multiplayer cards and starts the river terrain', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await title(page, 'en');
  await page.locator('.title-map-card[data-map-id="multiplayer:strait"]').click();
  await expect(page.locator('#four-start-summary')).toContainText('17 × 15');
  await expect(page.locator('#four-variants input')).toHaveCount(3);
  await page.locator('#four-close').click();
  await expect(page.locator('.title-map-card[data-map-id="multiplayer:strait"]')).toBeFocused();
  await page.locator('.title-map-card[data-map-id="multiplayer:wide"]').click();
  await expect(page.locator('#four-start-summary')).toContainText('32 × 32');
  await expect(page.locator('#four-variants input')).toHaveCount(1);
  await page.locator('#four-close').click();
  await page.locator('.title-map-card[data-map-id="multiplayer:frontier"]').click();
  await expect(page.locator('#four-variants input')).toHaveCount(3);
  await expect(page.locator('#four-start-summary')).toContainText('32 × 32');
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-variants label:has(input[value="4"])').click();
  await expect(page.locator('#four-unit-limit')).toHaveText('Up to 28 units per army including cargo');
  await page.locator('#four-setup-confirm').click();
  await page.locator('#four-start').click();
  await expect(page.locator('#four-army-info')).toContainText('10/28');
  await expect(page.locator('#four-board > button')).toHaveCount(1024);
  await expect(page.locator('#four-board > .tile[data-x="20"][data-y="7"]')).toHaveClass(/\bsea\b/);
  await expect(page.locator('#four-board > .tile[data-x="20"][data-y="8"]')).toHaveClass(/\broad\b/);
  await expect(page.locator('#four-board > .tile[data-x="19"][data-y="16"]')).toHaveClass(/\broad\b/);
  await expect(page.locator('#four-board > .tile[data-x="16"][data-y="24"]')).toHaveClass(/\broad\b/);
  await page.locator('.four-map-panel').screenshot({ path: info.outputPath('systems-new-four-fronts.png') });
});

test('continue and record import route verified old saves to the right match', async ({ page }) => {
  const normal = normalResearchTestEntries();
  const study = valueOf(await forkResearch(researchReplayFixture(), 0));
  const four = JSON.stringify(fourArmySpectatorFixture(2));
  await page.addInitScript(
    ({ normal, study, four }) => {
      for (const [key, raw] of Object.entries(normal)) localStorage.setItem(key, raw);
      localStorage.setItem('ministr.research.manual', study);
      localStorage.setItem('ministr.fourArmy.save.1', four);
    },
    { normal, study: JSON.stringify(study), four },
  );
  await title(page, 'en');
  const upload = async (raw: string) => {
    await openTitlePanel(page, 'records');
    await page.locator('#title-replay-file').setInputFiles({ name: 'saved.json', mimeType: 'application/json', buffer: Buffer.from(raw) });
  };
  await openTitlePanel(page, 'records');
  await expect(page.locator('#title-panel-heading')).toBeFocused();
  await page.locator('[data-multiplayer-save="ministr.fourArmy.save.1"]').click();
  await expect(page.locator('#four-turn')).toContainText('2 commands');
  await expect(page.locator('#four-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#four-title').click();
  await upload(JSON.stringify({ format: 'ministr-four-army-match', schemaVersion: 6 }));
  await expect(page.locator('.title-notice')).not.toContainText('Verifying');
  await openTitlePanel(page, 'home');
  await expect(page.locator('#title-resume-multiplayer')).toBeVisible();
  await upload(four);
  await openTitlePanel(page, 'records');
  await expect(page.locator('#title-record-replay')).toBeEnabled();
  await page.locator('#title-record-replay').click();
  await expect(page.locator('#four-replay-count')).toBeVisible();
  await page.locator('#four-title').click();
  await upload(JSON.stringify(study));
  await expect(page.locator('.research-status')).toBeVisible();
  await page.locator('#open-title').click();
  await upload(normal['ministr.save.manual']!);
  await expect(page.locator('#board-viewport')).toBeVisible();
  await expect(page.locator('.research-status')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ministr.fourArmy.save.1'))).toBe(four);
});

test('opens revised outpost variants from one card and lets the player change starting site', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await title(page, 'ja');
  await page.locator('.title-map-card[data-map-id="outpost-assault"]').click();
  await expect(page.locator('#briefing-title')).toHaveText('前哨基地強襲・改');
  await expect(page.locator('#briefing-match-variants input[value="standard"]')).toBeChecked();
  await page.locator('#briefing-match-variants label:has(input[value="3"])').click();
  await expect(page.locator('#four-start-summary')).toContainText('守備1軍・強襲2軍');
  await expect(page.locator('#four-unit-limit')).toHaveText('各軍12部隊まで（搭載込み）');
  await expect(page.locator('#four-start-summary')).toContainText('第20ラウンドまで防衛');
  await page.locator('#four-setup-summary').press('Enter');
  await page.locator('#four-variants label:has(input[value="4"])').click();
  await expect(page.locator('#four-start-summary')).toContainText('守備2軍・強襲2軍');
  await page.locator('#four-site-army1').selectOption('1');
  await expect(page.locator('#four-site-army1')).toHaveValue('1');
  await page.locator('#four-setup-confirm').click();
  await page.locator('#four-start').press('Enter');
  await expect(page.locator('.four-map-heading h2')).toHaveText('前哨基地強襲・改');
  await expect(page.locator('#four-board > button')).toHaveCount(252);
  await expect(page.locator('#four-board > [data-x="1"][data-y="1"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await page.screenshot({ path: info.outputPath('outpost-fixed-teams-mobile.png'), animations: 'disabled' });
});

test('starts the wide homelands with the southern desert on the board', async ({ page }) => {
  await title(page, 'ja');
  await page.locator('.title-map-card[data-map-id="skirmish"]').click();
  await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
  await page.locator('#four-setup-summary').click();
  await page.locator('#four-map').selectOption('wide-homelands');
  await expect(page.locator('#four-start-summary')).toContainText('32ラウンド判定');
  await expect(page.locator('#four-unit-limit')).toHaveText('各軍24部隊まで（搭載込み）');
  await page.locator('#four-setup-confirm').click();
  await page.locator('#four-start').click();
  await expect(page.locator('.four-map-heading h2')).toHaveText('広域・四つの国土');
  await expect(page.locator('#four-board > button')).toHaveCount(1024);
  await expect(page.locator('#four-army-info')).toContainText('8/24');
  await expect(page.locator('#four-board > [data-x="18"][data-y="26"] .terrain-art')).toHaveAttribute('style', /sepia/);
});

for (const [width, locale] of [
  [390, 'ja'],
  [1280, 'en'],
] as const) {
  test(`edits multiplayer music and scenes independently from the title at ${width}/${locale}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript((lang) => localStorage.setItem('ministr.locale', lang), locale);
    await page.goto('/');
    await openTitlePanel(page, 'settings');
    const multi = page.locator('fieldset').filter({ has: page.locator('#title-four-music-settings') });
    await expect(multi.locator('legend')).toHaveText(locale === 'ja' ? '複数軍' : 'Multiplayer match');
    await page.locator('#battle-scenes-multiArmy-title').uncheck();
    await page.locator('#action-scenes-multiArmy-title').uncheck();
    await expect(page.locator('#battle-scenes-twoArmy-title')).toBeChecked();
    await expect(page.locator('#action-scenes-twoArmy-title')).toBeChecked();
    await multi.locator('summary').click();
    await page.locator('#title-four-music-by-army').check();
    await page.locator('#title-four-music-army4').selectOption('wave-signal');
    await page.locator('#title-four-music-shared').selectOption('night-patrol');
    await multi.screenshot({ path: info.outputPath(`systems-title-multiplayer-${width}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    await page.reload();
    await page.locator('[data-map-id="skirmish"]').click();
    await page.locator('#briefing-match-variants label:has(input[value="4"])').click();
    await disclosures(page, '#four-music-settings');
    await expect(page.locator('#four-music-army4')).toHaveValue('wave-signal');
    await expect(page.locator('#four-music-shared')).toHaveValue('night-patrol');
    await expect(page.locator('#battle-scenes-multiArmy')).not.toBeChecked();
    await expect(page.locator('#action-scenes-multiArmy')).not.toBeChecked();
    expect(await page.evaluate(() => localStorage.getItem('ministr.music.settings'))).toBeNull();
  });
}
