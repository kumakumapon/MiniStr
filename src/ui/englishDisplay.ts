import { englishResources } from './english';

const japaneseCharacters = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const exactEnglish = new Map(englishResources.filter(([source]) => !/\{\d+\}/.test(source)));
const escapeExpression = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const englishFragments = new RegExp(
  [...exactEnglish.keys()]
    .filter((value) => value.length >= 8)
    .sort((a, b) => b.length - a.length)
    .map(escapeExpression)
    .join('|'),
  'gu',
);
const englishTemplates = englishResources
  .filter(([source]) => /\{\d+\}/.test(source))
  .map(([source, english]) => {
    const captures = new Map<string, number>();
    let groups = 0;
    let previousParameter = false;
    const expression = source
      .split(/(\{\d+\})/)
      .map((part, index, parts) => {
        if (/^\{\d+\}$/.test(part)) {
          // Adjacent fields have no observable boundary. Keep their combined text
          // in the first field instead of creating ambiguous backtracking groups.
          captures.set(part, previousParameter ? 0 : ++groups);
          const numeric = /^\s*(?:ターン|部隊|件|点|回|枠|G\b|HP\b)/.test(parts[index + 1] ?? '');
          const capture = previousParameter ? '' : numeric ? '(-?[0-9][0-9,.]*)' : '([\\s\\S]*?)';
          previousParameter = true;
          return capture;
        }
        if (part) previousParameter = false;
        return escapeExpression(part);
      })
      .join('');
    return { expression: new RegExp(`^${expression}$`, 'u'), english, captures, specificity: source.replace(/\{\d+\}/g, '').length };
  })
  .sort((left, right) => right.specificity - left.specificity);

function englishDisplayText(value: string, owned: boolean, depth = 0): string {
  if (!japaneseCharacters.test(value) || value.length > 8192) return value;
  const text = value.trim();
  const exact = exactEnglish.get(text);
  if (exact !== undefined) return value.replace(text, () => exact);
  for (const template of englishTemplates) {
    if (template.specificity < 2) continue;
    const match = template.expression.exec(text);
    if (!match) continue;
    const translated = template.english.replace(/\{\d+\}/g, (parameter) => {
      const index = template.captures.get(parameter);
      const captured = index ? (match[index] ?? '') : '';
      return owned && depth < 6 ? englishDisplayText(captured, true, depth + 1) : captured;
    });
    return value.replace(text, () => translated);
  }
  if (owned && depth < 6) {
    const composed = text.replace(englishFragments, (fragment) => `${exactEnglish.get(fragment)!}${fragment.endsWith('。') ? ' ' : ''}`);
    if (composed !== text) return value.replace(text, () => englishDisplayText(composed, true, depth + 1));
    const bracketed = text.replace(/（([^（）]*)）/g, (_, inside: string) => ` (${englishDisplayText(inside, true, depth + 1)})`);
    if (bracketed !== text) return value.replace(text, () => englishDisplayText(bracketed, true, depth + 1));
    const parts = text.split(/(?=[、・／：\n])|(?= — )/u);
    if (parts.length > 1)
      return value.replace(text, () =>
        parts
          .map((part) => {
            const translated = englishDisplayText(part, true, depth + 1);
            if (translated !== part) return translated;
            const separated = /^([、・／：\n]+| — )([\s\S]+)$/.exec(part);
            return separated
              ? `${separated[1] === '\n' ? '\n' : separated[1] === '：' ? ': ' : separated[1] === ' — ' ? ' — ' : '; '}${englishDisplayText(separated[2]!, true, depth + 1)}`
              : part;
          })
          .join(''),
      );
    const relation = /^(.*?)の(.*?)$/.exec(text);
    if (relation) return value.replace(text, () => `${englishDisplayText(relation[1]!, true, depth + 1)} ${englishDisplayText(relation[2]!, true, depth + 1)}`);
  }
  return value;
}

// Keep one bounded working set, never an unbounded history of match messages or
// imported prose. Ownership is part of the key: authored names stay verbatim.
const displayCache = new Map<string, string>();
export function englishDisplay(value: string, owned: boolean): string {
  if (!japaneseCharacters.test(value) || value.length > 8192) return value;
  const key = `${Number(owned)}:${value}`;
  const previous = displayCache.get(key);
  if (previous !== undefined) return previous;
  const result = englishDisplayText(value, owned);
  if (displayCache.size >= 512) displayCache.delete(displayCache.keys().next().value!);
  displayCache.set(key, result);
  return result;
}
