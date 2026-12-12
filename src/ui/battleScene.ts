import { armyEmblem } from './fourArmyEmblems';
import type { PlayerId } from '../game';
import type { FourArmyId } from '../game/fourArmyFoundation';
import type { CombatParticipant, CombatSummary } from '../game/combatSummary';
import { unitDefinitions } from '../game/units';
import { unitNames, terrainNames, weaponNames } from './labels';
import { getLocale } from './locale';
import { escapeHtml } from './strings';
import { renderSpectatorSceneControls } from './spectatorSceneControls';

export const BATTLE_SCENE_DURATION_MS = 3_600;
/** One clock for CSS, sound effects and the skippable scene lifetime. */
export const BATTLE_SCENE_TIMING = {
  fire: 750,
  impact: 1_125,
  counterFire: 1_875,
  counterImpact: 2_250,
  result: 2_700,
} as const;

export type BattleParticipant = CombatParticipant<PlayerId | FourArmyId>;
export type BattleScene = CombatSummary<PlayerId | FourArmyId>;
export { combatSummaryForCommand as battleSceneForCommand } from '../game/combatSummary';

function clampedHp(hp: number): number {
  return Math.max(0, Math.min(100, Math.round(hp)));
}

/** The summary only exposes the target terrain. Split the horizon for shore
 * engagements so the land unit stays on dry ground and the ship in water. */
function landscape(scene: BattleScene): string {
  const { terrain } = scene;
  const land = ['mountain', 'forest', 'swamp'].includes(terrain) ? 'highland' : ['plain', 'beach', 'sea'].includes(terrain) ? 'plain' : 'city';
  const attacker = unitDefinitions[scene.attacker.kind].movementProfile;
  const defender = unitDefinitions[scene.defender.kind].movementProfile;
  const overWater = terrain === 'sea' || attacker === 'sea' || defender === 'sea';
  const setting = (profile: string) => (profile === 'sea' || (profile === 'air' && overWater) ? 'sea' : land);
  const left = setting(attacker);
  const right = setting(defender);
  const layer = (setting: string, half = '') => `<div class="battle-landscape battle-setting-${setting}${half}" aria-hidden="true"></div>`;
  return left === right ? layer(left) : layer(left, ' battle-left') + layer(right, ' battle-right');
}

/** A modal, skippable combat tableau using the same unit sprites as the map. */
export function renderBattleScene(scene: BattleScene, spectating = false): string {
  const english = getLocale() === 'en';
  const labels = english
    ? {
        title: 'Engagement',
        attacker: 'ATTACKER',
        defender: 'DEFENDER',
        terrain: 'Terrain',
        hp: 'HP',
        noDamage: 'No damage',
        destroyed: 'DESTROYED',
        skip: 'Skip scene',
        red: 'RED TEAM',
        blue: 'BLUE TEAM',
        aim: 'TARGET LOCK',
        strike: 'STRIKE',
        counter: 'COUNTER',
        result: 'RESULT',
        complete: 'Engagement complete',
      }
    : {
        title: '戦闘発生',
        attacker: '攻撃側',
        defender: '防衛側',
        terrain: '戦場',
        hp: 'HP',
        noDamage: 'ダメージなし',
        destroyed: '撃破',
        skip: '演出をスキップ',
        red: '赤軍',
        blue: '青軍',
        aim: '照準',
        strike: '攻撃',
        counter: '反撃',
        result: '戦果',
        complete: '戦闘終了',
      };

  const combatant = (unit: BattleParticipant, role: 'attacker' | 'defender', incomingDamage: number): string => {
    const sideLabel = role === 'attacker' ? labels.attacker : labels.defender;
    const armyLabel = unit.owner === 'red' ? labels.red : unit.owner === 'blue' ? labels.blue : english ? `Army ${unit.owner.slice(-1)}` : `第${unit.owner.slice(-1)}軍`;
    const marker = unit.owner === 'red' ? '■' : unit.owner === 'blue' ? '●' : armyEmblem(unit.owner);
    const before = clampedHp(unit.hpBefore);
    const after = clampedHp(unit.hpAfter);
    const name = unitNames[unit.kind];
    const damageText = incomingDamage > 0 ? `−${Number(incomingDamage)} HP` : labels.noDamage;
    const result = after === 0 ? `<span class="battle-destroyed">${labels.destroyed}</span>` : '';
    const hitClass = incomingDamage > 0 ? ' battle-hit' : '';
    const fires = role === 'attacker' || scene.counterFired || scene.attacker.hpAfter < scene.attacker.hpBefore;
    const fireClass = fires ? ' battle-firing' : '';
    const profile = unitDefinitions[unit.kind].movementProfile;
    const target = role === 'attacker' ? scene.defender : scene.attacker;
    const airborneTarget = unitDefinitions[target.kind].movementProfile === 'air';
    return `<article class="battle-combatant battle-${role} battle-team-${escapeHtml(unit.owner)} battle-${profile}${hitClass}${fireClass}${after === 0 ? ' battle-destroyed-unit' : ''}">
      <div class="battle-unit-stage" aria-hidden="true">
        <span class="unit battle-sprite ${escapeHtml(unit.owner)} unit-${escapeHtml(unit.kind)}">
          <span class="unit-art"></span>
          <span class="battle-trail"></span>
          ${fires ? `<span class="battle-projectile battle-weapon-${escapeHtml(unit.weapon ?? 'cannon')}${airborneTarget ? ' battle-target-air' : ''}"></span>` : ''}
        </span>
        ${incomingDamage > 0 ? '<span class="battle-impact"></span>' : ''}
      </div>
      <div class="battle-status">
        <div class="battle-identity"><span class="battle-team-badge battle-team-badge-${escapeHtml(unit.owner)}">${marker} ${armyLabel}</span><span class="battle-side-label">${sideLabel}</span></div>
        <h3>${escapeHtml(name)}</h3><p class="battle-weapon">${unit.weapon ? escapeHtml(weaponNames[unit.weapon]) : ''}</p>
        <div class="battle-hp" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Number(after)}" aria-label="${escapeHtml(`${name} ${labels.hp} ${Number(after)}`)}">
          <span class="battle-hp-fill" style="--hp-before:${Number(before)}%;--hp-after:${Number(after)}%"></span>
        </div>
        <div class="battle-hp-label"><span>${labels.hp} ${Number(before)} → ${Number(after)}</span><strong>${damageText}</strong></div>
        ${result}
      </div>
    </article>`;
  };

  const hasCounter = scene.counterFired || scene.attacker.hpAfter < scene.attacker.hpBefore;
  const counterClass = hasCounter ? ' has-counter' : '';
  const lostUnit = scene.defender.hpAfter === 0 ? scene.defender : scene.attacker.hpAfter === 0 ? scene.attacker : undefined;
  const summary =
    scene.attacker.hpAfter === 0 && scene.defender.hpAfter === 0
      ? english
        ? 'Both units destroyed'
        : '両部隊が相討ち'
      : lostUnit
        ? english
          ? `${unitNames[lostUnit.kind]} destroyed`
          : `${unitNames[lostUnit.kind]}を撃破`
        : labels.complete;
  const timingStyle = Object.entries(
    scene.simultaneous ? { ...BATTLE_SCENE_TIMING, counterFire: BATTLE_SCENE_TIMING.fire, counterImpact: BATTLE_SCENE_TIMING.impact } : BATTLE_SCENE_TIMING,
  )
    .map(([key, value]) => `--battle-${key}:${value}ms`)
    .join(';');
  return `<div class="battle-scene-backdrop" role="dialog" aria-modal="true" aria-labelledby="battle-scene-title">
    <section class="battle-scene${spectating ? ' spectator-scene' : ''} battle-terrain-${escapeHtml(scene.terrain)}${counterClass}" style="${timingStyle};--battle-duration:${Number(BATTLE_SCENE_DURATION_MS)}ms">
      ${spectating ? renderSpectatorSceneControls() : ''}
      <header class="battle-scene-header">
        <div><p class="card-kicker">TACTICAL ENGAGEMENT</p><h2 id="battle-scene-title">${scene.ambush ? (english ? 'Ambush' : '待伏せ射撃') : scene.simultaneous ? (english ? 'Simultaneous fire' : '同時射撃') : labels.title}</h2></div>
        <span class="battle-scene-terrain">${labels.terrain} · ${escapeHtml(terrainNames[scene.terrain])}</span>
      </header>
      <div class="battle-phase-rail" aria-hidden="true">
        <span class="battle-phase-aim">01 · ${labels.aim}</span><span class="battle-phase-strike">02 · ${labels.strike}</span>
        ${hasCounter && !scene.simultaneous ? `<span class="battle-phase-counter">03 · ${labels.counter}</span>` : ''}<span class="battle-phase-result">${hasCounter && !scene.simultaneous ? '04' : '03'} · ${labels.result}</span>
      </div>
      <div class="battle-scene-arena">
        ${landscape(scene)}
        ${combatant(scene.attacker, 'attacker', scene.attacker.hpBefore - scene.attacker.hpAfter)}
        ${combatant(scene.defender, 'defender', scene.defender.hpBefore - scene.defender.hpAfter)}
      </div>
      ${hasCounter ? `<p class="battle-counter-note">${english ? 'Counterattack' : '反撃'} · −${scene.attacker.hpBefore - scene.attacker.hpAfter} HP</p>` : ''}
      <p class="battle-result"><span>${labels.result}</span><strong>${escapeHtml(summary)}</strong></p>
      <button id="battle-scene-skip" class="battle-scene-skip" type="button">${labels.skip}</button>
    </section>
  </div>`;
}
