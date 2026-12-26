import { isUnitKindAvailable } from '../game/facilities';
import { combinedTactics, tacticalEnabled } from '../game/tactics';
import { terrainRules } from '../game/terrain';
import { FREE_PLAY_RULE_VERSION, terrainKinds, type GameState, type UnitKind } from '../game/types';
import { transportCapacity, unitCategory, unitCost, unitDefinitions, unitKinds, unitStats, type UnitCategory } from '../game/units';
import { weaponsForUnit } from '../game/weapons';
import { terrainNames, unitNames, weaponNames } from './labels';
import { getLocale } from './locale';
import './unitComparison.css';

type Rules = Pick<GameState, 'ruleVersion' | 'tactics' | 'transportTrial'>;
const catalog: Rules = { ruleVersion: FREE_PLAY_RULE_VERSION, tactics: { options: combinedTactics, weatherSeed: 0, revealed: { red: [], blue: [] } } };
const text = (ja: string, en: string) => (getLocale() === 'en' ? en : ja);
const classes = (): Record<UnitCategory, string> => ({ soft: text('歩兵・軽車両', 'Soft'), armor: text('装甲', 'Armor'), air: text('航空', 'Air'), sea: text('艦船', 'Naval') });

export function comparisonKinds(rules: Rules = catalog) {
  return unitKinds
    .filter((k) => isUnitKindAvailable(k, rules.ruleVersion) && (k !== 'submarine' || tacticalEnabled(rules, 'submarines')))
    .sort((a, b) => unitCost(a, rules.ruleVersion) - unitCost(b, rules.ruleVersion));
}

// Show each usable weapon slot. A category multiplier is independent of
// terrain, ammo remaining, range to a particular contact and damage rolls.
export function comparisonRows(left: UnitKind, right: UnitKind, rules: Rules = catalog) {
  const kinds = [left, right] as const;
  const row = (heading: string, cell: (k: UnitKind, i: number) => string | number) =>
    `<tr><th scope="row">${heading}</th>${kinds.map((k, i) => `<td>${cell(k, i)}</td>`).join('')}</tr>`;
  const section = (name: string) => `<tr class="compare-section"><th scope="colgroup" colspan="3">${name}</th></tr>`;
  const names = classes();
  const armaments = kinds.map((k) => weaponsForUnit(k, rules));
  const matchup = row(text('相手への倍率', 'vs other unit'), (_, i) => {
    const target = unitCategory[i === 0 ? right : left];
    const hits = armaments[i]!.filter((w) => w.effectiveness[target] > 0);
    return hits.length ? hits.map((w) => `<strong>×${w.effectiveness[target]}</strong> ${weaponNames[w.kind]}`).join('<br>') : text('攻撃不可', 'Cannot hit');
  });
  const stats = [
    row(text('生産費', 'Cost'), (k) => unitCost(k, rules.ruleVersion).toLocaleString('en-US') + ' G'),
    row(text('分類', 'Class'), (k) => names[unitCategory[k]]),
    matchup,
    row(text('生産施設', 'Facility'), (k) => terrainNames[unitDefinitions[k].productionTerrain]),
    row(text('移動力', 'Movement'), (k) => unitStats[k].movement),
    row(text('視界', 'Vision'), (k) => unitStats[k].vision),
    row(text('防御', 'Defense'), (k) => unitStats[k].defense),
    row(text('占領力', 'Capture'), (k) => unitStats[k].capturePower),
    row(text('搭載枠', 'Capacity'), (k) => transportCapacity(k, rules.ruleVersion, rules.transportTrial)),
    row(text('燃料', 'Fuel'), (k) => unitStats[k].fuel),
    row(text('毎手番消費', 'Fuel per turn'), (k) => unitStats[k].fuelPerTurn),
  ];
  const weapons = [0, 1].flatMap((slot) => {
    if (!armaments.some((loadout) => loadout[slot])) return [];
    return [
      section(slot === 0 ? text('主武装', 'Primary') : text('副武装', 'Secondary')),
      row(text('武器', 'Weapon'), (_, i) => {
        const w = armaments[i]![slot];
        return w ? weaponNames[w.kind] + (w.indirect ? text('（間接）', ' (indirect)') : '') : '—';
      }),
      row(text('威力', 'Power'), (_, i) => armaments[i]![slot]?.attack ?? '—'),
      row(text('射程', 'Range'), (_, i) => armaments[i]![slot]?.range.join('–') ?? '—'),
      row(text('弾数', 'Ammo'), (_, i) => armaments[i]![slot]?.ammo ?? '—'),
      ...(Object.keys(names) as UnitCategory[]).map((c) =>
        row(text('対', 'vs ') + names[c], (_, i) => {
          const factor = armaments[i]![slot]?.effectiveness[c];
          return factor ? '×' + factor : '—';
        }),
      ),
    ];
  });
  return [
    ...stats,
    ...weapons,
    section(text('地形ごとの移動コスト', 'Movement cost per tile')),
    ...terrainKinds.map((t) =>
      row(terrainNames[t], (k) => {
        const cost = terrainRules[t].movement[k];
        return Number.isFinite(cost) ? cost : '—';
      }),
    ),
  ].join('');
}

export function openUnitComparison(state?: Rules, initial?: UnitKind) {
  const kinds = comparisonKinds(state);
  const left = initial && kinds.includes(initial) ? initial : 'infantry';
  const right = left === 'tank' ? 'infantry' : 'tank';
  const dialog = document.createElement('dialog');
  dialog.id = 'unit-comparison';
  dialog.setAttribute('aria-labelledby', 'compare-heading');
  const pick = (kind: UnitKind, label: string) =>
    `<th scope="col"><div></div><select aria-label="${label}">${kinds.map((k) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${unitNames[k]}</option>`).join('')}</select></th>`;
  dialog.innerHTML = `<header><h2 id="compare-heading">${text('兵種比較', 'Unit comparison')}</h2><button type="button" autofocus>${text('閉じる', 'Close')}</button></header>
    <p>${state ? text('対局の規則', 'Match rules') : text('標準の全兵種・潜水艦あり', 'Standard roster including submarines')} · ${text('倍率は武器と相手の分類による相性です。地形・射程・潜航などは別に判定します。', 'Multipliers compare weapons against unit classes. Terrain, range and submersion apply separately.')}</p>
    <div class="compare-scroll" tabindex="0"><table aria-labelledby="compare-heading"><thead><tr><th scope="col">${text('項目', 'Stat')}</th>${pick(left, text('兵種 A', 'Unit A'))}${pick(right, text('兵種 B', 'Unit B'))}</tr></thead><tbody></tbody></table></div>`;
  const selects = [...dialog.querySelectorAll('select')];
  function draw() {
    const [a, b] = selects.map((s) => kinds.find((k) => s.value === k));
    if (!a || !b) return;
    selects.forEach((s, i) => {
      const kind = i === 0 ? a : b;
      s.previousElementSibling!.innerHTML = `<span class="unit ${i ? 'blue' : 'red'} unit-${kind}" aria-hidden="true"><span class="unit-art"></span></span><span>${unitNames[kind]}</span>`;
    });
    dialog.querySelector('tbody')!.innerHTML = comparisonRows(a, b, state);
  }
  draw();
  dialog.addEventListener('change', draw);
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}
