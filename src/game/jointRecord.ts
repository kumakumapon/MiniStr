import { requestKinds, type AllyRequest } from '../ai/allyRequest';
import type { FourArmyControllers } from './fourArmyControl';
import type { FourArmyState } from './fourArmyEngine';
import { FOUR_ARMY_IDS, type FourArmyId } from './fourArmyFoundation';
import { alliedArmies } from './smallBattle';
import type { Position } from './types';
export interface Signal {
  next?: Position;
  start: number;
  deadline: number;
  turns: number;
  to: FourArmyId;
  kind: AllyRequest['kind'];
  target: Position;
}

export interface History {
  round: number;
  to: FourArmyId;
  kind: Signal['kind'];
  target: Position;
  achieved: boolean;
  arrived: number;
  assigned: number;
}

export interface JointRecord {
  from: FourArmyId;
  pending: Signal[];
  history: History[];
}
export function validJointRecords(data: unknown, s: FourArmyState, c: FourArmyControllers): data is JointRecord[] {
  if (!Array.isArray(data) || data.length > 4) return false;
  const seen = new Set<FourArmyId>();
  const integer = (v: number, min: number, max: number) => Number.isSafeInteger(v) && v >= min && v <= max;
  const round = s.round.round;
  return (data as JointRecord[]).every((row) => {
    if (!row || Object.keys(row).length !== 3 || !FOUR_ARMY_IDS.includes(row.from) || seen.has(row.from) || c[row.from] !== 'human') return false;
    seen.add(row.from);
    const valid = (r: Signal | History) =>
      r &&
      FOUR_ARMY_IDS.includes(r.to) &&
      c[r.to] === 'cpu' &&
      alliedArmies(s.match, row.from, r.to) &&
      requestKinds.includes(r.kind) &&
      r.target &&
      Object.keys(r.target).length === 2 &&
      integer(r.target.x, 0, s.board.width - 1) &&
      integer(r.target.y, 0, s.board.height - 1);
    const recipients = new Set<FourArmyId>();
    return (
      Array.isArray(row.pending) &&
      row.pending.length <= 2 &&
      row.pending.every((r) => {
        if (
          r?.next !== undefined &&
          (!r.next ||
            Object.keys(r.next).length !== 2 ||
            !integer(r.next.x, 0, s.board.width - 1) ||
            !integer(r.next.y, 0, s.board.height - 1) ||
            !r.target ||
            (r.next.x === r.target.x && r.next.y === r.target.y))
        )
          return false;
        if (
          !valid(r) ||
          Object.keys(r).length !== 6 + Number(r.next !== undefined) ||
          recipients.has(r.to) ||
          !s.alive.includes(r.to) ||
          !s.alive.includes(row.from) ||
          s.outcome.type !== 'ongoing'
        )
          return false;
        recipients.add(r.to);
        return (
          integer(r.start, 1, round + 2) &&
          integer(r.deadline, Math.max(round, r.start), Math.min(r.start + 4, s.match?.roundLimit ?? Infinity)) &&
          integer(r.turns, 1, r.deadline - r.start + 1)
        );
      }) &&
      Array.isArray(row.history) &&
      row.history.length <= 12 &&
      row.history.every(
        (r) =>
          valid(r) &&
          Object.keys(r).length === 7 &&
          integer(r.round, 1, round) &&
          integer(r.assigned, 0, 2) &&
          integer(r.arrived, 0, r.assigned) &&
          typeof r.achieved === 'boolean',
      )
    );
  });
}
