import { parseBoundedJson } from './jsonBoundary';
import { isCampaignAttemptId, type StorageLike } from './session';

export const RECEIPTS = 'ministr.turnReceipts';
interface Receipt {
  slot: string;
  id: string;
  seq: number;
  to: string;
  status: 'sent' | 'confirmed' | 'received';
  time: number;
}
export function receipts(raw: string | null): Receipt[] | undefined {
  if (raw === null) return [];
  const data = parseBoundedJson(raw, 4096);
  if (!data.ok || !Array.isArray(data.value) || data.value.length > 6) return;
  const rows = data.value;
  if (
    rows.every(
      (r) =>
        r &&
        Object.keys(r).length === 6 &&
        typeof r.slot === 'string' &&
        /^ministr\.(async|relay)\.v1(\.[23])?$/.test(r.slot) &&
        isCampaignAttemptId(r.id) &&
        Number.isSafeInteger(r.seq) &&
        r.seq > 0 &&
        typeof r.to === 'string' &&
        /^(red|blue|army[1-4])$/.test(r.to) &&
        ['sent', 'received', 'confirmed'].includes(r.status) &&
        Number.isSafeInteger(r.time) &&
        r.time > 0 &&
        r.time <= 8640000000000000,
    ) &&
    new Set(rows.map((r) => r.slot)).size === rows.length
  )
    return rows;
}
export function receipt(store: StorageLike, slot: string, id: string) {
  return receipts(store.getItem(RECEIPTS))?.find((r) => r.slot === slot && r.id === id);
}
export const turnCode = (r: Receipt) => ['MiniStr/TURN', r.id, r.seq, r.to].join(' ');
export function trackTurn(store: StorageLike, slot: string, entry?: Omit<Receipt, 'slot' | 'time' | 'status'> & { status: 'sent' | 'received' }, confirmation?: string) {
  const rows = receipts(store.getItem(RECEIPTS));
  if (!rows) return false;
  const old = rows.find((r) => r.slot === slot);
  const next = rows.filter((r) => r.slot !== slot);
  if (confirmation !== undefined) {
    if (!old || old.status !== 'sent' || confirmation.trim() !== turnCode(old)) return false;
    next.push({ ...old, status: 'confirmed' });
  } else if (entry) {
    if (old && old.id === entry.id && old.seq === entry.seq && old.to === entry.to && (old.status === entry.status || (old.status === 'confirmed' && entry.status === 'sent')))
      return true;
    next.push({ ...entry, slot, time: Date.now() });
  } else if (!old) return true;
  try {
    if (next.length) store.setItem(RECEIPTS, JSON.stringify(next));
    else store.removeItem(RECEIPTS);
    return true;
  } catch {
    return false;
  }
}
