import type { Position } from '../game/types';

export interface BoardHandlers {
  click(position: Position, event: MouseEvent): void;
  key(event: KeyboardEvent, position: Position): void;
  focus(position: Position): void;
}

const recentTouchEnds = new WeakMap<HTMLButtonElement, number>();
const touchClickDelay = 750;

const eventTile = (event: Event) => (event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button.tile') : null);

/** Safari can report the compatibility click after a tap as a mouse click. */
export function isTouchBoardClick(event: MouseEvent): boolean {
  const tile = eventTile(event);
  const touchEnd = tile ? recentTouchEnds.get(tile) : undefined;
  if (tile && touchEnd !== undefined) {
    recentTouchEnds.delete(tile);
    if (event.timeStamp >= touchEnd && event.timeStamp - touchEnd <= touchClickDelay) return true;
  }
  if ((event as PointerEvent).pointerType === 'touch') return true;
  const compact = window.innerWidth <= 900 || window.innerHeight <= 500;
  return compact && event.detail > 0 && !!window.matchMedia?.('(pointer: coarse)').matches;
}

/** One listener per event, even when a large board retains its tiles across renders. */
export class BoardInput {
  private board?: HTMLElement;
  private handlers?: BoardHandlers;
  private position(event: Event): Position | undefined {
    const tile = eventTile(event);
    if (!tile || tile.parentElement !== this.board || tile.disabled) return;
    const x = Number(tile.dataset.x),
      y = Number(tile.dataset.y);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return;
    return { x, y };
  }
  private click = (event: MouseEvent) => {
    const p = this.position(event);
    if (p) this.handlers?.click(p, event);
  };
  private touchEnd = (event: TouchEvent) => {
    const tile = eventTile(event);
    if (tile && tile.parentElement === this.board && !tile.disabled) recentTouchEnds.set(tile, event.timeStamp);
  };
  private key = (event: KeyboardEvent) => {
    const p = this.position(event);
    if (p) this.handlers?.key(event, p);
  };
  private focus = (event: Event) => {
    const p = this.position(event);
    if (p) this.handlers?.focus(p);
  };
  update(board: HTMLElement | null, handlers?: BoardHandlers): void {
    if (this.board !== board || !handlers) {
      this.board?.removeEventListener('click', this.click);
      this.board?.removeEventListener('touchend', this.touchEnd);
      this.board?.removeEventListener('keydown', this.key);
      this.board?.removeEventListener('focusin', this.focus);
      this.board = undefined;
    }
    this.handlers = handlers;
    if (!board || !handlers || this.board === board) return;
    this.board = board;
    board.addEventListener('click', this.click);
    board.addEventListener('touchend', this.touchEnd, { passive: true });
    board.addEventListener('keydown', this.key);
    board.addEventListener('focusin', this.focus);
  }
}
