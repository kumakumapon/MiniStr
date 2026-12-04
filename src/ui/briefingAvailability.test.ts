import { afterEach, expect, it } from 'vitest';
import { SEA_AIR_RULE_VERSION } from '../game/types';
import { renderBriefingAvailability } from './briefingAvailability';
import { setLocale } from './locale';

const domains = () => [...document.querySelectorAll('[data-unit-domain] dd')].map((item) => item.textContent);

afterEach(() => {
  document.body.replaceChildren();
  setLocale('ja');
});

it('distinguishes neutral airfields and a deployed aircraft from a river with no port', () => {
  setLocale('en');
  const forces = {
    board: { terrain: [[{ kind: 'factory', owner: 'red' }, { kind: 'sea' }, { kind: 'airport' }]] },
    units: [{ kind: 'fighter', owner: 'red' }],
    productionRule: 'facility-v2',
    ruleVersion: SEA_AIR_RULE_VERSION,
    submarines: false,
  } as const;
  document.body.innerHTML = renderBriefingAvailability(forces);
  expect(domains()).toEqual(['Can produce', 'Unavailable', 'Deployed at start · Produce after capture']);
  document.body.innerHTML = renderBriefingAvailability({ ...forces, board: { terrain: forces.board.terrain.map((row) => row.filter((tile) => tile.kind !== 'airport')) } });
  expect(domains()[2]).toBe('Deployed at start');
  document.body.innerHTML = renderBriefingAvailability({ ...forces, productionRule: 'legacy-factory-air' });
  expect(domains()[2]).toBe('Deployed at start · Can produce · Produce after capture');
  expect(document.body.textContent).toContain('Transport helicopter');
  const canProduce = document.querySelector('[data-unit-domain="air"] [data-availability="production"]');
  expect(canProduce).not.toBeNull();
});

it('reports reserved forces and owned facilities only for the relevant army and production rule', () => {
  setLocale('en');
  const forces = {
    board: {
      terrain: [
        [
          { kind: 'factory', owner: 'red' },
          { kind: 'port', owner: 'blue' },
        ],
      ],
    },
    units: [{ kind: 'landingShip', owner: 'blue' }],
    productionRule: 'facility-v2',
    ruleVersion: SEA_AIR_RULE_VERSION,
    submarines: true,
    reserves: ['blue'],
  } as const;
  document.body.innerHTML = renderBriefingAvailability(forces, 'blue');
  expect(domains()).toEqual(['Produce after capture', 'Deployed on arrival · Produce after arrival', 'Unavailable']);
  expect(document.body.textContent).toContain('Submarine');
  document.body.innerHTML = renderBriefingAvailability({ ...forces, submarines: false, allied: () => true }, 'blue');
  expect(domains()[0]).toBe('Unavailable');
  expect(document.body.textContent).not.toContain('Submarine');
});
