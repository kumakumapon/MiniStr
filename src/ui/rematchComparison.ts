import { parseBoundedJson } from '../game/jsonBoundary';
import type { GameState, PlayerId } from '../game/types';
import { escapeHtml } from './escapeHtml';

interface Finish<A extends string> {
  round: number;
  commands: number;
  armies: { army: A; won: boolean; units: number; sites: number; hp: number }[];
}

/** Only totals from an already public final board. No replay, hidden movements or unit details. */
export function finish<A extends string>(
  state: { units: readonly { owner: A; hp: number }[]; board: { terrain: readonly (readonly { owner?: A }[])[] } },
  armies: readonly A[],
  winners: readonly A[],
  round: number,
  commands: number,
): Finish<A> {
  const sites = state.board.terrain.flat();
  return {
    round,
    commands,
    armies: armies.map((army) => {
      const units = state.units.filter((u) => u.owner === army);
      return {
        army,
        won: winners.includes(army),
        units: units.length,
        sites: sites.filter((p) => p.owner === army).length,
        hp: units.reduce((total, u) => total + u.hp, 0),
      };
    }),
  };
}

export function classicFinish(state: GameState, commands: number): Finish<PlayerId> | undefined {
  if (!state.winner && !state.draw) return;
  return finish(state, ['red', 'blue'], state.winner ? [state.winner] : [], state.turn, commands);
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
function valid<A extends string>(value: unknown, armies: readonly A[]): value is Finish<A> {
  return (
    record(value) &&
    count(value.round) &&
    value.round > 0 &&
    count(value.commands) &&
    Array.isArray(value.armies) &&
    value.armies.length === armies.length &&
    value.armies.every((row, i) => record(row) && row.army === armies[i] && typeof row.won === 'boolean' && count(row.units) && count(row.sites) && count(row.hp))
  );
}

// Save files can have a different object key order. Army, unit and turn order must still match exactly.
function conditions(opening: object): string {
  return JSON.stringify(opening, (_, value: unknown) =>
    record(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  );
}

/** Only an explicit rematch creates a comparison. Opening another match on the same map never opts in. */
export class RematchComparison<A extends string> {
  private previous?: { opening: string; result: Finish<A> };
  constructor(private family: 'classic' | 'multi') {}

  clear() {
    this.previous = undefined;
  }
  get active() {
    return !!this.previous;
  }
  begin(opening: object, result?: Finish<A>) {
    this.previous = result && { opening: conditions(opening), result };
  }
  matches(opening: object) {
    return !!this.previous && this.previous.opening === conditions(opening);
  }
  check(opening: object) {
    if (!this.matches(opening)) this.clear();
  }

  /** One latest manual and automatic link per family, confined to this tab. Save and backup formats stay unchanged. */
  private key(auto: boolean) {
    return 'ministr.rematch.v1.' + this.family + (auto ? '.auto' : '.manual');
  }
  link(savedAt: string, commands: number, auto: boolean) {
    if (!this.previous) return;
    try {
      sessionStorage.setItem(this.key(auto), JSON.stringify({ ...this.previous, savedAt, commands }));
    } catch {
      // A blocked or full tab store never blocks a real save or an in-memory comparison.
    }
  }
  restore(opening: object, armies: readonly A[], savedAt: string, commands: number) {
    this.clear();
    try {
      for (const auto of [false, true]) {
        const raw = sessionStorage.getItem(this.key(auto));
        if (!raw) continue;
        const parsed = parseBoundedJson(raw, 512000, 64);
        if (!parsed.ok || !record(parsed.value)) continue;
        const saved = parsed.value;
        if (saved.savedAt === savedAt && saved.commands === commands && valid(saved.result, armies) && saved.opening === conditions(opening)) {
          this.previous = { opening: saved.opening, result: saved.result };
          return;
        }
      }
    } catch {
      this.clear();
    }
  }

  render(current: Finish<A> | undefined, name: (army: A) => string, en: boolean) {
    const before = this.previous?.result;
    if (
      !before ||
      !current ||
      !valid(
        before,
        current.armies.map((a) => a.army),
      )
    )
      return '';
    const t = (ja: string, english: string) => (en ? english : ja);
    const winner = (result: Finish<A>) =>
      result.armies
        .filter((a) => a.won)
        .map((a) => escapeHtml(name(a.army)))
        .join(' + ') || t('引き分け', 'Draw');
    const row = (label: string, a: number, b: number) => `<div><dt>${label}</dt><dd>${a} → ${b} <small>${b > a ? '+' : ''}${b - a}</small></dd></div>`;
    const rounds = this.family === 'classic' ? t('ターン', 'Turn') : t('ラウンド', 'Round');
    const armies = current.armies.map((army, i) => {
      const old = before.armies[i]!;
      return `<section><h4>${escapeHtml(name(army.army))}</h4><dl>${row(t('残部隊', 'Units left'), old.units, army.units)}${row(t('施設', 'Sites'), old.sites, army.sites)}${row('HP', old.hp, army.hp)}</dl></section>`;
    });
    return `<details class="rematch-comparison" open><summary>${t('前回との比較', 'Rematch comparison')}</summary>
      <p>${t('勝者（前回 → 今回）', 'Winner (previous → now)')} <strong>${winner(before)} → ${winner(current)}</strong></p>
      <dl>${row(rounds, before.round, current.round)}${row(t('命令', 'Orders'), before.commands, current.commands)}</dl><div>${armies.join('')}</div></details>`;
  }
}
