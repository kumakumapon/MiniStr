export type Locale = 'ja' | 'en';
let locale: Locale = 'ja';
export const getLocale = (): Locale => locale;
export function setLocale(value: string | null): Locale {
  locale = value === 'en' ? 'en' : 'ja';
  return locale;
}
export const featureLoadError = (): string =>
  locale === 'en'
    ? 'Could not load this feature. Try again, or reload the page if the game was updated.'
    : '機能を読み込めませんでした。もう一度お試しください。更新直後はページを再読み込みしてください。';

type EnglishResources = typeof import('./englishDisplay');
export type Localized<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => string ? (...args: A) => string : string;
};
export function localized<T extends object>(ja: T, en: Localized<T> | ((resources: EnglishResources) => Localized<T>)): Localized<T> {
  return new Proxy(ja as unknown as Localized<T>, {
    get(target, key: string) {
      if (locale !== 'en') return target[key as keyof T];
      const translated = typeof en === 'function' ? (english ? en(english) : target) : en;
      return translated[key as keyof T];
    },
  });
}
const formatJapaneseNumber = new Intl.NumberFormat('ja').format;
export const formatNumber = (value: number): string => (locale === 'en' && english ? english.formatNumber(value) : formatJapaneseNumber(value));
export function formatDate(value: string): string {
  return Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value))
    : locale === 'ja'
      ? '日時不明'
      : 'Unknown date';
}

let english: EnglishResources | undefined;
let loadingEnglish: Promise<void> | undefined;

/** Load the dictionary before switching to English. Japanese startup stays synchronous. */
export function prepareLocale(value: string | null): Promise<void> {
  if (value !== 'en' || english) return Promise.resolve();
  return (loadingEnglish ??= import('./englishDisplay')
    .then((resources) => {
      english = resources;
    })
    .finally(() => {
      loadingEnglish = undefined;
    }));
}

function displayText(value: string, owned: boolean): string {
  return locale === 'en' && english ? english.englishDisplay(value, owned) : value;
}

/** Translate UI copy while leaving interpolated names and identifiers verbatim. */
export const translateText = (value: string): string => displayText(value, false);

/** Only for app-owned generated descriptions; never pass user-authored prose. */
export const translateGameText = (value: string): string => displayText(value, true);

/** Legacy control aliases; general UI resources also cover dynamic copy. */
const controls: Record<string, string> = {
  基本操作を練習: 'Practice the basics',
  診断情報を保存: 'Download diagnostics',
  戦域: 'Map',
  難易度: 'Difficulty',
  手動セーブ: 'Save game',
  対局セーブ削除: 'Delete match saves',
  '1手戻す': 'Undo',
  JSON取込: 'Import replay',
  ターン終了: 'End turn',
  占領: 'Capture',
  行動終了: 'Wait',
  再開: 'Resume',
  削除: 'Delete',
  全データをバックアップ: 'Back up all data',
  バックアップを復元: 'Restore backup',
  閉じる: 'Close',
  元に戻す: 'Undo',
  やり直す: 'Redo',
  編集: 'Edit',
  複製: 'Duplicate',
  下書きを保存: 'Save draft',
  シナリオを検証: 'Validate scenario',
  保存してこのシナリオで開始: 'Save and start scenario',
  JSONを書き出す: 'Export JSON',
  JSONを反映: 'Import JSON',
  再生: 'Play',
  一時停止: 'Pause',
  '1手送り': 'Step forward',
  '1手戻る': 'Step back',
  リプレイを終了: 'Exit replay',
  リプレイ位置: 'Replay position',
  視点: 'Viewpoint',
  赤軍: 'Red',
  青軍: 'Blue',
  '全体（対局終了後）': 'All (completed match)',
  作戦情報: 'Command panel',
  戦域マップを選択: 'Choose a map',
  CPUの難易度を選択: 'Choose CPU difficulty',
  CPUの行動速度を選択: 'Choose CPU speed',
  ターンを終了する: 'End the current turn',
  現在のターンを終了: 'End the current turn',
  JSONリプレイファイルを選択: 'Choose a JSON replay file',
  盤面の拡大率: 'Board zoom',
  盤面を縮小: 'Zoom out',
  盤面を拡大: 'Zoom in',
  クイック操作: 'Quick actions',
  リプレイ再生コントロール: 'Replay controls',
  リプレイ再生速度: 'Replay speed',
};
export function localizeControls(root: HTMLElement, stableRoot?: HTMLElement | null): void {
  if (locale !== 'en') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => (node === stableRoot ? NodeFilter.FILTER_REJECT : node.nodeType === Node.TEXT_NODE ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
  });
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement?.closest('textarea, script, style, [data-user-content], .title-map-name, .briefing-copy, .save-slot-manager strong')) continue;
    const text = node.textContent?.trim() ?? '';
    const owned = node.parentElement?.closest('[data-ui-copy]') && !node.parentElement.closest('[data-user-copy]');
    const translated = controls[text] ?? (owned ? translateGameText(text) : translateText(text));
    if (translated !== text) node.textContent = node.textContent!.replace(text, () => translated);
  }
  const localizeAttributes = (element: HTMLElement) => {
    if (element.closest('[data-user-content]')) return;
    for (const attribute of ['aria-label', 'title', 'placeholder', 'alt', 'label']) {
      if (element.dataset.userAttributes?.split(' ').includes(attribute)) continue;
      const text = element.getAttribute(attribute);
      const owned = element.closest('[data-ui-copy]') && !element.closest('[data-user-copy]');
      if (text) {
        const translated = controls[text] ?? (owned ? translateGameText(text) : translateText(text));
        if (translated !== text) element.setAttribute(attribute, translated);
      }
    }
  };
  const attributeTree = (element: HTMLElement) => {
    localizeAttributes(element);
    element.querySelectorAll<HTMLElement>('[aria-label], [title], [placeholder], [alt], [label]').forEach(localizeAttributes);
  };
  if (!stableRoot || !root.contains(stableRoot)) attributeTree(root);
  else {
    // Query the sibling subtrees, never all 1,024 tile attributes just to discard
    // them afterwards. Native queries still handle SVG previews and other copy.
    const path = new Set<HTMLElement>();
    for (let node: HTMLElement | null = stableRoot; node && node !== root; node = node.parentElement) path.add(node);
    const outsideBoard = (element: HTMLElement) => {
      localizeAttributes(element);
      if (element === stableRoot) return;
      for (const child of element.children) {
        if (path.has(child as HTMLElement)) outsideBoard(child as HTMLElement);
        else attributeTree(child as HTMLElement);
      }
    };
    outsideBoard(root);
  }
}
export function renderLocalePicker(): string {
  const label = locale === 'en' ? 'Language' : '言語 / Language';
  return `<label>${label}<select data-locale aria-label="${label}"><option value="ja" ${locale === 'ja' ? 'selected' : ''}>${locale === 'en' ? 'Japanese' : '日本語'}</option><option value="en" ${locale === 'en' ? 'selected' : ''}>English</option></select></label>`;
}
