import { afterEach, expect, it } from 'vitest';
import { createBoard } from '../game';
import { renderTerrainArt, renderTerrainPattern, renderTerrainFilter, terrainFilter } from './terrainAppearance';
import { renderMapPreview } from './mapPreview';
import { renderTerrainLegend } from './terrainLegend';
import { setLocale } from './locale';

afterEach(() => setLocale('ja'));

it.each(['temperate', 'desert', 'snow', 'urban', 'coastal'] as const)('shares artwork and filters in board, preview and key for %s', (theme) => {
  const kinds = ['plain', 'forest', 'mountain', 'road', 'swamp', 'sea', 'beach', 'city', 'factory', 'airport', 'port', 'capital', 'supplyDepot'] as const;
  const board = createBoard(kinds.length, 1);
  kinds.forEach((kind, index) => {
    board.terrain[0]![index] = { kind };
  });
  const miniature = renderMapPreview(board, [], theme);
  const legend = renderTerrainLegend(theme);
  for (const kind of kinds) {
    const art = renderTerrainArt(kind, theme);
    expect(art).toContain(`filter:${terrainFilter(kind, theme)}`);
    expect(miniature).toContain(`data-terrain-art="${kind}"`);
    const rect = [...miniature.matchAll(/<rect class="map-preview-terrain"[^>]+>/g)].find((match) => match[0].includes(`data-terrain-art="${kind}"`))?.[0];
    expect(rect).toContain(terrainFilter(kind, theme) === 'none' ? 'filter="none"' : `filter="url(#`);
    expect(miniature).not.toContain('style="filter:');
    const filterId = rect?.match(/filter="url\(#([^)]*)\)"/)?.[1];
    if (filterId) expect(miniature).toContain(renderTerrainFilter(kind, theme, filterId));
    expect(renderTerrainPattern(kind, 'fixed-id')).not.toContain('filter:');
    expect(renderTerrainPattern(kind, 'fixed-id')).toContain('id="fixed-id"');
    expect(legend).toContain(art);
  }
  expect(miniature.match(/class="map-preview-terrain"/g)).toHaveLength(kinds.length);
});

it('uses safe fixed fallbacks for invalid kinds and themes', () => {
  expect(renderTerrainArt('constructor' as never, 'constructor' as never)).toBe(renderTerrainArt('plain', 'temperate'));
  expect(renderTerrainPattern('__proto__' as never, 'fixed-id')).toBe(renderTerrainPattern('plain', 'fixed-id'));
  expect(terrainFilter('sea', 'desert')).toBe('none');
  expect(terrainFilter('plain', 'desert')).not.toBe(terrainFilter('plain', 'temperate'));
  expect(terrainFilter('plain', 'snow')).not.toBe(terrainFilter('plain', 'temperate'));
});

it('uses the forest and mountain cells in the atlas and draws roads over grass', () => {
  expect(renderTerrainPattern('forest', 'forest-key')).toContain('viewBox="1 0 1 1"');
  expect(renderTerrainPattern('mountain', 'mountain-key')).toContain('viewBox="2 0 1 1"');
  expect(renderTerrainPattern('road', 'road-key')).toContain('viewBox="0 0 64 64"');
  expect(renderTerrainArt('road', 'temperate')).toContain('data-road-mask="10"');
  expect(renderTerrainArt('forest', 'temperate')).toContain('background-position:33.333333333333336% 0%');
});

it('uses independent painted sand and depot cells in the same four-by-three atlas', () => {
  const beach = renderTerrainArt('beach', 'temperate');
  const depot = renderTerrainArt('supplyDepot', 'temperate');
  expect(beach).toContain('background-size:400% 300%;background-position:100% 0%');
  expect(depot).toContain('background-size:400% 300%;background-position:100% 100%');
  expect(renderTerrainPattern('beach', 'sand')).toContain('viewBox="3 0 1 1"');
  expect(renderTerrainPattern('supplyDepot', 'depot')).toContain('viewBox="3 2 1 1"');
  expect(renderTerrainPattern('road', 'road')).toContain('width="256" height="192"');
  expect(terrainFilter('plain', 'snow')).toBe(terrainFilter('road', 'snow'));
});

it.each(['ja', 'en'] as const)('offers a collapsed static terrain key with supply and bridge explanations in %s', (locale) => {
  setLocale(locale);
  const html = renderTerrainLegend('desert');
  expect(html).not.toMatch(/<details[^>]*\sopen/);
  expect(html).toContain(locale === 'en' ? 'Terrain and facility key' : '地形・施設の凡例');
  expect(html).toContain(locale === 'en' ? 'Temporary bridge' : '仮設橋');
  expect(html).toContain(locale === 'en' ? 'does not repair HP' : 'HPは修理しません');
  expect(renderTerrainLegend('desert', true)).toMatch(/<details[^>]*\sopen/);
});

it('expresses the shared color operations as native SVG filters in sRGB', () => {
  expect(renderTerrainFilter('plain', 'temperate', 'color')).toBe('');
  const desert = renderTerrainFilter('plain', 'desert', 'color');
  expect(desert).toContain('color-interpolation-filters="sRGB"');
  expect(desert).toContain('<feColorMatrix type="matrix"');
  expect(desert).toContain('1.3935 -0.3575 -0.036');
  expect(desert).toContain('<feColorMatrix type="hueRotate" values="350"');
  expect(desert).toContain('<feFuncR type="linear" slope="1.05"');
  expect(renderTerrainFilter('plain', 'snow', 'color')).toContain('0.2126 0.7152 0.0722');
  expect(renderTerrainFilter('plain', 'constructor' as never, 'color')).toBe('');
});
