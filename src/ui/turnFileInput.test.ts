import { afterEach, expect, it, vi } from 'vitest';
import { copyTurn, slotBackup, turnFileInput } from './turnFileInput';
import { downloadJson } from './download';

vi.mock('./download', () => ({ downloadJson: vi.fn() }));
const en = (_: string, english: string) => english;
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('routes pasted orders through the file validator and clears the text', () => {
  const input = document.createElement('input');
  document.body.append(input);
  const read = vi.fn<(file?: File) => Promise<void>>().mockResolvedValue(undefined);
  turnFileInput(input, en, read);
  document.querySelector('button')!.click();
  const box = document.querySelector('textarea')!;
  box.value = '{"turn":42}';
  document.querySelector('button')!.click();
  expect(read).toHaveBeenCalledOnce();
  expect(read.mock.calls[0]![0]?.size).toBe(11);
  expect(box.value).toBe('');
});

it('does not mark a copied turn sent on failure or after its slot changes', async () => {
  const writeText = vi.fn().mockRejectedValueOnce(Error()).mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const exportButton = document.createElement('button');
  document.body.append(exportButton);
  const sent = vi.fn();
  copyTurn(exportButton, en, 'public', sent);
  const copy = exportButton.nextElementSibling as HTMLButtonElement;
  await copy.onclick!(new MouseEvent('click') as PointerEvent);
  expect(copy.textContent).toContain('unavailable');
  copy.click();
  copy.remove();
  await Promise.resolve();
  expect(sent).not.toHaveBeenCalled();
  expect(writeText).toHaveBeenCalledWith('public');
});

it('exports the latest private snapshot and offers no overwrite control', () => {
  let raw = 'previous';
  slotBackup(document.body, en, () => raw);
  raw = 'current';
  document.querySelector('button')!.click();
  expect(downloadJson).toHaveBeenCalledWith('MiniStr-private-slot.json', 'current');
  expect(document.querySelector('input')).toBeNull();
});

it('ignores a late backup after a different file was chosen and rejects oversized files before reading', async () => {
  const restore = vi.fn(),
    invalid = vi.fn();
  slotBackup(document.body, en, { max: 10, restore, invalid });
  const details = document.querySelector('details')!;
  details.open = true;
  details.dispatchEvent(new Event('toggle'));
  const input = details.querySelector('input')!;
  const text = vi.fn().mockResolvedValue('original');
  for (const size of [5, 11]) {
    Object.defineProperty(input, 'files', { value: [{ size, text }], configurable: true });
    input.dispatchEvent(new Event('change'));
  }
  await Promise.resolve();
  expect(invalid).toHaveBeenCalledOnce();
  expect(text).toHaveBeenCalledOnce();
  expect(restore).not.toHaveBeenCalled();
});
