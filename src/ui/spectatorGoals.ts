import { isPropertyTerrainKind } from '../game/facilities';
import type { MatchState } from '../game/postMatch';
import type { Position, TerrainKind, UnitKind } from '../game/types';
import { unitStats } from '../game/units';
import type { CpuDecision } from './cpuDecision';
import { escapeHtml } from './escapeHtml';
import { terrainNames } from './labels';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';

export interface SpectatorOrder {
  type: string;
  unitId?: string;
  transportId?: string;
  targetId?: string;
  factory?: Position;
  destination?: Position;
}
type State<A extends string> = MatchState<A> & { eliminations?: readonly { army: A }[]; alive?: readonly A[] };
const roles = {
  capture: ['占領', 'Capture'],
  secured: ['確保済み', 'Secured'],
  attack: ['攻撃', 'Attack'],
  guard: ['防衛', 'Defend'],
  advance: ['進軍', 'Advance'],
  assault: ['司令部へ進軍', 'HQ approach'],
  defend: ['司令部の防衛', 'HQ defense'],
  strike: ['攻撃準備', 'Position for attack'],
  escort: ['護衛・撤退', 'Escort / withdraw'],
  supply: ['補給・修理', 'Resupply / repair'],
  carry: ['輸送', 'Transport'],
  deploy: ['展開', 'Deploy'],
  bridge: ['架橋', 'Bridge'],
  destroyBridge: ['橋を破壊', 'Demolish bridge'],
  hold: ['位置を維持', 'Hold position'],
};
type Goal = { role: keyof typeof roles; at?: Position; target?: UnitKind; site?: TerrainKind; inferred?: boolean };
const coords = (p?: Position) => (p ? ' (' + (p.x + 1) + ', ' + (p.y + 1) + ')' : '');

// Take only positive factors from the validated, selected command. Never infer a
// particular distant HQ from proximity alone, or query the planner a second time.
function intent(decision?: CpuDecision): Goal | undefined {
  if (!decision) return;
  const rule = 'rule' in decision ? decision.rule : undefined;
  const factor = 'factors' in decision ? decision.factors.find(([, value]) => value > 0)?.[0] : undefined;
  if (factor === 'capital-guard') return { role: 'defend' };
  if (factor === 'capital-route') return { role: 'assault' };
  if (rule === 'hold-relief' || factor === 'guard') return { role: 'guard' };
  if (rule === 'supply-rendezvous' || rule === 'carrier-recovery' || factor === 'repair' || factor === 'supply-rendezvous') return { role: 'supply' };
  if (rule === 'strike' || factor === 'strike-opportunity') return { role: 'strike' };
  if (rule === 'evacuation' || rule === 'mission-exit') return { role: 'escort' };
  if (rule === 'transport' || rule === 'airlift' || factor === 'transport') return { role: 'carry' };
}

type TurnStats = { round: number; attacks: number; damage: number; captures: number; counter: number };
/** Only the most recent observed turn for each army. Store no future orders or worker text. */
export class SpectatorGoals<A extends string> {
  private previous = new Map<A, TurnStats>();
  private turns = new Map<A, TurnStats & { byUnit: Map<string, Goal> }>();
  constructor(
    private state: State<A>,
    private allied: (army: A, other: A) => boolean,
  ) {}

  observe(after: State<A>, cmd: SpectatorOrder, army: A, round: number, decision?: CpuDecision) {
    const before = this.state;
    this.state = after;
    if (cmd.type === 'resume' || cmd.type === 'cancelReservation') return;
    let turn = this.turns.get(army);
    if (turn?.round !== round) {
      if (turn && round > turn.round) {
        const { round: old, attacks, damage, captures, counter } = turn;
        this.previous.set(army, { round: old, attacks, damage, captures, counter });
      } else this.previous.delete(army);
      turn = { round, byUnit: new Map(), attacks: 0, damage: 0, captures: 0, counter: 0 };
      this.turns.set(army, turn);
    }
    // Count committed actions even when a counter removes the attacker.
    const source = before.units.find((u) => u.id === cmd.unitId && u.owner === army);
    if (source && cmd.type === 'attack') {
      const target = before.units.find((u) => u.id === cmd.targetId);
      if (target) {
        turn.attacks++;
        turn.damage += Math.max(0, target.hp - (after.units.find((u) => u.id === target.id)?.hp ?? 0));
        turn.counter += Math.max(0, source.hp - (after.units.find((u) => u.id === source.id)?.hp ?? 0));
      }
    }
    if (source?.position && cmd.type === 'capture') {
      const { x, y } = source.position;
      if (before.board.terrain[y]![x]!.owner !== army && after.board.terrain[y]![x]!.owner === army) turn.captures++;
    }
    const orders = turn.byUnit;
    if (cmd.type === 'deployCargo' || cmd.type === 'disembark') {
      for (const cargo of before.units) {
        if (!cmd.transportId || cargo.embarkedIn !== cmd.transportId) continue;
        const at = after.units.find((u) => u.id === cargo.id)?.position;
        if (at) orders.set(cargo.id, { role: 'deploy', at });
      }
    }
    if (cmd.type === 'embark' || cmd.type === 'embarkCargo' || cmd.type === 'deployCargo' || cmd.type === 'disembark') {
      if (cmd.transportId) orders.set(cmd.transportId, { role: 'carry' });
      return;
    }
    const unit = after.units.find((u) => u.id === cmd.unitId && u.owner === army);
    const at = unit?.position;
    if (!unit || !at) return;
    const site = after.board.terrain[at.y]![at.x]!;
    const id = unit.id;
    if (cmd.type === 'capture') orders.set(id, { role: site.owner === army ? 'secured' : 'capture', at, site: site.kind });
    if (cmd.type === 'attack') {
      const target = before.units.find((u) => u.id === cmd.targetId);
      if (target?.position) orders.set(id, { role: 'attack', at: target.position, target: target.kind });
    }
    if (cmd.type === 'bridge' || cmd.type === 'destroyBridge') orders.set(id, { role: cmd.type, at: cmd.destination });
    if (cmd.type === 'fortify' || cmd.type === 'ambush') orders.set(id, { role: 'guard', at });
    if (cmd.type === 'wait' || cmd.type === 'move') {
      const reason = intent(decision);
      if (
        (!reason || reason.role === 'assault') &&
        cmd.type === 'move' &&
        isPropertyTerrainKind(site.kind) &&
        (!site.owner || !this.allied(army, site.owner)) &&
        unitStats[unit.kind].capturePower > 0
      )
        orders.set(id, { role: 'capture', site: site.kind, at, inferred: true });
      else if (reason) orders.set(id, reason);
      else if (cmd.type === 'move' || !orders.has(id)) orders.set(id, { role: cmd.type === 'move' ? 'advance' : 'hold' });
    }
  }

  render(armies: readonly A[], name: (a: A) => string, en: boolean) {
    const names = en ? englishUnitNames : japaneseUnitNames;
    const roster = new Map(this.state.units.map((u) => [u.id, u]));
    return armies
      .map((army) => {
        const turn = this.turns.get(army);
        const rows = new Map<string, string[]>();
        for (const [id, goal] of turn?.byUnit ?? []) {
          const unit = roster.get(id);
          if (!unit?.position || unit.hp <= 0 || unit.owner !== army) continue;
          const target = goal.site ? terrainNames[goal.site] : goal.target ? names[goal.target] : '';
          const label = [roles[goal.role][en ? 1 : 0], target].filter(Boolean).join(' · ') + coords(goal.at) + (goal.inferred ? (en ? ' (estimated)' : '（推定）') : '');
          const group = rows.get(label) ?? [];
          group.push(names[unit.kind] + coords(unit.position));
          rows.set(label, group);
        }
        const out = this.state.eliminations?.some((e) => e.army === army);
        const absent = this.state.alive && !this.state.alive.includes(army);
        const note = out ? (en ? 'Eliminated' : '脱落') : absent ? (en ? 'Not in play' : '未参入') : en ? 'Awaiting unit orders' : '部隊への命令待ち';
        const stats = (s: TurnStats) =>
          en
            ? `R${s.round} · Attacks ${s.attacks} · Dealt ${s.damage} HP · Counter loss ${s.counter} HP · Secured ${s.captures}`
            : `R${s.round} · 交戦${s.attacks}回 · 与ダメージ${s.damage} HP · 反撃被害${s.counter} HP · 確保${s.captures}件`;
        const prior = this.previous.get(army);
        const summary = turn && !out && !absent ? '<small>' + stats(turn) + '</small>' + (prior ? '<small>' + (en ? 'Previous ' : '前回 ') + stats(prior) + '</small>' : '') : '';
        const list = [...rows].map(([title, group]) => `<li><b>${escapeHtml(title)}</b><span>${escapeHtml(group.join(en ? ', ' : '、'))}</span></li>`).join('');
        return `<article><strong>${escapeHtml(name(army))}${turn ? ' · R' + turn.round : ''}</strong>${summary}${list && !absent && !out ? '<ul>' + list + '</ul>' : '<small>' + note + '</small>'}</article>`;
      })
      .join('');
  }
}
