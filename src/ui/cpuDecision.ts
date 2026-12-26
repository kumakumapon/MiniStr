import type { GameCommand } from '../game/session';
import type { FourArmyCommand } from '../game/fourArmyEngine';
import type { Unit, UnitKind } from '../game/types';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';

const actions = {
  move: ['移動', 'Move'],
  attack: ['攻撃', 'Attack'],
  capture: ['占領', 'Capture'],
  produce: ['生産', 'Produce'],
  wait: ['待機', 'Wait'],
  evacuate: ['撤退', 'Evacuate'],
  logistics: ['補給指定', 'Supply orders'],
  bridge: ['架橋', 'Build bridge'],
  destroyBridge: ['橋を破壊', 'Demolish bridge'],
  fortify: ['陣地構築', 'Fortify'],
  recon: ['偵察', 'Recon'],
  ambush: ['待ち伏せ', 'Ambush'],
  dive: ['潜航', 'Dive'],
  merge: ['合流', 'Merge'],
  embark: ['搭載', 'Load'],
  embarkCargo: ['搭載', 'Load'],
  disembark: ['降車・上陸', 'Unload'],
  deployCargo: ['展開', 'Deploy'],
  endTurn: ['ターン終了', 'End turn'],
} as const;
type Action = keyof typeof actions;
const transport = ['move', 'wait', 'embark', 'embarkCargo', 'disembark', 'deployCargo'] as const;
type Entry = readonly [readonly Action[], string, string];

// Keys are emitted by the planning rules, independently of language. Never render worker text.
const rules = {
  logistics: [['logistics'], '残燃料と弾薬に合わせて補給を調整', 'Adjust supply priorities to fuel and ammo levels'],
  'secured-victory': [['endTurn'], '手番を終えれば勝利が確定', 'Ending the turn secures victory'],
  'hold-relief': [['move'], '防衛地点の守備を交代', 'Rotate defenders at a hold objective'],
  capture: [['capture'], '目の前の拠点の確保を優先', 'Prioritize taking the occupied site'],
  'carrier-recovery': [transport, '損傷機を空母で回収・修理', 'Recover damaged aircraft for carrier repairs'],
  recon: [['recon'], '未確認の地点を索敵', 'Scout an unobserved area'],
  'deployment-step': [['move'], '展開後に評価の高い隣接マスへ', 'Improve position after unloading'],
  'mission-exit': [['move', 'evacuate'], '撤退経路の確保を優先', 'Prioritize the evacuation route'],
  bridge: [['move', 'bridge'], '橋で進路を短縮', 'Shorten the route with a bridge'],
  'clear-bridge': [['move'], '橋への進路を空ける', 'Clear access to a crossing'],
  evacuation: [['move', 'wait', 'evacuate'], '護衛・撤退対象の安全を優先', 'Prioritize safe evacuation'],
  'vacate-property': [['move'], '占領部隊に拠点を譲る', 'Make room for a capturing unit'],
  'clear-capture-lane': [['move'], '占領部隊の進路を空ける', 'Clear a capture route'],
  attack: [['attack'], '占領阻止・撃破の見込みと反撃を考慮', 'Weigh capture interruption, kills and counterfire'],
  strike: [['move', 'wait'], '移動後の攻撃機会と危険を比較', 'Weigh a follow-up attack against risk'],
  tactical: [['ambush', 'dive', 'produce'], '敵の動きに備えて迎撃・海戦を優先', 'Prepare for interception or naval action'],
  demolition: [['destroyBridge'], '敵の渡河を妨げる', 'Block an enemy crossing'],
  engineering: [['fortify'], '工兵で守備を強化', 'Strengthen defenses with engineers'],
  merge: [['merge'], '損傷した同種の部隊をまとめる', 'Combine damaged units of the same type'],
  'supply-rendezvous': [['move', 'wait'], '補給車と補給が必要な部隊を合流させる', 'Bring low-supply units and their supplier together'],
  'naval-lane': [['move'], '補給に戻る艦のために港を空ける', 'Clear the port for returning ships'],
  carrier: [transport, '空母と艦載機の運用を優先', 'Prioritize carrier operations'],
  airlift: [transport, '空輸で地上部隊を運ぶ', 'Transport ground units by air'],
  'peninsula-landing': [transport, '半島への上陸を優先', 'Prioritize the peninsula landing'],
  transport: [transport, '輸送部隊で目標への移動を支援', 'Use transport to reach the objective'],
  production: [['produce'], '資金と部隊編成に合わせて増援を選択', 'Choose reinforcements for the budget and force mix'],
  movement: [['move', 'wait'], '目標に向けて部隊の位置を調整', 'Choose a position for the current objective'],
  'no-action': [['endTurn'], '次の命令候補が見つからない', 'No further order selected'],
} as const satisfies Record<string, Entry>;

const factors = {
  distance: [['move'], '目標までの距離', 'Goal distance'],
  property: [['move'], '占領機会', 'Capture opportunity'],
  'capital-route': [['move'], '司令部への進路', 'HQ approach'],
  'approach-and-defense': [['move'], '進軍・防衛', 'Advance and defense'],
  transport: [['move'], '輸送経路', 'Transport route'],
  objective: [['move'], '作戦目標', 'Objective'],
  'risk-and-recovery': [['move'], '被弾リスク・回復', 'Risk and recovery'],
  'strike-opportunity': [['move'], '移動後の攻撃', 'Follow-up attack'],
  alliance: [['move'], '同盟軍との連携', 'Ally coordination'],
  'capture-risk': [['move'], '占領中断リスク', 'Capture risk'],
  guard: [['move'], '守備位置の維持', 'Guard duty'],
  'deployment-step': [['move'], '展開後の前進・退避', 'Post-landing advance or retreat'],
  damage: [['attack'], '予想損害額', 'Expected damage value'],
  'counter-risk': [['attack'], '反撃リスク', 'Counterfire risk'],
  'target-priority': [['attack'], '標的の優先度', 'Target priority'],
  'unit-cost-and-role': [['produce'], '価格・役割', 'Cost and role'],
  'counter-production': [['produce'], '敵編成への対抗', 'Counter enemy units'],
  ferry: [['produce'], '輸送力', 'Transport capacity'],
  'island-factory': [['produce'], '島の工場', 'Island factory'],
  reinforcements: [['produce'], '増援の必要性', 'Reinforcement need'],
  'unseen-factory': [['produce'], '未確認の施設', 'Unobserved site'],
  capture: [['capture'], '占領機会', 'Capture opportunity'],
  capital: [['capture'], '司令部', 'HQ'],
  city: [['capture'], '都市', 'City'],
  airport: [['capture'], '空港', 'Airport'],
  factory: [['capture'], '工場', 'Factory'],
  port: [['capture'], '港湾', 'Port'],
  supplyDepot: [['capture'], '補給所', 'Supply depot'],
  wait: [['wait'], '現位置の維持', 'Hold position'],
  repair: [['wait'], '施設で修理', 'Facility repair'],
  'capital-guard': [['wait'], '司令部の守備', 'HQ guard'],
  'supply-rendezvous': [['wait'], '補給地点を維持', 'Hold supply position'],
  'carrier-recovery': [transport, '損傷機の回収', 'Aircraft recovery'],
  carrier: [transport, '空母の運用', 'Carrier operations'],
  fortify: [['fortify'], '防御強化', 'Stronger cover'],
  ambush: [['ambush'], '迎撃準備', 'Prepare interception'],
  dive: [['dive'], '敵艦の接近', 'Nearby enemy ship'],
  recon: [['recon'], '未確認地点の索敵', 'Scout unseen area'],
  logistics: [['logistics'], '補給優先度', 'Supply priority'],
  bridge: [['bridge'], '渡河支援', 'Crossing support'],
  embark: [['embark'], '輸送の必要性', 'Transport need'],
  embarkCargo: [['embarkCargo'], '輸送の必要性', 'Transport need'],
  disembark: [['disembark'], '上陸地点の評価', 'Landing position'],
  deployCargo: [['deployCargo'], '展開地点の評価', 'Deployment position'],
} as const satisfies Record<string, Entry>;

export type CpuDecision = { action: Action; kind?: UnitKind } & ({ rule: keyof typeof rules } | { score: number; factors: [keyof typeof factors, number][] });
const known = <T extends object>(table: T, key: unknown): key is keyof T => typeof key === 'string' && Object.hasOwn(table, key);
const allowed = (entry: Entry, action: Action) => entry[0].includes(action);
const numeric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e9;

/** Trust the validated command, never a name, ID or sentence supplied by the diagnostic channel. */
export function readCpuDecision(
  value: unknown,
  command: GameCommand | FourArmyCommand,
  units: readonly Pick<Unit, 'id' | 'kind'>[],
  original: unknown = command,
): CpuDecision | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const trace = value as Record<string, unknown>;
  const action = command.type;
  if (!known(actions, action)) return;
  try {
    if (trace.selected !== JSON.stringify(original)) return;
  } catch {
    return;
  }
  const id = 'unitId' in command ? command.unitId : 'transportId' in command ? command.transportId : undefined;
  const kind = command.type === 'produce' ? command.kind : units.find((unit) => unit.id === id)?.kind;
  const detail = { action, kind };
  if (known(rules, trace.rule) && Object.keys(trace).length === 2 && allowed(rules[trace.rule], action)) {
    if ('actor' in command && trace.rule !== 'no-action') return;
    return { ...detail, rule: trace.rule };
  }
  if (!('actor' in command) || Object.keys(trace).length !== 3 || !numeric(trace.score) || !Array.isArray(trace.factors) || trace.factors.length < 1 || trace.factors.length > 2)
    return;
  const selected: [keyof typeof factors, number][] = [];
  for (const row of trace.factors) {
    if (!Array.isArray(row) || row.length !== 2 || !known(factors, row[0]) || !allowed(factors[row[0]], action) || !numeric(row[1])) return;
    selected.push([row[0], row[1]]);
  }
  return { ...detail, score: trace.score, factors: selected };
}

const amount = (score: number) => Math.round(score * 10) / 10;
export function decisionText(decision: CpuDecision, en: boolean): string {
  const locale = en ? 1 : 0;
  const names = en ? englishUnitNames : japaneseUnitNames;
  const title = [decision.kind && names[decision.kind], actions[decision.action][locale]].filter(Boolean).join(' · ');
  if ('rule' in decision) return title + ' · ' + rules[decision.rule][locale + 1];
  const reasons = decision.factors.map(([key, value]) => factors[key][locale + 1] + ' ' + (value > 0 ? '+' : '') + amount(value)).join(en ? ', ' : '、');
  return title + ' · ' + (en ? `Score ${amount(decision.score)} (${reasons})` : `評価 ${amount(decision.score)}（${reasons}）`);
}
