export const FOUR_ARMY_CPU_VERSION = 'four-army-cpu-v4' as const;
/** Explicit for new games and user-requested upgrades; legacy API defaults stay pinned. */
export const FOUR_ARMY_LATEST_CPU_VERSION = 'four-army-cpu-v30' as const;
const versions = [
  'four-army-cpu-v1',
  'four-army-cpu-v2',
  'four-army-cpu-v3',
  FOUR_ARMY_CPU_VERSION,
  'four-army-cpu-v5',
  'four-army-cpu-v6',
  'four-army-cpu-v7',
  'four-army-cpu-v8',
  'four-army-cpu-v9',
  'four-army-cpu-v10',
  'four-army-cpu-v11',
  'four-army-cpu-v12',
  'four-army-cpu-v13',
  'four-army-cpu-v14',
  'four-army-cpu-v15',
  'four-army-cpu-v16',
  'four-army-cpu-v17',
  'four-army-cpu-v18',
  'four-army-cpu-v19',
  'four-army-cpu-v20',
  'four-army-cpu-v21',
  'four-army-cpu-v22',
  'four-army-cpu-v23',
  'four-army-cpu-v24',
  'four-army-cpu-v25',
  'four-army-cpu-v26',
  'four-army-cpu-v27',
  'four-army-cpu-v28',
  'four-army-cpu-v29',
  FOUR_ARMY_LATEST_CPU_VERSION,
] as const;
export type FourArmyCpuVersion = (typeof versions)[number];
export const isFourArmyCpuVersion = (v: unknown): v is FourArmyCpuVersion => versions.some((version) => version === v);

const firstCompatibleCpu = { 1: 'four-army-cpu-v5', 2: 'four-army-cpu-v6', 3: 'four-army-cpu-v7', 4: 'four-army-cpu-v9' } as const;
export const isFourArmyCpuCompatible = (version: FourArmyCpuVersion, matchVersion?: 1 | 2 | 3 | 4): boolean =>
  matchVersion === undefined || versions.indexOf(version) >= versions.indexOf(firstCompatibleCpu[matchVersion]);
