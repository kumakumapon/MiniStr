import type { Position, UnitKind } from './types';
import { unitKindSet } from './units';

// The validated order log records capture attempts, not outcomes. Keep only
// completion and merge data by 1-based order number, never a copy of the board.
export type OrderEffects = Map<number, boolean | UnitKind>;
interface Board {
  units: readonly { id: string; owner: string; kind: UnitKind; position?: Position }[];
  board: { terrain: readonly (readonly { owner?: string }[])[] };
}

export function noteOrder(effects: OrderEffects, index: number, before: Board, order: { type: string; unitId?: string }, after: Board) {
  if (order.type !== 'merge' && order.type !== 'capture') return;
  const u = before.units.find((v) => v.id === order.unitId);
  if (!u?.position) return;
  const { x, y } = u.position;
  effects.set(index, order.type === 'merge' ? u.kind : before.board.terrain[y]![x]!.owner !== u.owner && after.board.terrain[y]![x]!.owner === u.owner);
}

export function validOrderEffects(effects: unknown, orders: readonly { type: string }[]): effects is OrderEffects {
  if (!(effects instanceof Map) || effects.size > orders.length) return false;
  for (const [index, value] of effects) {
    if (!Number.isSafeInteger(index)) return false;
    const order = orders[index - 1];
    if (!order || (order.type === 'capture' ? typeof value !== 'boolean' : order.type !== 'merge' || !unitKindSet.has(value))) return false;
  }
  return true;
}
