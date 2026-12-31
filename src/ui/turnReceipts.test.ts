import { expect, it, vi } from 'vitest';
import { showInbox, showReceipt, turnLabel, trackTurn } from './turnReceipts';
it('keeps the handoff pending on invalid input and confirms the matching code', () => {
  const id = '01234567-0123-4123-8123-012345678901';
  const slot = 'ministr.relay.v1';
  const row = { id, to: 'army2', seq: 5 };
  const panel = document.createElement('div');
  const refresh = vi.fn();
  const show = () => {
    panel.replaceChildren();
    showReceipt(panel, sessionStorage, slot, id, true, refresh);
  };
  try {
    show();
    expect(panel.childElementCount).toBe(0);
    trackTurn(sessionStorage, slot, { ...row, status: 'received' });
    show();
    const code = panel.querySelector('input')!.value;
    trackTurn(sessionStorage, slot);
    trackTurn(sessionStorage, slot, { ...row, status: 'sent' });
    show();
    panel.querySelector('button')!.click();
    expect(refresh).not.toHaveBeenCalled();
    panel.querySelector('input')!.value = code;
    panel.querySelector('button')!.click();
    expect(refresh).toHaveBeenCalledOnce();
    expect(turnLabel(sessionStorage, slot, id, false)).toContain('返信待ち');
    show();
    expect(panel.querySelector('input')).toBeNull();
  } finally {
    trackTurn(sessionStorage, slot);
  }
});

it('resolves receipt metadata only on opening and skips stale slots', () => {
  const box = document.createElement('details');
  const describe = vi.fn((slot: string) => (slot.endsWith('.2') ? undefined : 'Match'));
  const open = vi.fn();
  const id = '01234567-0123-4123-8123-012345678901';
  const key = 'ministr.async.v1';
  try {
    for (const slot of [key, key + '.2']) trackTurn(sessionStorage, slot, { id, to: 'blue', seq: 1, status: 'sent' });
    showInbox(box, sessionStorage, true, describe, open);
    expect(describe).not.toHaveBeenCalled();
    box.open = true;
    box.dispatchEvent(new Event('toggle'));
    expect(box.querySelectorAll('[data-status]')).toHaveLength(1);
    box.querySelector<HTMLButtonElement>('[data-status]')!.click();
    expect(open).toHaveBeenCalledWith(key);
    box.querySelector<HTMLButtonElement>('[aria-pressed]')!.click();
    expect(box.textContent).toContain('No matching turns');
  } finally {
    trackTurn(sessionStorage, key);
    trackTurn(sessionStorage, key + '.2');
  }
});
