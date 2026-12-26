import { describe, expect, it, vi } from 'vitest';
import type { PostMatch } from '../game/postMatch';
import { bindPostMatch, renderPostMatch } from './postMatchView';

function fixture(): PostMatch {
  const armies = ['red', 'blue', 'green', 'yellow'];
  return {
    armies: armies.map((army, i) => ({
      army,
      kills: i,
      losses: 1,
      lossCost: 7000,
      captures: 2,
      income: 13000,
      byKind: i === 3 ? [] : [{ kind: 'infantry', deployed: 3, kills: i, losses: 1, captures: 2 }],
    })),
    trend: [0, 6, 17].map((index, step) => ({
      index,
      round: step || 1,
      armies: armies.map((army, i) => ({
        army,
        value: 4000 * step + i,
        units: 5 - step + i,
        sites: step + i,
        income: 1000 * (step + i),
        gold: 5000 + 10 * step + i,
      })),
    })),
    highlights: [
      { type: 'battle', index: 1, round: 1, army: 'red', kind: 'tank', target: 'blue', damage: 70, kills: 1, swing: 7000, position: { x: 0, y: 3 } },
      { type: 'capture', index: 9, round: 2, army: 'blue', kind: 'infantry', damage: 0, kills: 0, swing: 0, position: { x: 2, y: 0 } },
      { type: 'turning', index: 17, round: 2, army: 'green', damage: 0, kills: 0, swing: 9000 },
    ],
    awards: [
      { type: 'kills', army: 'blue', id: '<img src=x onerror="boom()">', kind: 'tank', value: 1 },
      { type: 'captures', army: 'red', id: 'unit2', kind: 'infantry', value: 2 },
      { type: 'survival', army: 'green', id: 'unit3', kind: 'apc', value: 2 },
    ],
  };
}
function render(stats = fixture(), en = true) {
  const root = document.createElement('section');
  root.innerHTML = renderPostMatch(stats, (army) => (army === 'red' ? '<b>Red & "A"</b>' : army), en);
  return root;
}

describe('post-match report', () => {
  it('switches all five metrics and scrubs from the final round to the opening without issuing replay actions', () => {
    const root = render();
    const play = vi.fn();
    bindPostMatch(root, play);
    const graph = root.querySelector('.post-trend')!;
    const select = graph.querySelector('select')!;
    const slider = graph.querySelector('input')!;
    const legend = () => Array.from(graph.querySelectorAll('li b'), (b) => b.textContent);
    expect(slider.getAttribute('aria-valuetext')).toBe('Round 2');
    expect(legend()).toEqual(['8,000', '8,001', '8,002', '8,003']);
    expect(graph.querySelectorAll('polyline')).toHaveLength(4);
    expect(new Set(Array.from(graph.querySelectorAll('polyline'), (line) => line.getAttribute('stroke-dasharray'))).size).toBe(4);
    for (const [metric, label, first] of [
      ['units', 'Units', '3'],
      ['sites', 'Facilities', '2'],
      ['income', 'Round income', '2,000'],
      ['gold', 'Funds', '5,020'],
      ['value', 'Strength', '8,000'],
    ] as const) {
      select.value = metric;
      select.dispatchEvent(new Event('change'));
      expect(graph.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(label);
      expect(legend()[0]).toBe(first);
    }
    slider.value = '1';
    slider.dispatchEvent(new Event('input'));
    expect(graph.querySelector('output')?.textContent).toBe('Round 1');
    expect(legend()[3]).toBe('4,003');
    slider.value = '0';
    slider.dispatchEvent(new Event('input'));
    expect(slider.getAttribute('aria-valuetext')).toBe('Start');
    expect(legend()[0]).toBe('0');
    expect(play).not.toHaveBeenCalled();
  });

  it('keeps the metric label as text when redrawing the graph', () => {
    const root = render();
    bindPostMatch(root, vi.fn());
    const select = root.querySelector('select')!;
    const label = 'Strength "A" & <B>';
    select.selectedOptions[0]!.textContent = label;
    select.dispatchEvent(new Event('change'));
    expect(root.querySelector('.post-plot svg')?.getAttribute('aria-label')).toBe(label);
    expect(root.querySelectorAll('.post-plot svg > *')).toHaveLength(4);
  });

  it('escapes names and IDs and renders localized army, unit and award details', () => {
    const root = render(fixture(), false);
    expect(root.querySelectorAll('.post-score article')).toHaveLength(4);
    expect(root.querySelector('.post-score h4')?.textContent).toBe('<b>Red & "A"</b>');
    expect(root.querySelector('.post-awards small')?.textContent).toBe('<img src=x onerror="boom()">');
    expect(root.querySelector('img, h4 b, [onerror]')).toBeNull();
    expect(root.querySelectorAll('.post-score table')).toHaveLength(3);
    expect(root.querySelector('th[scope="row"]')?.textContent).toBe('歩兵');
    expect(root.querySelector('.post-score dl')?.textContent).toContain('損失額7,000');
    expect(root.querySelector('.post-trend select')?.textContent).toContain('ラウンド収入');
    expect(root.querySelector('.post-awards')?.textContent).toContain('最長生存 · 2R');
    expect(root.querySelector('.post-highlights')?.textContent).toContain('70 HP · 1 撃破');
    expect(root.querySelector('.post-highlights')?.textContent).toContain('Δ 9,000G');
    expect(render().querySelector('.post-awards')?.textContent).toContain('Most captures');
  });

  it('rebinds highlight playback once, clamps the start and preserves zero or missing coordinates', () => {
    const root = render();
    const stale = vi.fn(),
      current = vi.fn();
    bindPostMatch(root, stale);
    bindPostMatch(root, current);
    root.querySelectorAll<HTMLButtonElement>('button[data-highlight]').forEach((button) => button.click());
    expect(stale).not.toHaveBeenCalled();
    expect(current.mock.calls).toEqual([
      [0, 1, { x: 0, y: 3 }],
      [7, 9, { x: 2, y: 0 }],
      [15, 17, undefined],
    ]);
  });

  it('handles a single all-zero sample, empty awards and absent history', () => {
    const stats: PostMatch = {
      armies: [],
      highlights: [],
      awards: [],
      trend: [{ round: 1, index: 0, armies: [{ army: 'red', units: 0, value: 0, gold: 0, income: 0, sites: 0 }] }],
    };
    const root = render(stats, false);
    bindPostMatch(root, vi.fn());
    expect(root.querySelector('input')?.disabled).toBe(true);
    expect(root.querySelector('output')?.textContent).toBe('開始時');
    expect(root.querySelector('polyline')?.getAttribute('points')).not.toMatch(/NaN|Infinity/);
    expect(root.querySelector('.post-awards')?.textContent).toContain('該当部隊はありません');
    const empty = render({ ...stats, trend: [] });
    bindPostMatch(empty, vi.fn());
    expect(empty.querySelector('.post-trend')).toBeNull();
    expect(empty.textContent).toContain('No major events.');
    expect(empty.textContent).toContain('No awards.');
  });
});
