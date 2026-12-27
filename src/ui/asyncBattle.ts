import { advanceAsyncMatch, ASYNC_KEY, createAsyncMatch, phase, serializeAsyncMatch, type AsyncMatch } from '../game/asyncTurns';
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
  ) {
    this.snapshot = storage.getItem(ASYNC_KEY);
  }

  get playing() {
    return phase(this.match) === 'play';
  }

  get available() {
    return this.storage.persistent && this.writable() && !this.storage.conflicted;
  }

  position(): SavedGame {
    const { matchId, side, state, turns, draft } = this.match;
    const initial = createAsyncMatch(matchId, side);
    if (!initial.ok || !this.playing) throw Error('Invalid asynchronous match');
    return {
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      initialState: initial.value.state,
      gameState: state,
      mapId: 'skirmish',
      difficulty: 'normal',
      mode: 'cpu',
      humanPlayer: side,
      commands: [...turns.flat(), ...draft],
    };
  }

  banner(): string {
    const turn = this.match.turns.length + 1;
    const label = this.en ? `Async · Turn ${turn} · Saved` : `非同期対戦 · 第${turn}手番 · 専用枠に保存済み`;
    return `<div class="async-bar"><span>${label}</span><button class="save-action" id="async-leave">${this.en ? 'Back to turn exchange' : '手番の受け渡しに戻る'}</button></div>`;
  }

  /** One storage transaction even for batch wait and move + embark. */
  commit(commands: GameCommand[]): string | undefined {
    if (this.storage.checkForChanges() || !this.available || this.storage.getItem(ASYNC_KEY) !== this.snapshot)
      return this.en ? 'Cannot save. Check other tabs and reload.' : '保存できません。他のタブを確認して再読み込みしてください。';
    const next = advanceAsyncMatch(this.match, commands);
    if (!next.ok) {
      if (next.error === 'limit') return this.en ? 'Turn file or command limit reached.' : '手番ファイルの容量または命令数の上限です。';
      return this.en ? 'Order rejected. Your turn is unchanged.' : '命令を検証できません。手番は変更していません。';
    }
    const raw = serializeAsyncMatch(next.value);
    try {
      this.storage.setItem(ASYNC_KEY, raw);
    } catch {
      return this.en ? 'Save failed. No order applied. Check free space and other tabs.' : '保存できず命令を取り消しました。空き容量と他のタブを確認してください。';
    }
    this.snapshot = raw;
    this.match = next.value;
    return undefined;
  }
}

export function exchange(storage: Storage, writable: () => boolean, en: boolean, start: (battle: AsyncBattle) => void, back: () => void) {
  openAsyncLobby({ storage, writable, en, start: (match) => start(new AsyncBattle(match, storage, writable, en)), back });
}
