import { inspectAsymmetricMap } from './asymmetricMapInspection';
import { generatedHeight, type MapGenerationOptions } from './mapGenerator';
import { loadScenarioDefinitions, type InitialUnit, type ScenarioData, type ScenarioDefinition, type VictoryCondition } from './maps';
import { connectNaturalSites, naturalRandom, naturalSeed, naturalTerrain, type NaturalLandform } from './naturalTerrain';
import type { GameResult, PlayerId, Position, TerrainKind, UnitKind } from './types';

export type DailyRole = 'attack' | 'defend' | 'breakthrough' | 'escort';
type Template = {
  title: readonly [string, string];
  role: DailyRole;
  form: NaturalLandform;
  force: readonly [number, number];
  red: readonly UnitKind[];
  blue: readonly UnitKind[];
};
const defense = ['infantry', 'mech', 'tank', 'artillery', 'artillery', 'antiAir'] as const;

/** Insertion order is part of the d2 date contract. */
export const DAILY_D2_TEMPLATES = {
  'ridge-pass': {
    title: ['峠の突破', 'Ridge Pass'],
    role: 'attack',
    form: 'ridge',
    force: [0.8, 1.65],
    red: ['infantry', 'infantry', 'mech', 'tank', 'tank', 'apc', 'artillery'],
    blue: defense,
  },
  'river-defense': {
    title: ['河川防衛線', 'River Defense'],
    role: 'defend',
    form: 'river',
    force: [0.65, 1.25],
    red: ['infantry', 'infantry', 'mech', 'tank', 'artillery', 'engineer'],
    blue: ['infantry', 'mech', 'tank', 'tank', 'artillery', 'apc'],
  },
  'peninsula-defense': {
    title: ['半島の付け根', 'Peninsula Neck'],
    role: 'defend',
    form: 'peninsula',
    force: [0.65, 1.35],
    red: ['infantry', 'infantry', 'mech', 'artillery', 'tank', 'antiAir'],
    blue: ['infantry', 'infantry', 'tank', 'heavyTank', 'artillery', 'engineer'],
  },
  'coastal-landing': {
    title: ['沿岸上陸', 'Coastal Landing'],
    role: 'attack',
    form: 'channel',
    force: [0.7, 1.85],
    red: ['infantry', 'infantry', 'mech', 'tank', 'artillery', 'apc'],
    blue: ['infantry', 'mech', 'tank', 'artillery', 'antiAir', 'recon'],
  },
  'supply-cut': {
    title: ['補給路遮断', 'Supply Interdiction'],
    role: 'attack',
    form: 'ridge',
    force: [0.65, 1.4],
    red: ['infantry', 'infantry', 'mech', 'recon', 'tank', 'apc', 'apc'],
    blue: ['infantry', 'infantry', 'tank', 'artillery', 'rocket'],
  },
  breakout: {
    title: ['包囲脱出', 'Breakout'],
    role: 'breakthrough',
    form: 'river',
    force: [0.6, 1.25],
    red: ['infantry', 'infantry', 'apc', 'tank', 'artillery', 'recon', 'mech'],
    blue: ['infantry', 'mech', 'tank', 'heavyTank', 'artillery', 'recon'],
  },
  convoy: {
    title: ['船団護衛', 'Convoy Escort'],
    role: 'escort',
    form: 'channel',
    force: [0.65, 1.6],
    red: ['infantry', 'mech', 'recon', 'artillery', 'tank'],
    blue: ['infantry', 'infantry', 'tank', 'artillery', 'rocket', 'antiAir'],
  },
  'crossroads-hold': {
    title: ['要衝保持', 'Hold the Crossroads'],
    role: 'defend',
    form: 'ridge',
    force: [0.6, 1.35],
    red: ['infantry', 'infantry', 'tank', 'artillery', 'engineer', 'apc'],
    blue: ['infantry', 'mech', 'tank', 'tank', 'artillery', 'recon'],
  },
  'port-seizure': {
    title: ['港湾奪取', 'Seize the Port'],
    role: 'attack',
    form: 'coast',
    force: [0.7, 1.55],
    red: ['infantry', 'infantry', 'mech', 'recon', 'tank', 'tank', 'artillery'],
    blue: ['infantry', 'infantry', 'tank', 'artillery', 'artillery', 'recon'],
  },
  'high-ground': {
    title: ['高地奪取', 'Take the High Ground'],
    role: 'attack',
    form: 'ridge',
    force: [0.75, 1.6],
    red: ['infantry', 'mech', 'mech', 'tank', 'artillery', 'artillery'],
    blue: ['infantry', 'mech', 'tank', 'recon', 'artillery', 'engineer'],
  },
  meeting: {
    title: ['遭遇戦', 'Meeting Engagement'],
    role: 'attack',
    form: 'ocean',
    force: [0.75, 1.35],
    red: ['infantry', 'infantry', 'tank', 'artillery', 'apc', 'antiAir'],
    blue: ['infantry', 'mech', 'tank', 'artillery', 'recon', 'engineer'],
  },
} as const satisfies Record<string, Template>;
export type DailyD2Template = keyof typeof DAILY_D2_TEMPLATES;
export const dailyD2Templates = Object.keys(DAILY_D2_TEMPLATES) as DailyD2Template[];
export interface DailyD2Options {
  date: string;
  size: MapGenerationOptions['size'];
  seed: string;
  template: DailyD2Template;
}

const standard = [{ type: 'eliminate' }, { type: 'captureCapital' }] as const;
const hold = (positions: Position[], turns = 1): VictoryCondition => ({ type: 'hold', positions, turns, requireOwnership: true, groundOnly: true });

export function dailyD2Scenario({ date, size, seed, template }: DailyD2Options): GameResult<ScenarioDefinition> {
  const spec = DAILY_D2_TEMPLATES[template],
    width = size,
    height = generatedHeight(size);
  const random = naturalRandom('placement:' + seed),
    int = (n: number) => Math.floor(random() * n);
  const flipX = random() < 0.5,
    flipY = random() < 0.5;
  const transform = ({ x, y }: Position): Position => ({ x: flipX ? width - 1 - x : x, y: flipY ? height - 1 - y : y });
  const terrain = naturalTerrain(width, height, 'daily-d2:' + seed, spec.form);
  const coastal = spec.form !== 'ridge' && spec.form !== 'river';
  const red = { x: coastal ? 4 : 2 + int(2), y: 4 + int(Math.max(1, Math.floor(height / 4) - 1)) };
  const blue = { x: width - (coastal ? 5 : 3 + int(2)), y: height - 5 - int(Math.max(1, Math.floor(height / 4) - 1)) };
  const center = { x: Math.floor(width / 2) + 2, y: Math.floor(height / 2) };
  const approach = int(3);
  const deadline = Math.max(20, Math.ceil(width * 0.95)) + (spec.role === 'defend' ? 0 : 3);
  const property = new Map<string, [number, number, TerrainKind, PlayerId?]>();
  const install = ({ x, y }: Position, kind: TerrainKind, owner?: PlayerId) => {
    terrain[y]![x] = 'plain';
    property.set(`${x},${y}`, owner ? [x, y, kind, owner] : [x, y, kind]);
  };
  const owned = (home: Position, owner: PlayerId, facing: number) => {
    install(home, 'capital', owner);
    install({ x: home.x - facing, y: home.y }, 'factory', owner);
    install({ x: home.x, y: home.y + (owner === 'red' ? 1 : -1) }, 'city', owner);
    install({ x: home.x - facing, y: home.y + (int(2) ? 1 : -1) }, int(3) === 0 ? 'factory' : 'city', owner);
  };
  owned(red, 'red', 1);
  owned(blue, 'blue', -1);
  install({ x: Math.floor(width / 3), y: height - 4 }, 'factory');
  install({ x: center.x, y: height - 4 }, 'city');
  if (template === 'river-defense' && approach !== 0) {
    install({ x: blue.x - 3, y: blue.y - 2 }, 'factory', 'blue');
    install({ x: blue.x - 2, y: blue.y - 3 }, 'city', 'blue');
  }
  if (template === 'ridge-pass' && approach !== 0) install({ x: red.x + 3, y: red.y + 1 }, 'factory', 'red');
  const redPort = { x: red.x, y: 3 },
    bluePort = { x: blue.x, y: 3 };
  const portAdvance = template === 'coastal-landing' ? 2 + approach : template === 'port-seizure' ? approach : 0;
  const neutralPort = { x: width - 6 - portAdvance, y: 3 };
  const protectedWater: Position[] = [];
  if (coastal) {
    install(redPort, 'port', 'red');
    install(bluePort, 'port', 'blue');
    const contestedPort = template === 'port-seizure' || template === 'coastal-landing';
    if (contestedPort) install(neutralPort, 'port');
    for (const p of contestedPort ? [redPort, bluePort, neutralPort] : [redPort, bluePort])
      for (let y = 0; y < p.y; y++) {
        terrain[y]![p.x] = 'sea';
        protectedWater.push({ x: p.x, y });
      }
  }
  const units: InitialUnit[] = [];
  const vessel = (owner: PlayerId, kind: UnitKind, x: number, y: number) => {
    terrain[y]![x] = 'sea';
    protectedWater.push({ x, y });
    units.push({ owner, kind, x, y });
  };
  if (template === 'convoy') {
    vessel('red', 'landingShip', 2, 1);
    vessel('red', 'landingShip', 3, 1);
    vessel('red', 'destroyer', 2, 0);
    vessel('blue', 'destroyer', width - 7, 1);
  }
  if (template === 'coastal-landing') {
    vessel('red', 'landingShip', redPort.x, redPort.y - 1);
    vessel('red', 'landingShip', redPort.x + 1, 1);
    vessel('red', 'destroyer', redPort.x + 1, 0);
    vessel('blue', 'destroyer', bluePort.x, bluePort.y - 1);
  }
  const ground = (roster: readonly UnitKind[], home: Position, owner: PlayerId, facing: number) => {
    const offsets = [
      [1, 0],
      [1, 1],
      [2, 0],
      [2, 1],
      [0, 2],
      [-1, 2],
      [1, 2],
    ] as const;
    roster.forEach((kind, i) => {
      const [dx, dy] = offsets[i]!;
      let x = home.x + dx * facing,
        y = home.y + dy;
      if (owner === 'red' && template === 'breakout' && i < 3) {
        x = center.x - 4 + i;
        y = height - 3;
      }
      if (owner === 'red' && i === 0 && (template === 'crossroads-hold' || template === 'supply-cut' || template === 'high-ground')) {
        x = center.x - (template === 'high-ground' && approach !== 0 ? 1 : 3);
        y = center.y + 1;
      }
      if (owner === 'red' && template === 'coastal-landing' && i === 0) {
        x = red.x + 2;
        y = red.y - 1;
      }
      if (owner === 'blue' && template === 'river-defense' && i === 3 && approach !== 0) {
        x = center.x - 2;
        y = blue.y - 1;
      }
      terrain[y]![x] = 'plain';
      units.push({ owner, kind, x, y });
    });
  };
  ground(spec.red, red, 'red', 1);
  ground(spec.blue, blue, 'blue', -1);
  let victory: readonly VictoryCondition[] = standard;
  let defeat: readonly VictoryCondition[] = standard;
  let briefing = '敵の司令部を占領するか、敵軍を全滅させる。';
  if (template === 'river-defense') {
    const bridgehead = { x: center.x - 3, y: center.y + 1 };
    install(bridgehead, 'city', 'red');
    victory = [{ type: 'survive', untilTurn: deadline + 1 }];
    defeat = [...standard, hold([transform(bridgehead)], 4)];
    briefing = '渡河点を守って期限まで持ちこたえる。青が橋頭堡を4手番保持した場合は敗北。';
  } else if (template === 'breakout') {
    const exits = [
      { x: center.x + approach + 1, y: height - 2 },
      { x: center.x + approach + 2, y: height - 2 },
    ];
    for (const p of exits) terrain[p.y]![p.x] = 'road';
    victory = [{ type: 'withdraw', unitIds: ['r1', 'r2', 'r3'], positions: exits.map(transform), required: 2 }];
    briefing = '先発の歩兵と輸送車のうち2部隊を脱出地点へ送る。';
  } else if (template === 'convoy') {
    const exits = [
      { x: width - 3, y: 0 },
      { x: width - 4, y: 0 },
    ];
    victory = [{ type: 'escort', unitIds: ['r1', 'r2'], positions: exits.map(transform), required: 2 }];
    briefing = '輸送艦2隻を航路の終点まで護衛する。';
  } else if (template === 'supply-cut') {
    const depots = [
      { x: center.x - 2, y: center.y },
      { x: center.x - 1 + approach, y: center.y + 2 },
    ];
    for (const p of depots) install(p, 'supplyDepot');
    const control = { type: 'control', positions: depots.map(transform), target: depots.length } as const;
    victory = [control];
    defeat = [...standard, control];
    briefing = '両軍とも、幹線道路沿いの中立補給所を2か所確保すると勝利。';
  } else if (template === 'coastal-landing' || template === 'port-seizure') {
    victory = template === 'coastal-landing' ? [hold([transform(neutralPort)]), { type: 'captureCapital' }] : [hold([transform(neutralPort)])];
    briefing = template === 'coastal-landing' ? '輸送艦と歩兵で中立港を占領して保持するか、青の司令部を占領する。' : '中立港を占領し、地上部隊で確保する。';
  } else if (template === 'crossroads-hold' || template === 'peninsula-defense' || template === 'high-ground') {
    const objective = { x: center.x + (template === 'high-ground' ? 0 : -2), y: center.y };
    install(objective, 'city', spec.role === 'defend' ? 'red' : undefined);
    const rounds = template === 'high-ground' ? 2 : template === 'peninsula-defense' ? 8 : 5 + Number(approach !== 0);
    victory = [hold([transform(objective)], rounds)];
    briefing = template === 'high-ground' ? '高地の町を占領し、2手番続けて地上部隊で保持する。' : `指定の町を地上部隊で${rounds}手番続けて保持する。`;
  }
  const destinations = victory.flatMap((condition) => ('positions' in condition ? condition.positions.map(transform) : []));
  const roadSites = [...property.values()].map(([x, y]) => ({ x, y }));
  for (const u of units) if (terrain[u.y]![u.x] !== 'sea') roadSites.push(u);
  if (template !== 'convoy') roadSites.push(...destinations);
  connectNaturalSites(terrain, red, roadSites, protectedWater);
  const cells = terrain.flatMap((row, y) =>
    row.map((kind, x) => {
      const { x: tx, y: ty } = transform({ x, y });
      const fixed = property.get(`${x},${y}`);
      return fixed?.[3] ? ([tx, ty, fixed[2], fixed[3]] as const) : ([tx, ty, fixed?.[2] ?? kind] as const);
    }),
  );
  const source: ScenarioData = {
    id: `daily-d2-${date.replaceAll('-', '')}-${template}`,
    name: spec.title[0],
    briefing,
    board: { width, height, cells },
    initialUnits: units.map((unit) => ({ ...unit, ...transform(unit) })),
    startingGold: 5000,
    decisionRound: deadline + 1,
    ...(template === 'ridge-pass' ? { firstPlayerBonus: approach === 0 ? 2000 : 5000 } : {}),
    ...(template === 'river-defense' || template === 'meeting' ? {} : { turnLimit: deadline }),
    battleSeed: naturalSeed('daily-battle:' + seed),
    productionRules: 'facility-v2',
    theme: coastal ? 'coastal' : spec.form === 'ridge' ? 'desert' : 'temperate',
    victoryConditions: victory,
    defeatConditions: defeat,
  };
  const loaded = loadScenarioDefinitions([source]);
  if (!loaded.ok) return loaded;
  const scenario = loaded.value[0]!;
  const errors = inspectAsymmetricMap(scenario, {
    attacker: spec.role === 'defend' ? 'blue' : 'red',
    minimumForceRatio: spec.force[0],
    maximumForceRatio: spec.force[1],
    minimumApproaches: template === 'peninsula-defense' ? 1 : 2,
  });
  return errors.length ? { ok: false, error: errors.join(' ') } : { ok: true, value: scenario };
}
