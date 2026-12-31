import { lines, puzzleSolution, unloadLabel } from './puzzleSolution';
import type { StorageLike } from '../game/session';
import { PUZZLE_PROGRESS_KEY, puzzleProgress, TacticalPuzzle, tacticalPuzzles, isUnloading } from '../game/tacticalPuzzles';
import { unitAt } from '../game/state';
import { positionKey, samePosition } from '../game/terrain';
import type { Unit } from '../game/types';
import { escapeHtml } from './escapeHtml';
import { terrainNames } from './labels';
import { roadMask } from './roadAppearance';
import { renderTerrainArt } from './terrainAppearance';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';
import './tacticalPuzzles.css';

const levels = {
  crossfire: 0,
  landing: 1,
  factory: 2,
  relief: 0,
  supply: 1,
  pincer: 1,
  range: 0,
  convoy: 2,
  bridgehead: 2,
  siege: 2,
  relay: 0,
  breach: 1,
  screen: 1,
  counter: 0,
  aircover: 2,
  scramble: 2,
  airfield: 2,
  harbor: 2,
};

const copy = {
  aircover: {
    title: ['上陸支援', 'Beach assault'],
    goal: ['海と陸の封鎖を破り、★の砂浜に歩兵を上陸させよ。', 'Break the blockade and land infantry on the ★ beach.'],
    hint: ['爆撃機は砂浜の北から攻撃。西隣は輸送艦に空けておこう。', 'Strike from the north. Save the tile west of the beach for your landing ship.'],
  },
  scramble: {
    title: ['緊急発艦', 'Scramble'],
    goal: ['2ターンで敵艦と爆撃機を撃破せよ。空母には戦闘機が搭載済み。青は待機。', 'Eliminate the ship and bomber in two turns. Your fighter is aboard the carrier. Blue holds.'],
    hint: ['戦艦で敵艦を撃破。戦闘機は次の手番に移動せず攻撃できる位置へ発艦しよう。', 'Use the battleship on the ship. Launch within striking distance to save a move next turn.'],
  },
  airfield: {
    title: ['空港急襲', 'Airfield raid'],
    goal: ['戦闘ヘリと輸送ヘリで★の空港を奪取せよ。歩兵は搭乗済み。青は待機。', 'Seize the ★ airport using both helicopters. Your infantry is aboard. Blue holds.'],
    hint: ['守備隊を排除して歩兵を直接空港に降ろそう。占領は次の手番から。', 'Clear the garrison and drop infantry directly on the airport. Start capture next turn.'],
  },
  harbor: {
    title: ['空母と揚陸隊', 'Port assault'],
    goal: ['輸送艦の歩兵と空母の爆撃機で★の港を占領せよ。青は待機。', 'Capture the ★ port with the embarked infantry and carrier bomber. Blue holds.'],
    hint: ['上陸と発艦は同じ手番に。爆撃機は港の西隣に出そう。', 'Land and launch on the same turn. Put the bomber just west of the port.'],
  },
  screen: {
    title: ['退路の確保', 'Open retreat'],
    goal: ['歩兵を西の★に退避。', 'Withdraw the infantry to ★ in the west.'],
    hint: ['退路を先に開こう。', 'Open a path before moving.'],
  },
  counter: {
    title: ['南北反撃', 'Dual counterattack'],
    goal: ['敵歩兵を全滅させよう。', 'Defeat both infantry units.'],
    hint: ['両戦車を1マスずつ前進させよう。', 'Advance each tank by one tile.'],
  },

  relay: { title: ['伝令の疾走', 'Dispatch runner'], goal: ['歩兵を2手番で★へ。', 'Reach ★ in two turns.'], hint: ['初手で東へ3マス。', 'March three tiles east first.'] },
  breach: {
    title: ['突破口', 'Breach'],
    goal: ['道路上の敵2部隊を排除し歩兵を★へ。', 'Clear both blockers and send infantry to ★.'],
    hint: ['砲兵と戦車の射程を使い分けよう。', 'Use the different ranges of your guns and tank.'],
  },

  bridgehead: {
    title: ['橋頭堡の確保', 'Beachhead'],
    goal: ['海上封鎖を破り、上陸後に★の都市を占領。青は待機。', 'Break the blockade, land and capture the ★ city. Blue holds.'],
    hint: ['東岸中央の砂浜に上陸。次の手番で南の都市へ。2回占領しよう。', 'Land on the eastern beach. March south and capture twice.'],
  },
  siege: {
    title: ['二重防衛線', 'Double defense'],
    goal: ['二重の防衛線を破り★の工場を占領。青は待機。', 'Break both lines and capture the ★ factory. Blue holds.'],
    hint: ['戦車で北隣、砲兵で道路の奥を攻撃。初手番で占領開始。', 'Attack north with the tank and shell the far roadblock. Begin capture on turn one.'],
  },

  range: {
    title: ['一発の選択', 'One shot'],
    goal: ['1発で敵歩兵を撃破。', 'Eliminate the infantry with one shot.'],
    hint: ['戦車を無視して3マス先を狙おう。', 'Ignore the tank and fire three tiles east.'],
  },
  convoy: {
    title: ['補給隊と堤道', 'Causeway convoy'],
    goal: ['敵を排除し燃料0の戦車を★へ。青は待機。', 'Clear the road and get the empty tank to ★. Blue holds.'],
    hint: ['砲撃と隣接補給の準備を済ませてから手番を終了。', 'Shell the infantry and position the APC beside the tank before ending the turn.'],
  },

  relief: {
    title: ['孤立部隊の救出', 'Relief'],
    goal: ['孤立した歩兵を★の都市へ退避させよ。', 'Get the isolated infantry to the ★ city.'],
    hint: ['戦車で北隣の敵を排除し、歩兵を東へ3マス。', 'Clear the enemy north of the tank, then march three tiles east.'],
  },
  supply: {
    title: ['燃料切れの戦車', 'Running dry'],
    goal: ['燃料0の戦車を補給し、★の都市へ。青は待機。', 'Refuel the empty tank and reach the ★ city. Blue holds.'],
    hint: ['装甲車を戦車の隣に置き、ターンを終了。次の手番で東へ。', 'Move the APC next to the tank and end the turn before driving east.'],
  },
  pincer: {
    title: ['両岸包囲', 'Two banks'],
    goal: ['川の両岸にいる敵歩兵を1ターンで全滅させよ。', 'Clear both banks of infantry in one turn.'],
    hint: ['東岸は砲兵の射程内。西岸の戦車は1マス進めて攻撃。', 'Shell the east bank. Advance the tank one tile and fire on the west bank.'],
  },

  crossfire: {
    title: ['交差砲火', 'Crossfire'],
    goal: ['青の歩兵を2部隊とも撃破せよ。', 'Eliminate both blue infantry units.'],
    hint: ['砲兵の主砲は射程2〜3。東の敵は戦車に任せよう。', 'Artillery has a range of 2–3 tiles. Leave the eastern unit to your tank.'],
  },
  landing: {
    title: ['海峡上陸', 'Landfall'],
    goal: ['輸送艦の歩兵を東岸の★の砂浜へ上陸させよ。', 'Land the infantry aboard your ship on the ★ beach to the east.'],
    hint: ['砂浜の西隣は敵艦が封鎖中。駆逐艦で航路を開こう。', 'Use the destroyer to clear the water just west of the beach before moving your landing ship.'],
  },
  factory: {
    title: ['峠の工場', 'The pass'],
    goal: ['★の工場を歩兵で占領せよ。ターン終了も1手。青は待機。', 'Capture the ★ factory with infantry. Ending a turn costs one order. Blue holds.'],
    hint: ['砲撃で道を開き、歩兵を工場まで一気に進めよう。占領は2ターン連続で。', 'Shell the roadblock so the infantry can reach the factory in one move. Capture on both turns.'],
  },
};

function miniature(unit: Unit, en: boolean, aboard: number) {
  const friendly = unit.owner === 'red';
  return `<span class="unit ${unit.owner} unit-${unit.kind}" aria-hidden="true">
    <span class="unit-art"></span><small>${unit.hp}</small>
    <i class="unit-owner-marker">${friendly ? (en ? 'R' : '自') : en ? 'B' : '敵'}</i>
    ${aboard ? '<span class="cargo-marker">' + aboard + '</span>' : ''}
  </span>`;
}

/** A temporary practice board, isolated from the title and any suspended match. */
export function openTacticalPuzzles(en: boolean, onClose?: () => void, storage?: StorageLike): () => void {
  const lang = en ? 1 : 0;
  const names = en ? englishUnitNames : japaneseUnitNames;
  const actions = {
    move: en ? 'Move' : '移動',
    attack: en ? 'Attack' : '攻撃',
    capture: en ? 'Capture' : '占領',
    deployCargo: unloadLabel('landingShip', en),
    disembark: unloadLabel('transportHelicopter', en),
  };
  const dialog = document.createElement('dialog');
  dialog.id = 'tactical-puzzles';
  dialog.lang = en ? 'en' : 'ja';
  dialog.setAttribute('aria-labelledby', 'puzzle-title');
  const prior = document.activeElement;
  let index = 0;
  let game = new TacticalPuzzle(tacticalPuzzles[index]!);
  let selected: string | undefined;
  let unloading = false;
  let hint = false;
  const best = new Map<string, number>();
  const solutions = new Map<string, string>();
  const solved = new Set<number>();
  let unavailable = false;
  try {
    const progress = puzzleProgress((storage ?? localStorage).getItem(PUZZLE_PROGRESS_KEY) ?? '[]');
    if (!progress) unavailable = true;
    tacticalPuzzles.forEach((p, i) => {
      if (progress?.has(p.id)) {
        solved.add(i);
        best.set(p.id, progress.get(p.id)!);
      }
    });
  } catch {
    unavailable = true;
  }

  let demo: TacticalPuzzle | undefined;
  let cursor = 0;
  let timer: number | undefined;
  const pause = () => {
    window.clearTimeout(timer);
    timer = undefined;
  };
  function step() {
    if (!demo) return;
    const order = lines[demo.puzzle.id][cursor + 2];
    if (order === undefined || typeof order === 'string') {
      pause();
      return;
    }
    const origin = order && demo.state.units.find((u) => u.id === order[0])?.position;
    if (order === null) demo.endTurn();
    else demo.act(order[0], { x: order[1], y: order[2] });
    cursor++;
    if (demo.outcome === 'cleared') pause();
    else if (timer !== undefined) timer = window.setTimeout(step, 1250);
    render();
    if (!origin || !order || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const [id, x, y] = order;
    const cell = (x: number, y: number) => dialog.querySelector<HTMLElement>('[data-puzzle-cell="' + x + ',' + y + '"]');
    const from = cell(origin.x, origin.y);
    const to = cell(x, y);
    if (!from || !to || from === to) return;
    const moved = unitAt(demo.state, { x, y })?.id === id;
    const tile = moved ? to : from;
    const unit = tile.querySelector<HTMLElement>('.unit');
    if (!unit?.animate) return;
    const a = from.getBoundingClientRect(),
      b = to.getBoundingClientRect();
    const dx = a.x - b.x,
      dy = a.y - b.y;
    tile.style.overflow = 'visible';
    tile.style.zIndex = '5';
    const frames = moved
      ? [{ translate: dx + 'px ' + dy + 'px' }, { translate: '0 0' }]
      : [{ translate: '0 0' }, { translate: -dx * 0.14 + 'px ' + -dy * 0.14 + 'px' }, { translate: '0 0' }];
    const animation = unit.animate(frames, { duration: 500, easing: 'ease-in-out' });
    animation.onfinish = () => {
      tile.style.overflow = '';
      tile.style.zIndex = '';
    };
  }
  function close() {
    pause();
    if (!dialog.isConnected) return;
    if (dialog.open) dialog.close?.();
    dialog.remove();
    if (prior instanceof HTMLElement) prior.focus();
    onClose?.();
  }

  function start(i: number) {
    index = i;
    game = new TacticalPuzzle(tacticalPuzzles[i]!);
    selected = undefined;
    unloading = false;
    hint = false;
  }

  function render(focus?: string) {
    const { state, puzzle, outcome, remaining } = demo ?? game;
    const { board } = state;
    const problem = copy[puzzle.id];
    if (!solutions.has(puzzle.id)) solutions.set(puzzle.id, puzzleSolution(puzzle, en));
    const cleared = outcome === 'cleared';
    const used = puzzle.orders - remaining;
    if (!demo && cleared && used < (best.get(puzzle.id) || Infinity)) {
      best.set(puzzle.id, used);
      solved.add(index);
      try {
        const progress = puzzleProgress((storage ?? localStorage).getItem(PUZZLE_PROGRESS_KEY) ?? '[]');
        if (progress) {
          const count = Math.min(progress.get(puzzle.id) || Infinity, used);
          progress.set(puzzle.id, count);
          best.set(puzzle.id, count);
          (storage ?? localStorage).setItem(PUZZLE_PROGRESS_KEY, JSON.stringify([...progress]));
        } else unavailable = true;
      } catch {
        unavailable = true;
      }
    }
    const legal = !demo && selected ? game.choices(selected) : [];
    const choices = unloading ? legal.filter((c) => isUnloading(c.command)) : legal;
    const canSwitch = legal.some((c) => isUnloading(c.command) && legal.some((m) => m.command.type === 'move' && samePosition(c.position, m.position)));
    const actor = demo ? undefined : state.units.find((u) => u.id === selected);
    const capture = choices.some((c) => c.command.type === 'capture');
    const landing = choices.some((c) => isUnloading(c.command));
    const destinationAction = actor ? unloadLabel(actor.kind, en) : '';
    const captureGoal = ['factory', 'siege', 'bridgehead', 'airfield', 'harbor'].includes(puzzle.id);
    const landingGoal = ['landing', 'aircover'].includes(puzzle.id);
    const coastal = landingGoal || ['bridgehead', 'scramble', 'harbor'].includes(puzzle.id);
    const cells = board.terrain
      .map((row, y) =>
        row
          .map((terrain, x) => {
            const position = { x, y };
            const key = positionKey(position);
            const unit = unitAt(state, position);
            const action = choices.find((c) => samePosition(c.position, position))?.command.type;
            const goal = puzzle.target && samePosition(puzzle.target, position);
            const active = !demo && !!unit && unit.id === selected;
            const cargo = unit ? state.units.filter((u) => u.embarkedIn === unit.id) : [];
            const friendly = unit?.owner === 'red';
            const enabled = !demo && (action || (friendly && game.choices(unit.id).length));
            const label = [
              String.fromCharCode(65 + x) + (y + 1),
              terrainNames[terrain.kind],
              goal && (en ? 'Objective' : '目標'),
              unit && `${friendly ? (en ? 'Red' : '赤') : en ? 'Blue' : '青'} ${names[unit.kind]} HP ${unit.hp}`,
              ...cargo.map((u) => (en ? 'Aboard: ' : '搭載 ') + names[u.kind]),
              action && (action === 'deployCargo' ? destinationAction : actions[action]),
            ]
              .filter(Boolean)
              .join(' · ');
            return `<button type="button" class="tile ${terrain.kind}${active ? ' selected' : ''}" data-puzzle-cell="${key}" ${action ? `data-order="${action}"` : ''}
          aria-label="${escapeHtml(label)}" ${friendly ? `aria-pressed="${active}"` : ''} ${enabled ? '' : 'disabled'}>
        ${renderTerrainArt(terrain.kind, coastal ? 'coastal' : 'temperate', terrain.kind === 'road' ? roadMask(board, x, y) : undefined)}
        ${goal ? '<span class="puzzle-star" aria-hidden="true">★</span>' : ''}
        ${unit ? miniature(unit, en, cargo.length) : ''}
        ${action ? '<span class="puzzle-order" aria-hidden="true"></span>' : ''}
      </button>`;
          })
          .join(''),
      )
      .join('');
    let guidance = en ? 'Select a red unit, then a marked tile.' : '赤の部隊を選び、印のあるマスを押してください。';
    if (actor)
      guidance =
        names[actor.kind] +
        ' · ' +
        (capture
          ? en
            ? 'Capture here.'
            : 'このマスを占領できます。'
          : landing
            ? canSwitch && !unloading
              ? (en ? 'Move or choose ' : '移動先を選択、または') + destinationAction
              : destinationAction + (en ? ' · Choose a marked tile.' : '先のマスを選択。')
            : en
              ? 'Select a marked tile.'
              : '印のあるマスを選択。');
    if (cleared) guidance = en ? 'Objective complete!' : '目標達成！';
    if (outcome === 'spent') guidance = en ? 'Out of orders. Undo or retry.' : '手数切れ。1手戻すか、再挑戦しましょう。';
    if (outcome === 'stuck') guidance = en ? 'No actions left. Undo or retry.' : '行動できる部隊がありません。1手戻すか、再挑戦しましょう。';
    const progress = captureGoal && puzzle.target ? board.terrain[puzzle.target.y]![puzzle.target.x]!.capturePoints : undefined;
    if (outcome === 'playing' && progress === 10 && !actor)
      guidance =
        state.turn < puzzle.turns
          ? en
            ? 'Capture 10/20 · End the turn to continue.'
            : '占領 10/20 · ターンを終了して占領を続けましょう。'
          : en
            ? 'Capture 10/20 · Select your infantry.'
            : '占領 10/20 · ★の歩兵を選択してください。';
    const complete = solved.size === tacticalPuzzles.length;
    dialog.innerHTML = `
      <header><h2 id="puzzle-title">${en ? 'Tactics puzzles' : '詰め戦術'}</h2>
        <span>${en ? 'Solved' : 'クリア'} ${solved.size} / ${tacticalPuzzles.length}</span>
        <button type="button" data-action="close">${en ? 'Close' : '閉じる'}</button>
      </header>
      ${unavailable ? '<small>' + (en ? 'Device progress unavailable' : '端末にクリア記録を保存できません') + '</small>' : ''}
      <nav aria-label="${en ? 'Choose a puzzle' : '問題を選択'}">${tacticalPuzzles
        .map(
          (p, i) => `
        <button type="button" data-action="problem-${i}" aria-pressed="${index === i}">
          <b>${solved.has(i) ? '✓' : String(i + 1).padStart(2, '0')}</b> ${(en ? ['Easy', 'Medium', 'Hard'] : ['初級', '中級', '上級'])[levels[p.id]]} · ${copy[p.id].title[lang]}${best.get(p.id) ? ' · ' + (en ? 'Best ' : '最少') + best.get(p.id) + (en ? '' : '手') : ''}
        </button>`,
        )
        .join('')}
      </nav>
      <div class="puzzle-layout">
        <div class="puzzle-goal">
          <p>${problem.goal[lang]}</p>
          <div class="puzzle-budget"><span>${en ? 'Turn' : 'ターン'} ${state.turn} / ${puzzle.turns}</span>
            <span aria-hidden="true">${Array.from({ length: puzzle.orders }, (_, i) => `<i class="${i < remaining ? 'ready' : ''}"></i>`).join('')}</span>
            <strong>${en ? `Orders left ${remaining} / ${puzzle.orders}` : `残り ${remaining} / ${puzzle.orders} 手`}</strong>
          </div>
        </div>
        <div class="puzzle-map">
          <div class="puzzle-grid" role="group" aria-label="${problem.title[lang]}">${cells}</div>
          <div class="puzzle-key">
            <span>● ${actions.move}</span><span>◎ ${actions.attack}</span>
            ${puzzle.target ? `<span>★ ${captureGoal ? actions.capture : landingGoal ? actions.deployCargo : actions.move}</span>` : ''}
          </div>
        </div>
        <div class="puzzle-controls">
          ${
            demo
              ? `<p role="status">${en ? 'Solution' : '模範解答'} · ${cursor}/${lines[puzzle.id].length - 2}</p>
 <button type="button" data-action="pause" ${cleared ? 'disabled' : ''}>${timer !== undefined ? (en ? 'Pause' : '一時停止') : en ? 'Play' : '再生'}</button>
 <button type="button" data-action="step" ${cleared ? 'disabled' : ''}>${en ? 'Step' : '1手進む'}</button>
 <button type="button" data-action="return">${en ? 'Back to practice' : '練習に戻る'}</button>`
              : `<button type="button" data-action="demo">${en ? 'Play solution' : '模範解答を再生'}</button>
          <p role="status" data-outcome="${outcome}">${guidance}</p>
          ${canSwitch ? `<button type="button" data-action="unload" aria-pressed="${unloading}">${unloading ? actions.move : destinationAction}</button>` : ''}
          ${capture ? `<button type="button" class="puzzle-primary" data-action="capture">${actions.capture}</button>` : ''}
          ${game.canEndTurn ? `<button type="button" data-action="turn">${en ? 'End turn' : 'ターン終了'}</button>` : ''}
          ${cleared ? `<button type="button" class="puzzle-primary" data-action="next">${complete ? (en ? 'Finish' : '終了') : en ? 'Next puzzle' : '次の問題'}</button>` : ''}
          <div class="puzzle-tools">
            <button type="button" data-action="undo" ${game.canUndo ? '' : 'disabled'}>${en ? 'Undo' : '1手戻す'}</button>
            <button type="button" data-action="retry">${en ? 'Retry' : '再挑戦'}</button>
            <button type="button" data-action="hint" aria-expanded="${hint}">${en ? 'Hint' : 'ヒント'}</button>
          </div>
          `
          }
          <details class="puzzle-solution" ${demo ? 'open' : ''}><summary>${en ? 'Solution and explanation' : '模範解答・解説'}</summary>${solutions.get(puzzle.id)}</details>
          ${hint ? `<p class="puzzle-hint">${problem.hint[lang]}</p>` : ''}
        </div>
      </div>`;
    const nav = dialog.querySelector('nav')!;
    const current = nav.querySelector<HTMLElement>('[aria-pressed=true]')!;
    nav.scrollTop = current.offsetTop - (nav.clientHeight - current.offsetHeight) / 2;
    if (demo) {
      const move = lines[puzzle.id][cursor + 1];
      if (Array.isArray(move)) {
        const cell = dialog.querySelector<HTMLElement>('[data-puzzle-cell="' + move[1] + ',' + move[2] + '"]');
        cell?.classList.add('selected');
        if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) cell?.animate?.([{ filter: 'brightness(2)' }, { filter: 'none' }], 600);
      }
      const item = dialog.querySelectorAll<HTMLElement>('.puzzle-solution li')[cursor - 1];
      if (item) item.style.fontWeight = 'bold';
    }
    if (!focus) return;
    const preferred = cleared && focus !== 'hint' ? 'next' : focus;
    const button =
      dialog.querySelector<HTMLButtonElement>(`[data-action="${preferred}"]:enabled, [data-puzzle-cell="${preferred}"]:enabled`) ??
      dialog.querySelector<HTMLButtonElement>('[data-puzzle-cell]:enabled, .puzzle-controls button:enabled');
    button?.focus({ preventScroll: true });
  }

  dialog.onclick = (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : undefined;
    if (!button || button.disabled) return;
    const { action, puzzleCell } = button.dataset;
    if (action === 'demo') {
      demo = new TacticalPuzzle(game.puzzle);
      cursor = 0;
      timer = window.setTimeout(step, 850);
      render();
      return;
    }
    if (demo) {
      if (action === 'step') {
        pause();
        step();
        return;
      }
      if (action === 'pause') {
        if (timer === undefined) timer = window.setTimeout(step, 600);
        else pause();
        render();
        return;
      }
      pause();
      demo = undefined;
      if (action === 'return' || action === 'problem-' + index) {
        render();
        return;
      }
    }
    if (action === 'unload') {
      unloading = !unloading;
      render(action);
      return;
    }
    const deploy = unloading;
    unloading = false;
    if (puzzleCell) {
      const [x, y] = puzzleCell.split(',').map(Number);
      const position = { x: x!, y: y! };
      if (selected && game.act(selected, position, deploy)) {
        if (!game.choices(selected).length) selected = undefined;
      } else {
        const unit = unitAt(game.state, position);
        selected = unit && game.choices(unit.id).length && selected !== unit.id ? unit.id : undefined;
      }
    } else if (action === 'close') return close();
    else if (action === 'hint') hint = !hint;
    else if (action === 'next') {
      if (solved.size === tacticalPuzzles.length) return close();
      let next = (index + 1) % tacticalPuzzles.length;
      while (solved.has(next)) next = (next + 1) % tacticalPuzzles.length;
      start(next);
    } else if (action?.startsWith('problem-')) {
      const i = Number(action.slice('problem-'.length));
      if (index === i || !tacticalPuzzles[i]) return;
      start(i);
    } else {
      if (action === 'retry') game.retry();
      if (action === 'undo') game.undo();
      if (action === 'turn') game.endTurn();
      if (action === 'capture' && selected && game.puzzle.target) game.act(selected, game.puzzle.target);
      selected = undefined;
    }
    render(action ?? puzzleCell);
  };
  dialog.onkeydown = (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };
  dialog.oncancel = (event) => {
    event.preventDefault();
    close();
  };
  dialog.onclose = close;
  render();
  document.body.append(dialog);
  if (dialog.showModal) dialog.showModal();
  else dialog.setAttribute('open', '');
  return close;
}
