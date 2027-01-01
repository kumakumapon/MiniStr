import { trackTurn } from '../game/turnReceipts';
import { advanceAsyncMatch, ASYNC_KEY, ASYNC_KEYS, type AsyncKey, createAsyncMatch, phase, saveAsyncPlans, serializeAsyncMatch, type AsyncMatch } from '../game/asyncTurns';
import type { ArmyPlanRecord } from '../game/planRecord';
import type { GameResult } from '../game/types';
import { SAVE_SCHEMA_VERSION, type GameCommand, type SavedGame } from '../game/session';
import type { createBrowserStorage } from './storage';
import { openAsyncLobby } from './asyncLobby';

type Storage = ReturnType<typeof createBrowserStorage>;

/** Use the classic single-seat fog and controls only while this device owns the turn. */
export class AsyncBattle {
  private snapshot: string | null;
  constructor(
    private match: AsyncMatch,
    private storage: Storage,
    private writable: () => boolean,
    private en: boolean,
    readonly key: AsyncKey = ASYNC_KEY,
  ) {
    this.snapshot = storage.getItem(this.key);
  }

  get matchId() {
    return this.match.matchId;
  }

  get playing() {
    return phase(this.match) === 'play';
  }

  get available() {
    return this.storage.persistent && this.writable() && !this.storage.conflicted;
  }

  position(): SavedGame {
    const { matchId, mapId, side, state, turns, draft, plans } = this.match;
    const initial = createAsyncMatch(matchId, side, mapId);
    if (!initial.ok || !this.playing) throw Error('Invalid asynchronous match');
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      initialState: initial.value.state,
      gameState: state,
      mapId,
      difficulty: 'normal',
      mode: 'cpu',
      humanPlayer: side,
      commands: [...turns.flat(), ...draft],
      ...(plans ? { plans: structuredClone(plans) } : {}),
    };
  }

  banner(): string {
    const turn = this.match.turns.length + 1;
    const slot = ASYNC_KEYS.indexOf(this.key) + 1;
    const label = this.en ? `Async · Turn ${turn} · Slot ${slot} saved` : `非同期対戦 · 第${turn}手番 · 枠${slot}に保存済み`;
    return `<div class="async-bar"><span>${label}</span><button class="save-action" id="async-leave">${this.en ? 'Back to turn exchange' : '手番の受け渡しに戻る'}</button></div>`;
  }

  /** One storage transaction even for batch wait and move + embark. */
  commit(commands: GameCommand[], plans?: ArmyPlanRecord[]): string | undefined {
    return this.write(() => advanceAsyncMatch(this.match, commands, plans));
  }

  savePlans(plans: ArmyPlanRecord[]): string | undefined {
    return this.write(() => saveAsyncPlans(this.match, plans));
  }

  private write(build: () => GameResult<AsyncMatch>): string | undefined {
    if (this.storage.checkForChanges() || !this.available || this.storage.getItem(this.key) !== this.snapshot)
      return this.en ? 'Cannot save. Check other tabs and reload.' : '保存できません。他のタブを確認して再読み込みしてください。';
    const next = build();
    if (!next.ok) {
      if (next.error === 'limit')
        return this.en ? 'Storage or order limit reached. Try removing some annotations.' : '保存容量または命令数の上限です。作戦メモを減らして再試行してください。';
      return this.en ? 'Order rejected. Your turn is unchanged.' : '命令を検証できません。手番は変更していません。';
    }
    const raw = serializeAsyncMatch(next.value);
    if (raw === this.snapshot) return;
    try {
      this.storage.setItem(this.key, raw);
    } catch {
      return this.en ? 'Save failed. No order applied. Check free space and other tabs.' : '保存できず命令を取り消しました。空き容量と他のタブを確認してください。';
    }
    if (phase(next.value) === 'finished') trackTurn(this.storage, this.key);
    this.snapshot = raw;
    this.match = next.value;
    return undefined;
  }
}

export function exchange(storage: Storage, writable: () => boolean, en: boolean, start: (battle: AsyncBattle) => void, back: () => void) {
  openAsyncLobby({ storage, writable, en, start: (match, key) => start(new AsyncBattle(match, storage, writable, en, key)), back });
}
