import { renderTerrainPattern, renderTerrainFilter, terrainFilter } from './terrainAppearance';
import type { Board, PlayerId, ScenarioTheme, TerrainKind } from '../game';
import type { FourArmyId } from '../game/fourArmyFoundation';
import { bridgeAxes, roadMask, roadSurface } from './roadAppearance';
import type { Position } from '../game';

/** Close to the board's own tile colours, flattened for a few pixels per tile. */
const terrainColors: Record<TerrainKind, string> = {
  supplyDepot: '#b3a57a',
  plain: '#6e9b55',
  forest: '#3a6a45',
  road: '#b3a57a',
  mountain: '#7c876a',
  swamp: '#5a6e40',
  sea: '#347898',
  beach: '#d4bd7e',
  city: '#8c9a86',
  factory: '#8c9a86',
  airport: '#8c9a86',
  port: '#8c9a86',
  capital: '#8c9a86',
};
const previewTerrainKinds = Object.keys(terrainColors) as TerrainKind[];

/** Per-theme tweaks that mirror `.theme-* .tile.*` in style.css. */
const themeColors: Partial<Record<ScenarioTheme, Partial<Record<TerrainKind, string>>>> = {
  desert: { plain: '#c18b48', road: '#d0ae76' },
  snow: {
    plain: '#d6e3e5',
    road: '#c9d6d9',
    sea: '#4d9ab8',
    forest: '#2a4838',
    mountain: '#8b9caa',
  },
  urban: {
    plain: '#838580',
    road: '#bdb8a9',
    sea: '#203840',
    forest: '#56633f',
    mountain: '#6b6f77',
  },
  coastal: {
    plain: '#c3cf8f',
    road: '#c9b47f',
    sea: '#1aa9bd',
    forest: '#2f6a48',
    mountain: '#d6c295',
  },
};

type PreviewOwner = PlayerId | FourArmyId;
type PreviewBoard = Pick<Board, 'width' | 'height'> & { terrain: readonly (readonly { kind: TerrainKind; owner?: PreviewOwner }[])[] };

const ownerColors: Record<PreviewOwner | 'neutral', string> = {
  red: '#e0644f',
  blue: '#4f8fe0',
  army1: '#e0644f',
  army2: '#4f8fe0',
  army3: '#83d6ad',
  army4: '#cbb3f2',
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
