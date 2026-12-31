// Both input paths use the same size, stale-request and replay checks.
export function turnFileInput(input: HTMLInputElement, t: (ja: string, en: string) => string, read: (file?: File) => Promise<void>) {
  const target = document.createElement('div');
  target.textContent = t('ここに手番ファイルを1件ドロップ、または下から選択', 'Drop one turn file here or choose below');
  target.style.cssText = 'padding:0.75rem;border:1px dashed currentColor;border-radius:6px';
  input.before(target);
  target.ondragover = (e) => e.preventDefault();
  target.ondrop = (e) => {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (files?.length === 1) {
      void read(files[0]);
      return;
    }
    target.textContent = t('手番ファイルを1件だけドロップしてください。', 'Drop exactly one turn file.');
  };
  input.onchange = () => void read(input.files?.[0]);
}
