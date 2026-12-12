import { describe, expect, it } from 'vitest';
import { renderBattleScene, type BattleParticipant, type BattleScene } from './battleScene';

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
    expect(root.querySelector('.battle-impact')).toBeNull();
    expect(root.querySelector('.battle-defender .battle-hp')?.getAttribute('aria-valuenow')).toBe('100');
  });
});
