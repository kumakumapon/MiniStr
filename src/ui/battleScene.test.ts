import { describe, expect, it } from 'vitest';
import { BATTLE_SCENE_TIMING, renderBattleScene, type BattleParticipant, type BattleScene } from './battleScene';

function render(terrain: BattleScene['terrain'], left: BattleParticipant['kind'], right: BattleParticipant['kind'], damage = 30) {
  const root = document.createElement('div');
  root.innerHTML = renderBattleScene({
    terrain,
    attacker: { kind: left, owner: 'red', position: { x: 1, y: 0 }, hpBefore: 100, hpAfter: 100 },
    defender: { kind: right, owner: 'blue', position: { x: 2, y: 0 }, hpBefore: 100, hpAfter: 100 - damage },
  });
  return root;
}

describe('battle landscape and hit effects', () => {
  it.each([
    ['plain', 'tank', 'heavyTank', 'plain'],
    ['mountain', 'infantry', 'mech', 'highland'],
    ['forest', 'artillery', 'engineer', 'highland'],
    ['factory', 'tank', 'apc', 'city'],
    ['port', 'fighter', 'carrier', 'sea'],
    ['sea', 'fighter', 'helicopter', 'sea'],
    ['sea', 'submarine', 'destroyer', 'sea'],
  ] as const)('shows a single horizon in %s for %s and %s', (terrain, attacker, defender, expected) => {
    const root = render(terrain, attacker, defender);
    const layers = root.querySelectorAll('.battle-landscape');
    expect(layers).toHaveLength(1);
    expect(layers[0]!.classList.contains('battle-setting-' + expected)).toBe(true);
    expect(layers[0]!.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('.battle-attacker .battle-impact')).toBeNull();
    expect(root.querySelector('.battle-defender .battle-impact')).not.toBeNull();
    expect(root.querySelector('.battle-defender .battle-projectile')).toBeNull();
  });

  it('keeps ships on the water and vehicles ashore in both directions', () => {
    const fromShip = render('city', 'battleship', 'tank');
    expect(fromShip.querySelector('.battle-left.battle-setting-sea')).not.toBeNull();
    expect(fromShip.querySelector('.battle-right.battle-setting-city')).not.toBeNull();
    const fromLand = render('sea', 'rocket', 'destroyer');
    expect(fromLand.querySelector('.battle-left.battle-setting-plain')).not.toBeNull();
    expect(fromLand.querySelector('.battle-right.battle-setting-sea')).not.toBeNull();
    expect(fromLand.querySelector('.battle-sea .battle-impact')).not.toBeNull();
  });

  it('aims at airborne targets without playing a hit when no damage was dealt', () => {
    const root = render('airport', 'antiAir', 'fighter', 0);
    expect(root.querySelector('.battle-attacker .battle-projectile.battle-target-air')).not.toBeNull();
    expect(root.querySelector('.battle-hit')).toBeNull();
    expect(root.querySelector('.battle-impact')).toBeNull();
    expect(root.querySelector('.battle-defender .battle-hp')?.getAttribute('aria-valuenow')).toBe('100');
  });

  it('marks a zero-damage counter as a shot without adding a burst over the attacker', () => {
    const root = document.createElement('div');
    root.innerHTML = renderBattleScene({
      terrain: 'plain',
      attacker: { kind: 'tank', owner: 'army1', position: { x: 1, y: 0 }, hpBefore: 100, hpAfter: 100 },
      defender: { kind: 'infantry', owner: 'army3', position: { x: 2, y: 0 }, hpBefore: 100, hpAfter: 30 },
      counterFired: true,
    });
    expect(root.querySelectorAll('.battle-firing .battle-projectile')).toHaveLength(2);
    expect(root.querySelector('.battle-attacker.battle-hit')).toBeNull();
    expect(root.querySelector('.battle-defender.battle-hit .battle-unit-stage .battle-impact')).not.toBeNull();
  });

  it.each(['landingShip', 'transportHelicopter'] as const)('lets %s move and react to damage without returning fire', (kind) => {
    const root = render('sea', 'fighter', kind);
    const defender = root.querySelector('.battle-defender')!;
    expect(defender.querySelector('.battle-unit-stage[aria-hidden="true"] .battle-trail')).not.toBeNull();
    expect(defender.querySelector('.battle-impact')).not.toBeNull();
    expect(defender.querySelector('.battle-projectile')).toBeNull();
    expect(defender.classList.contains('battle-firing')).toBe(false);
    expect(root.querySelector('.battle-phase-counter')).toBeNull();
  });

  it.each([true, false])('keeps firing and hit motions independent during exchanges (simultaneous %s)', (simultaneous) => {
    const root = document.createElement('div');
    root.innerHTML = renderBattleScene({
      terrain: 'sea',
      attacker: { kind: 'fighter', owner: 'army1', position: { x: 1, y: 0 }, hpBefore: 100, hpAfter: 65, weapon: 'airMissile' },
      defender: { kind: 'helicopter', owner: 'army4', position: { x: 2, y: 0 }, hpBefore: 100, hpAfter: 48, weapon: 'machineGun' },
      counterFired: true,
      simultaneous: simultaneous || undefined,
    });
    const scene = root.querySelector<HTMLElement>('.battle-scene')!;
    expect(scene.querySelectorAll('.battle-hit.battle-firing .battle-sprite .battle-trail')).toHaveLength(2);
    expect(scene.querySelectorAll('.battle-projectile.battle-target-air')).toHaveLength(2);
    expect(scene.querySelectorAll('.battle-impact')).toHaveLength(2);
    expect(scene.style.getPropertyValue('--battle-counterFire')).toBe(`${simultaneous ? BATTLE_SCENE_TIMING.fire : BATTLE_SCENE_TIMING.counterFire}ms`);
    expect(scene.style.getPropertyValue('--battle-counterImpact')).toBe(`${simultaneous ? BATTLE_SCENE_TIMING.impact : BATTLE_SCENE_TIMING.counterImpact}ms`);
  });
});
