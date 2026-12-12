import { renderTerrainPattern, renderTerrainFilter, terrainFilter } from './terrainAppearance';
import type { Board, PlayerId, ScenarioTheme, TerrainKind } from '../game';
import type { FourArmyId } from '../game/fourArmyFoundation';
import { bridgeAxes, roadMask, roadSurface } from './roadAppearance';
import type { Position } from '../game';

/** Tile means sampled from the rendered artwork at 64px. Large catalog maps
 * draw these flat colors beneath property markers and connected road paths. */
const terrainColors: Record<TerrainKind, string> = {
  plain: '#93b738',
  forest: '#3e6625',
  mountain: '#667d67',
  road: '#49515a',
  swamp: '#5c742c',
  sea: '#0f6e93',
  beach: '#e9c282',
  city: '#918647',
  factory: '#7c8751',
  airport: '#7d8658',
  port: '#537a78',
  capital: '#949d64',
  supplyDepot: '#b0985d',
};
const previewTerrainKinds = Object.keys(terrainColors) as TerrainKind[];

const themeColors: Partial<Record<ScenarioTheme, Partial<Record<TerrainKind, string>>>> = {
  desert: {
    plain: '#eebe81',
    forest: '#4f6433',
    mountain: '#a98c65',
    road: '#866848',
    swamp: '#987953',
    beach: '#f8dfae',
    city: '#be9c6d',
    factory: '#bc986b',
    airport: '#b9986b',
    capital: '#d0b27e',
    supplyDepot: '#d7b881',
  },
  snow: {
    plain: '#dbdbdb',
    forest: '#516c40',
    mountain: '#79887a',
    road: '#696969',
    swamp: '#6d7d4d',
    sea: '#33738b',
    city: '#9c946a',
    factory: '#8d9470',
    airport: '#8d9374',
    port: '#6a8483',
    capital: '#a7ad87',
    supplyDepot: '#baaa83',
  },
  urban: {
    plain: '#8d9579',
    forest: '#485042',
    mountain: '#646964',
    road: '#414749',
    swamp: '#595f4f',
    sea: '#40545d',
    city: '#767466',
    factory: '#707266',
    airport: '#707268',
    port: '#5c6565',
    capital: '#848679',
    supplyDepot: '#8b8679',
  },
  coastal: {
    plain: '#9ac824',
    forest: '#3d701d',
    mountain: '#6a876c',
    road: '#4d5864',
    swamp: '#607f23',
    sea: '#097aaa',
    city: '#9e903f',
    factory: '#85934d',
    airport: '#869256',
    port: '#578583',
    capital: '#9fab61',
    supplyDepot: '#bfa458',
  },
};

type PreviewOwner = PlayerId | FourArmyId;
type PreviewBoard = Pick<Board, 'width' | 'height'> & { terrain: readonly (readonly { kind: TerrainKind; owner?: PreviewOwner }[])[] };

const ownerColors: Record<PreviewOwner | 'neutral', string> = {
  red: '#e0644f',
  blue: '#4f8fe0',
  army1: '#e69f00',
  army2: '#56b4e9',
  army3: '#48c49f',
  army4: '#e59fc8',
  neutral: '#e4dccb',
};

const propertyKinds: ReadonlySet<TerrainKind> = new Set(['city', 'factory', 'airport', 'port', 'capital', 'supplyDepot']);

export interface PreviewUnit {
  owner: PreviewOwner;
  x: number;
  y: number;
}

/**
 * A decorative SVG miniature of a map: terrain, properties in their owner's
 * colour (headquarters larger), and starting units as dots. Only numbers and
 * fixed atlas URLs, generated IDs and validated coordinates reach the artwork;
 * no authored text is interpolated into the SVG. Returns '' for a board it cannot draw.
 */
let previewSerial = 0;

export function renderMapPreview(board: PreviewBoard, units: readonly PreviewUnit[], theme: ScenarioTheme, catalog = false, bridges?: readonly { position: Position }[]): string {
  const { width, height } = board;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 || width > 256 || height > 256) return '';
  const simple = catalog && Math.max(width, height) >= 32;
  const colors = { ...terrainColors, ...themeColors[theme] };
  const tiles: string[] = [];
  const properties: string[] = [];
  const artwork: string[] = [];
  const crossings = bridgeAxes(board, bridges);
  const patternKinds = new Map<string, { kind: TerrainKind; mask?: number }>();
  const overviewRoads = new Set<number>();
  const prefix = `terrain-preview-${++previewSerial}`;
  const patternId = (kind: TerrainKind, mask?: number) => `${prefix}-${kind}${mask === undefined ? '' : `-${mask}`}`;
  for (let y = 0; y < height; y += 1) {
    // Runs of one colour along a row share a rect, so a large custom map stays light.
    let runStart = 0;
    let runColor = '';
    let textureStart = 0;
    let textureKind: TerrainKind | undefined;
    let textureMask: number | undefined;
    for (let x = 0; x <= width; x += 1) {
      const tile = x < width ? board.terrain[y]?.[x] : undefined;
      const kind = previewTerrainKinds.find((known) => known === tile?.kind) ?? 'plain';
      const color = x < width ? colors[simple && kind === 'road' ? 'plain' : kind] : '';
      if (color !== runColor) {
        if (runColor) tiles.push(`<rect x="${runStart}" y="${y}" width="${x - runStart}" height="1" fill="${runColor}"/>`);
        runStart = x;
        runColor = color;
      }
      const mask = kind === 'road' ? roadMask(board, x, y, crossings) : undefined;
      if (simple && mask !== undefined) {
        overviewRoads.add(mask);
        artwork.push(`<use href="#${patternId('road', mask)}" data-road-mask="${mask}" transform="translate(${x} ${y}) scale(0.015625)"/>`);
      }
      const nextKind = x < width && !simple ? kind : undefined;
      const nextMask = nextKind === 'road' ? mask : undefined;
      if (nextKind) patternKinds.set(patternId(nextKind, nextMask), { kind: nextKind, mask: nextMask });
      if (nextKind !== textureKind || nextMask !== textureMask) {
        if (textureKind && x > textureStart) {
          const id = patternId(textureKind, textureMask);
          artwork.push(
            `<rect class="map-preview-terrain" data-terrain-art="${textureKind}"${textureMask === undefined ? '' : ` data-road-mask="${textureMask}"`} x="${textureStart}" y="${y}" width="${x - textureStart}" height="1" fill="url(#${id})" filter="${terrainFilter(textureKind, theme) === 'none' ? 'none' : `url(#${id}-color)`}"/>`,
          );
        }
        textureStart = x;
        textureKind = nextKind;
        textureMask = nextMask;
      }
      if (x === width || !tile || !propertyKinds.has(kind)) continue;
      const fill = ownerColors[tile.owner && Object.hasOwn(ownerColors, tile.owner) ? tile.owner : 'neutral'];
      const inset = kind === 'capital' ? 0.1 : 0.22;
      properties.push(`<rect class="map-preview-property" x="${x + inset}" y="${y + inset}" width="${1 - inset * 2}" height="${1 - inset * 2}" fill="${fill}"/>`);
    }
  }
  for (const [point, axis] of crossings) {
    const [x, y] = point.split(',').map(Number) as [number, number];
    const vertical = axis === 'vertical';
    artwork.push(`<rect x="${x + (vertical ? 0.25 : 0)}" y="${y + (vertical ? 0 : 0.25)}" width="${vertical ? 0.5 : 1}" height="${vertical ? 1 : 0.5}" fill="#a39575"/>`);
  }
  const dots = (simple ? [] : units)
    .filter((unit) => Number.isInteger(unit.x) && Number.isInteger(unit.y) && unit.x >= 0 && unit.y >= 0 && unit.x < width && unit.y < height)
    .map(
      (unit) =>
        `<circle class="map-preview-unit" cx="${Number(unit.x + 0.5)}" cy="${Number(unit.y + 0.5)}" r="0.26" fill="${ownerColors[Object.hasOwn(ownerColors, unit.owner) ? unit.owner : 'red']}" stroke="#0d1714" stroke-width="0.1"/>`,
    );
  const patterns = [...patternKinds].map(([id, { kind, mask }]) => renderTerrainPattern(kind, id, mask) + renderTerrainFilter(kind, theme, `${id}-color`));
  const flatRoads = [...overviewRoads].map((mask) => `<g id="${patternId('road', mask)}">${roadSurface(mask)}</g>`);
  return `<svg class="map-preview" viewBox="0 0 ${Number(width)} ${Number(height)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false" shape-rendering="crispEdges"><defs>${patterns.join('')}${flatRoads.join('')}</defs>${tiles.join('')}${artwork.join('')}${properties.join('')}<g shape-rendering="geometricPrecision">${dots.join('')}</g></svg>`;
}
