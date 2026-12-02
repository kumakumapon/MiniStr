import { FOUR_ARMY_IDS } from './fourArmyFoundation';
import { isFourArmyCommand, type FourArmyCommand } from './fourArmyEngine';
import type { GameResult } from './types';

export const FOUR_ARMY_LONG_COMMANDS = 65536;
export interface FourArmyCommandLog {
  encoding: 'four-army-log-v1' | 'four-army-log-v2' | 'four-army-log-v3' | 'four-army-log-v4' | 'four-army-log-v5';
  ids: string[];
  rows: (string | number)[][];
}
/** A lossless dictionary/tuple encoding. Combat randomness remains in the verified initial state. */
export function packFourArmyCommands(commands: readonly FourArmyCommand[]): FourArmyCommandLog {
  const ids: string[] = [],
    dictionary = new Map<string, number>();
  const id = (v: string) => {
    let n = dictionary.get(v);
    if (n === undefined) {
      n = ids.length;
      ids.push(v);
      dictionary.set(v, n);
    }
    return n;
  };
  const rows = commands.map((c) => {
    const a = FOUR_ARMY_IDS.indexOf(c.actor);
    switch (c.type) {
      case 'endTurn':
        return [0, a];
      case 'resume':
        return [1, a];
      case 'wait':
        return [2, a, id(c.unitId)];
      case 'move':
        return [3, a, id(c.unitId), c.destination.x, c.destination.y];
      case 'attack':
        return [4, a, id(c.unitId), id(c.targetId), ...(c.weaponSlot === undefined ? [] : [c.weaponSlot])];
      case 'capture':
        return [5, a, id(c.unitId)];
      case 'produce':
        return [6, a, c.factory.x, c.factory.y, c.kind];
      case 'merge':
        return [7, a, id(c.unitId), id(c.targetId)];
      case 'embark':
        return [8, a, id(c.unitId), id(c.transportId)];
      case 'disembark':
        return [9, a, id(c.transportId), c.destination.x, c.destination.y];
      case 'fortify':
        return [10, a, id(c.unitId)];
      case 'recon':
        return [11, a, c.center.x, c.center.y];
      case 'ambush':
        return [12, a, id(c.unitId), ...(c.weaponSlot === undefined ? [] : [c.weaponSlot])];
      case 'logistics':
        return [13, a, id(c.unitId), Number(c.order.priority), c.order.resource === 'ammo' ? 0 : 1, Number(c.order.repair)];
      case 'repairReserve':
        return [14, a, c.amount];
      case 'bridge':
      case 'destroyBridge':
        return [c.type === 'bridge' ? 15 : 16, a, id(c.unitId), c.destination.x, c.destination.y];
      case 'cancelReservation':
        return [17, a];
      case 'surrender':
        return [18, a];
      case 'dive':
        return [19, a, id(c.unitId)];
      case 'embarkCargo':
        return [20, a, id(c.transportId), ...c.unitIds.map(id)];
      case 'deployCargo':
        return [21, a, id(c.transportId), ...c.deployments.flatMap(({ unitId, destination }) => [id(unitId), destination.x, destination.y])];
    }
  });
  return {
    encoding: rows.some((r) => Number(r[0]) >= 19)
      ? 'four-army-log-v5'
      : rows.some((r) => Number(r[0]) >= 17)
        ? 'four-army-log-v4'
        : rows.some((r) => Number(r[0]) >= 15)
          ? 'four-army-log-v3'
          : rows.some((r) => Number(r[0]) >= 10)
            ? 'four-army-log-v2'
            : 'four-army-log-v1',
    ids,
    rows,
  };
}
export function unpackFourArmyCommands(input: unknown): GameResult<FourArmyCommand[]> {
  const fail = (): GameResult<never> => ({ ok: false, error: '4軍の圧縮命令列が不正です。' });
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).sort().join() !== 'encoding,ids,rows') return fail();
  const v = input as Record<string, unknown>;
  if (
    (v.encoding !== 'four-army-log-v1' &&
      v.encoding !== 'four-army-log-v2' &&
      v.encoding !== 'four-army-log-v3' &&
      v.encoding !== 'four-army-log-v4' &&
      v.encoding !== 'four-army-log-v5') ||
    !Array.isArray(v.ids) ||
    v.ids.length > FOUR_ARMY_LONG_COMMANDS * 2 ||
    !v.ids.every((s) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(s)) ||
    new Set(v.ids).size !== v.ids.length ||
    !Array.isArray(v.rows) ||
    v.rows.length > FOUR_ARMY_LONG_COMMANDS
  )
    return fail();
  const ids = v.ids as string[],
    used = new Set<number>();
  const id = (n: unknown) => {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n >= ids.length) return undefined;
    used.add(n);
    return ids[n];
  };
  const commands: FourArmyCommand[] = [];
  for (const row of v.rows) {
    if (!Array.isArray(row) || !Number.isInteger(row[1]) || row[1] < 0 || row[1] > 3) return fail();
    const requiredVersion = Number(row[0]) >= 19 ? 5 : Number(row[0]) >= 17 ? 4 : Number(row[0]) >= 15 ? 3 : Number(row[0]) >= 10 ? 2 : 1;
    if (requiredVersion > Number(v.encoding.at(-1))) return fail();
    const actor = FOUR_ARMY_IDS[row[1]];
    let command: unknown;
    switch (row[0]) {
      case 19:
        if (row.length !== 3) return fail();
        command = { type: 'dive', actor, unitId: id(row[2]) };
        break;
      case 20:
        if (row.length !== 4 && row.length !== 5) return fail();
        command = { type: 'embarkCargo', actor, transportId: id(row[2]), unitIds: row.slice(3).map(id) };
        break;
      case 21:
        if (row.length !== 6 && row.length !== 9) return fail();
        command = {
          type: 'deployCargo',
          actor,
          transportId: id(row[2]),
          deployments: (row.length === 6 ? [3] : [3, 6]).map((i) => ({ unitId: id(row[i]), destination: { x: row[i + 1], y: row[i + 2] } })),
        };
        break;
      case 17:
      case 18:
        if (row.length !== 2) return fail();
        command = { type: row[0] === 17 ? 'cancelReservation' : 'surrender', actor };
        break;
      case 0:
        if (row.length !== 2) return fail();
        command = { type: 'endTurn', actor };
        break;
      case 1:
        if (row.length !== 2) return fail();
        command = { type: 'resume', actor };
        break;
      case 2:
        if (row.length !== 3) return fail();
        command = { type: 'wait', actor, unitId: id(row[2]) };
        break;
      case 3:
        if (row.length !== 5) return fail();
        command = { type: 'move', actor, unitId: id(row[2]), destination: { x: row[3], y: row[4] } };
        break;
      case 4:
        if (row.length !== 4 && row.length !== 5) return fail();
        command = { type: 'attack', actor, unitId: id(row[2]), targetId: id(row[3]), ...(row.length === 5 ? { weaponSlot: row[4] } : {}) };
        break;
      case 5:
        if (row.length !== 3) return fail();
        command = { type: 'capture', actor, unitId: id(row[2]) };
        break;
      case 6:
        if (row.length !== 5) return fail();
        command = { type: 'produce', actor, factory: { x: row[2], y: row[3] }, kind: row[4] };
        break;
      case 7:
        if (row.length !== 4) return fail();
        command = { type: 'merge', actor, unitId: id(row[2]), targetId: id(row[3]) };
        break;
      case 8:
        if (row.length !== 4) return fail();
        command = { type: 'embark', actor, unitId: id(row[2]), transportId: id(row[3]) };
        break;
      case 9:
        if (row.length !== 5) return fail();
        command = { type: 'disembark', actor, transportId: id(row[2]), destination: { x: row[3], y: row[4] } };
        break;
      case 10:
        if (row.length !== 3) return fail();
        command = { type: 'fortify', actor, unitId: id(row[2]) };
        break;
      case 11:
        if (row.length !== 4) return fail();
        command = { type: 'recon', actor, center: { x: row[2], y: row[3] } };
        break;
      case 12:
        if (row.length !== 3 && row.length !== 4) return fail();
        command = { type: 'ambush', actor, unitId: id(row[2]), ...(row.length === 4 ? { weaponSlot: row[3] } : {}) };
        break;
      case 13:
        if (row.length !== 6 || ![0, 1].includes(row[3]) || ![0, 1].includes(row[4]) || ![0, 1].includes(row[5])) return fail();
        command = { type: 'logistics', actor, unitId: id(row[2]), order: { priority: row[3] === 1, resource: row[4] === 0 ? 'ammo' : 'fuel', repair: row[5] === 1 } };
        break;
      case 14:
        if (row.length !== 3) return fail();
        command = { type: 'repairReserve', actor, amount: row[2] };
        break;
      case 15:
      case 16:
        if (row.length !== 5) return fail();
        command = { type: row[0] === 15 ? 'bridge' : 'destroyBridge', actor, unitId: id(row[2]), destination: { x: row[3], y: row[4] } };
        break;
      default:
        return fail();
    }
    if (!isFourArmyCommand(command)) return fail();
    commands.push(command);
  }
  return used.size === ids.length ? { ok: true, value: commands } : fail();
}
