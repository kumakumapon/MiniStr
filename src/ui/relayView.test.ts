import { it, expect, vi, afterEach } from 'vitest';
import { openRelay } from './relayView';
import { createBrowserStorage } from './storage';
import { createRelay, playRelay, relayFile, relayKey, readRelay } from '../game/asyncMulti';
import { downloadJson } from './download';
vi.mock('./download', () => ({ downloadJson: vi.fn() }));
const show = HTMLDialogElement.prototype.showModal;
afterEach(() => {
  vi.restoreAllMocks();
  HTMLDialogElement.prototype.showModal = show;
  document.body.replaceChildren();
  localStorage.clear();
});
it('plays, stores and exchanges an all-human turn while protecting a waiting army', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  let writable = true;
  const storage = createBrowserStorage(
    () => localStorage,
    () => writable,
  );
  const get = (s: string) => document.querySelector<HTMLElement>('#relay ' + s)!;
  const click = (s: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('#relay button'))
      .find((b) => b.textContent === s)!
      .click();
  const id = 'b862427e-92cb-4ee7-891d-2e57bd800c2e';
  openRelay(storage, () => writable, true);
  const [size, , , , , seat] = document.querySelectorAll<HTMLSelectElement>('#relay select');
  size!.dispatchEvent(new Event('change'));
  seat!.selectedIndex = 1;
  (get('input') as HTMLInputElement).value = id;
  click('Create / Join');
  const file = relayFile(playRelay(createRelay(id, 3, false, 'army1')!, { actor: 'army1', type: 'endTurn' })!)!;
  const input = get('input[type=file]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [{ size: file.length, text: async () => file }] });
  await input.onchange!.call(input, new Event('change'));
  expect(get('strong').textContent).toContain('Your turn');
  get('.relay-board button').click();
  expect(get('.chosen')).toBeTruthy();
  writable = false;
  click('End turn');
  expect(get('[role=status]').textContent).toContain('failed');
  writable = true;
  click('End turn');
  expect(readRelay(localStorage.getItem(relayKey)!)?.sealed).toBe(2);
  click('Export for next army');
  expect(downloadJson).toHaveBeenCalled();
  click('Delete slot');
  expect(localStorage.getItem(relayKey)).toBeNull();
});
