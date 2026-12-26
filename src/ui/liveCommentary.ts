import { strengthRows, type MatchState, type StrengthSample } from '../game/postMatch';
import type { Position, UnitKind } from '../game/types';
import { decisionText, type CpuDecision } from './cpuDecision';
import { escapeHtml } from './escapeHtml';
import { SpectatorGoals, type SpectatorOrder } from './spectatorGoals';
import { strengthChart, bindChart, updateStrengthChart } from './postMatchView';

export const liveHint = (en: boolean) =>
  en
    ? 'Switch to the whole board for CPU decisions, objectives, live reports and force trends.'
    : '全体表示に切り替えると、CPUの思考解説・攻略目標・戦況実況・戦力推移を確認できます。';

type State<A extends string> = MatchState<A> & {
  activePlayer?: A;
  round?: { order: readonly A[]; index: number; phase: string };
  paused?: boolean;
  outcome?: { type: string };
};
type EventKind = 'approach' | 'breakthrough' | 'capture' | 'hq' | 'lead' | 'battle' | 'kill' | 'landing';
interface News<A> {
  round: number;
  kind: EventKind;
  army: A;
  rival?: A;
  at?: Position;
  amount?: number;
}
const at = (p?: Position) => (p ? ` (${p.x + 1}, ${p.y + 1})` : '');
function active<A extends string>(state: State<A>) {
  if (state.activePlayer) return state.activePlayer;
  if (state.paused || state.outcome?.type !== 'ongoing' || state.round?.phase !== 'active') return;
  return state.round.order[state.round.index];
}

function describe<A extends string>(item: News<A>, name: (army: A) => string, en: boolean) {
  const army = name(item.army);
  const rival = item.rival ? name(item.rival) : '';
  const ja: Record<EventKind, string> = {
    approach: `${army}が${rival}の司令部まで2マスに接近`,
    breakthrough: `${army}が${rival}の司令部前まで突破`,
    capture: `${army}が施設を占領`,
    hq: `${army}が${rival}の司令部を占領`,
    lead: `${army}が${rival}を逆転、戦力で首位に`,
    battle: `${army}が${rival}に${item.amount}ダメージ`,
    kill: `${army}が${rival}の部隊を撃破`,
    landing: `${army}が上陸`,
  };
  const english: Record<EventKind, string> = {
    approach: `${army} closes to two tiles from ${rival} HQ`,
    breakthrough: `${army} breaks through to ${rival} HQ`,
    capture: `${army} captures a facility`,
    hq: `${army} takes ${rival} HQ`,
    lead: `${army} overtakes ${rival} in strength`,
    battle: `${army} deals ${item.amount} damage to ${rival}`,
    kill: `${army} destroys a ${rival} unit`,
    landing: `${army} lands troops`,
  };
  return `R${item.round} · ${(en ? english : ja)[item.kind]}${at(item.at)}`;
}

/** Lives only in an all-CPU session. Its full-information output must only be mounted on the whole board. */
export class LiveCommentary<A extends string> {
  explain = true;
  private broadcast = true;
  private slow = true;
  private important = false;
  private order?: { army: A; round: number; at?: Position; decision: CpuDecision };
  private news: News<A>[] = [];
  private leader?: A;
  private capitals: Position[] = [];
  private samples: StrengthSample<A>[] = [];
  private paid = new Map<A, number>();
  private partial = false;
  private index = 0;
  private panel?: HTMLDetailsElement;
  private language?: boolean;
  private chartRevision = -1;
  private goals?: SpectatorGoals<A>;
  private inputSpeed = 1;
  constructor(
    private armies: readonly A[],
    private cost: (kind: UnitKind) => number,
    private allied: (a: A, b: A) => boolean = (a, b) => a === b,
  ) {}

  start(state: State<A>, round: number, partial = false) {
    this.goals = new SpectatorGoals(state, this.allied);
    this.news = [];
    this.order = undefined;
    this.important = false;
    this.partial = partial;
    this.index = 0;
    this.panel = undefined;
    this.chartRevision = -1;
    this.capitals = [];
    state.board.terrain.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile.kind === 'capital') this.capitals.push({ x, y });
      }),
    );
    this.paid.clear();
    const first = active(state);
    if (first) this.paid.set(first, state.players[first].income);
    const armies = strengthRows(state, this.armies, this.cost, this.paid);
    this.samples = [{ round, index: partial ? 1 : 0, armies }];
    this.leader = this.frontRunner(armies);
  }
  private frontRunner(rows: StrengthSample<A>['armies']) {
    const top = Math.max(...rows.map((r) => r.value));
    const leaders = rows.filter((r) => r.value === top);
    return leaders.length === 1 ? leaders[0]?.army : undefined;
  }
  private add(event: News<A>) {
    if (event.kind !== 'battle' || (event.amount ?? 0) >= 40) this.important = true;
    this.news.unshift(event);
    if (this.news.length > 6) this.news.pop();
  }
  observe(before: State<A>, after: State<A>, command: SpectatorOrder, actor: A, round: number, nextRound: number, decision?: CpuDecision) {
    if (!this.samples.length) this.start(before, round, true);
    this.important = false;
    this.goals!.observe(after, command, actor, round, decision);
    const unit = before.units.find((u) => u.id === command.unitId);
    const moved = unit && after.units.find((u) => u.id === unit.id);
    this.order = decision && this.explain ? { army: actor, round, decision, at: moved?.position ?? unit?.position ?? command.factory } : undefined;

    if (command.type === 'capture' && unit?.position) {
      const p = unit.position;
      const old = before.board.terrain[p.y]![p.x]!;
      if (old.owner !== actor && after.board.terrain[p.y]![p.x]!.owner === actor)
        this.add({ round, army: actor, rival: old.owner, kind: old.kind === 'capital' ? 'hq' : 'capture', at: p });
    }
    if (command.type === 'attack' && unit) {
      const target = before.units.find((u) => u.id === command.targetId);
      if (target) {
        const hp = after.units.find((u) => u.id === target.id)?.hp ?? 0;
        if (hp < target.hp) this.add({ round, army: actor, rival: target.owner, kind: hp ? 'battle' : 'kill', amount: target.hp - hp, at: target.position });
        if (!moved) this.add({ round, army: target.owner, rival: actor, kind: 'kill', at: unit.position });
      }
    }
    if (command.type === 'move' || command.type === 'deployCargo' || command.type === 'disembark') {
      const deployed =
        command.type === 'move'
          ? moved
            ? [moved]
            : []
          : after.units.filter((u) => u.owner === actor && u.position && before.units.some((old) => old.id === u.id && !old.position));
      for (const current of deployed) {
        const p = current.position;
        if (!p) continue;
        if (command.type !== 'move') {
          const passenger = before.units.find((u) => u.id === current.id);
          if (before.units.some((u) => u.id === passenger?.embarkedIn && u.kind === 'landingShip')) this.add({ round, army: actor, kind: 'landing', at: p });
        }
        for (const hq of this.capitals) {
          const rival = after.board.terrain[hq.y]![hq.x]!.owner;
          if (!rival || this.allied(rival, actor)) continue;
          const distance = (from: Position) => Math.abs(from.x - hq.x) + Math.abs(from.y - hq.y);
          const previous = unit?.position ? distance(unit.position) : Infinity;
          const now = distance(p);
          if (now <= 1 && previous > 1) this.add({ round, army: actor, rival, kind: 'breakthrough', at: p });
          else if (now === 2 && previous > 2) this.add({ round, army: actor, rival, kind: 'approach', at: p });
        }
      }
    }
    if (nextRound !== round) this.paid.clear();
    const next = active(after);
    if (next && (active(before) !== next || nextRound !== round)) this.paid.set(next, after.players[next].income);
    const armies = strengthRows(after, this.armies, this.cost, this.paid);
    const leader = this.frontRunner(armies);
    if (leader && this.leader && !this.allied(leader, this.leader)) this.add({ round: nextRound, army: leader, rival: this.leader, kind: 'lead' });
    if (leader) this.leader = leader;
    // The last data point is the current round so far. Never look ahead in a saved command list.
    if ((this.index || this.partial) && this.samples.at(-1)?.round === nextRound) this.samples.pop();
    this.samples.push({ index: ++this.index, round: nextRound, armies });
    if (this.samples.length > 65) this.samples.shift();
  }
  resetPace() {
    this.important = false;
  }
  speed(selected: number) {
    return this.slow && this.important && selected > 1 ? 1 : selected;
  }

  render(host: HTMLElement, name: (army: A) => string, en: boolean, speed: number) {
    this.inputSpeed = speed;
    if (!this.panel || this.language !== en) {
      const panel = document.createElement('details');
      panel.className = 'live-commentary';
      panel.dataset.userContent = '';
      const check = (id: string, label: string, on: boolean) => `<label><input type="checkbox" data-live-${id} ${on ? 'checked' : ''}>${label}</label>`;
      panel.innerHTML = `<summary>${en ? 'CPU analysis & live report' : 'CPU思考解説・戦況実況'} <span class="live-pace"></span><span class="live-current"></span></summary>
        <div class="live-settings">${check('explain', en ? 'CPU decisions' : '思考解説', this.explain)}${check('feed', en ? 'Reports' : '戦況実況', this.broadcast)}${check('slow', en ? 'Slow highlights to 1×' : '重要場面で等速', this.slow)}</div>
        <div class="live-decision"></div>
        <details data-live-goals><summary>${en ? 'Objectives & assigned units' : '攻略目標・担当部隊'}</summary>
          <small>${en ? 'Latest observed turn per army. Orders and current positions of surviving units. Estimated captures are based on movement.' : '各軍の直近の手番で出た命令と、残存部隊の現在地です。移動先から判断した占領目標には「推定」と表示します。'}</small>
          <div class="live-goals"></div>
        </details>
        <ol class="live-feed"></ol>
        <details data-live-graph><summary>${en ? 'Force trends' : '戦力推移グラフ'}</summary><div class="live-chart"></div></details>
        <small>${en ? 'Full map only. HQ alerts, captures, landings, major hits and changes of lead slow the next interval.' : '全体表示限定。司令部接近・占領・上陸・大打撃・戦力逆転で次の1手まで等速になります。'}</small>`;
      this.panel = panel;
      this.language = en;
      this.chartRevision = -1;
      const redraw = () => {
        if (panel === this.panel) this.paint(name, en);
      };
      panel.onchange = (e) => {
        const field = e.target;
        if (!(field instanceof HTMLInputElement) || field.type !== 'checkbox') return;
        if (field.hasAttribute('data-live-explain')) {
          this.explain = field.checked;
          this.order = undefined;
        }
        if (field.hasAttribute('data-live-feed')) this.broadcast = field.checked;
        if (field.hasAttribute('data-live-slow')) this.slow = field.checked;
        redraw();
      };
      panel.ontoggle = redraw;
      panel.querySelector<HTMLDetailsElement>('[data-live-goals]')!.ontoggle = redraw;
      panel.querySelector<HTMLDetailsElement>('[data-live-graph]')!.ontoggle = redraw;
    }
    if (this.panel.parentElement !== host) host.replaceChildren(this.panel);
    this.paint(name, en);
  }
  private paint(name: (army: A) => string, en: boolean) {
    const panel = this.panel!;
    const pace = this.speed(this.inputSpeed);
    panel.querySelector('.live-pace')!.textContent = pace !== this.inputSpeed ? '1×' : '';
    const recent = this.news[0];
    panel.querySelector('.live-current')!.textContent = this.broadcast && recent ? describe(recent, name, en) : '';
    if (!panel.open) return;
    const decision = panel.querySelector<HTMLElement>('.live-decision')!;
    decision.hidden = !this.explain;
    const order = this.order;
    decision.textContent = !this.explain
      ? ''
      : order
        ? `R${order.round} · ${name(order.army)}${at(order.at)} — ${decisionText(order.decision, en)}`
        : en
          ? 'Waiting for the next CPU decision…'
          : '次のCPU判断を待っています…';
    if (panel.querySelector<HTMLDetailsElement>('[data-live-goals]')!.open && this.goals) {
      panel.querySelector<HTMLElement>('.live-goals')!.innerHTML = this.goals.render(this.armies, name, en);
    }
    const feed = panel.querySelector<HTMLElement>('.live-feed')!;
    feed.hidden = !this.broadcast;
    feed.replaceChildren(
      ...(this.broadcast ? this.news : []).map((event) => {
        const item = document.createElement('li');
        item.textContent = describe(event, name, en);
        return item;
      }),
    );
    if (!panel.querySelector<HTMLDetailsElement>('[data-live-graph]')!.open || this.chartRevision === this.index) return;
    const graph = panel.querySelector<HTMLElement>('.live-chart')!;
    if (graph.querySelector('.post-trend')) updateStrengthChart(graph, this.samples);
    else {
      const note = this.partial ? (en ? 'From resume' : '再開時点から') : en ? 'Live' : '観戦中';
      graph.innerHTML = `<small>${note} · ${en ? 'Up to 65 points' : '直近65点まで'}</small>` + strengthChart(this.samples, (a) => escapeHtml(name(a)), en, true);
      bindChart(graph);
    }
    this.chartRevision = this.index;
  }
}
