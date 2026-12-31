import { TacticalPuzzle, isUnloading } from '../game/tacticalPuzzles';
import { englishUnitNames, japaneseUnitNames } from './unitNameText';
import type { UnitKind } from '../game/types';
export function unloadLabel(kind: UnitKind, en: boolean) {
  if (kind === 'carrier') return en ? 'Launch' : '発艦';
  if (kind === 'transportHelicopter') return en ? 'Drop off' : '降機';
  return en ? 'Land' : '上陸';
}
type Puzzle = TacticalPuzzle['puzzle'];
export const lines: Record<Puzzle['id'], [string, string, ...([string, number, number] | null)[]]> = {
  aircover: [
    '駆逐艦で海上封鎖を解き、爆撃機は砂浜の北へ。輸送艦の接岸場所を空けて戦車を倒します。',
    'Clear the blockade with the destroyer. Bomb the tank from the north to leave the berth free for the landing ship.',
    ['escort', 4, 1],
    ['wing', 5, 0],
    ['wing', 5, 1],
    ['ship', 4, 1],
    ['ship', 5, 1],
  ],
  scramble: [
    '遠距離の艦砲射撃を敵艦に使います。発艦した戦闘機は次の手番まで動けないので、爆撃機の西隣へ直接出します。',
    'Shell the ship from afar. Launch the fighter just west of the bomber so it can attack next turn without spending another order to move.',
    ['guns', 2, 1],
    ['deck', 3, 1],
    ['deck', 4, 1],
    null,
    ['jet', 5, 1],
  ],
  airfield: [
    '戦闘ヘリで守備隊を倒し、輸送ヘリから空港へ直接降ろします。降機直後は行動済みなので残り2手番を占領に充てます。',
    'Clear the defenders with the attack helicopter. Drop infantry directly onto the airport. They cannot act until next turn, leaving two turns to capture it.',
    ['wing', 4, 2],
    ['wing', 4, 1],
    ['lift', 3, 1],
    ['lift', 4, 1],
    null,
    ['foot', 4, 1],
    null,
    ['foot', 4, 1],
  ],
  harbor: [
    '初手番に歩兵を砂浜、爆撃機を港の西に出します。次の手番で戦車を撃破し、歩兵を南へ進めて占領を開始します。',
    'Land infantry on the beach and launch the bomber west of the port on turn one. Bomb the tank next turn, then march south and begin capture.',
    ['ship', 4, 1],
    ['ship', 5, 1],
    ['deck', 3, 2],
    ['deck', 4, 2],
    null,
    ['wing', 5, 2],
    ['foot', 5, 2],
    ['foot', 5, 2],
    null,
    ['foot', 5, 2],
  ],
  crossfire: ['戦車は隣接攻撃専用。遠い歩兵を砲兵に任せます。', 'Leave the distant infantry to the gun so the tank can hit its adjacent target.', ['guns', 3, 0], ['armor', 4, 1]],
  landing: ['先に航路を開けると輸送艦が砂浜に届きます。', 'Clear the channel before moving the ship into landing range.', ['escort', 4, 1], ['ship', 4, 1], ['ship', 5, 1]],
  factory: [
    '占領は2回必要なので初手番で開始します。',
    'Start capturing on turn one to allow two captures.',
    ['guns', 3, 1],
    ['rifles', 4, 1],
    ['rifles', 4, 1],
    null,
    ['rifles', 4, 1],
  ],
  relief: ['進路をふさぐ敵を倒すと歩兵の移動力が足ります。', 'Remove the blocker to avoid a costly detour.', ['tank', 2, 1], ['scout', 4, 1]],
  supply: ['補給車を隣接させたまま手番を進めると燃料が戻ります。', 'Keep the APC adjacent through upkeep to refuel.', ['supply', 1, 2], null, ['spear', 5, 1]],
  pincer: [
    '川を越えず、東は間接攻撃、西は移動後の直接攻撃を使います。',
    'Use indirect fire in the east and move then attack in the west.',
    ['right', 5, 1],
    ['left', 1, 1],
    ['left', 2, 1],
  ],
  range: ['目標は歩兵だけです。戦車への攻撃で唯一の手を消費しないようにします。', 'Save the only shot for the required infantry.', ['gun', 3, 1]],
  convoy: [
    '砲撃と補給準備を同じ手番に済ませ、次に戦車を通します。',
    'Clear the causeway while positioning the APC for upkeep.',
    ['gun', 3, 1],
    ['truck', 1, 2],
    null,
    ['armor', 5, 1],
  ],
  bridgehead: [
    '上陸直後は行動済みです。次の手番で移動と占領を続けます。',
    'Landing spends the action. Move and start capture on the next turn.',
    ['escort', 4, 1],
    ['ship', 4, 1],
    ['ship', 5, 1],
    null,
    ['marines', 5, 2],
    ['marines', 5, 2],
    null,
    ['marines', 5, 2],
  ],
  siege: [
    '戦車を近い敵に、砲兵を奥の敵に割り当て歩兵の直進路を開けます。',
    'Split fire between both blockers so the infantry can march straight through.',
    ['tank', 2, 1],
    ['guns', 3, 1],
    ['rifles', 4, 1],
    ['rifles', 4, 1],
    null,
    ['rifles', 4, 1],
  ],
  relay: [
    '1手番の移動力は3。2手番に分ければ5マス先まで届きます。',
    'Split the five tiles across two turns with three movement points each.',
    ['runner', 3, 0],
    null,
    ['runner', 5, 0],
  ],
  screen: [
    '戦車で西、砲兵で東の障害を除きます。歩兵は最後に西へ直進します。',
    'Clear the west with the tank and the east with artillery, then withdraw west.',
    ['armor', 2, 2],
    ['gun', 3, 2],
    ['evac', 1, 2],
  ],
  counter: [
    '先に移動してから隣接攻撃します。南北で1部隊ずつ仕留めます。',
    'Move into adjacent range before firing. Use one tank on each front.',
    ['north', 1, 0],
    ['north', 2, 0],
    ['south', 4, 3],
    ['south', 3, 3],
  ],
  breach: [
    '戦車は北隣、砲兵は3マス先を担当。迂回せずに突破できます。',
    'The tank covers the north tile and the gun fires three tiles to open a straight route.',
    ['gun', 2, 2],
    ['tank', 3, 2],
    ['foot', 4, 2],
  ],
};
export function puzzleSolution(p: Puzzle, en: boolean) {
  const [ja, english, ...steps] = lines[p.id];
  const sim = new TacticalPuzzle(p);
  const pos = (a: { x: number; y: number }) => '(' + (a.x + 1) + ', ' + (a.y + 1) + ')';
  const items = [];
  for (const step of steps) {
    if (!step) {
      if (!sim.endTurn()) return '';
      items.push(en ? 'End turn' : 'ターン終了');
      continue;
    }
    const [id, x, y] = step;
    const u = sim.state.units.find((u) => u.id === id);
    const choice = sim.choices(id).find((c) => c.position.x === x && c.position.y === y);
    if (!u?.position || !choice || !sim.act(id, { x, y })) return '';
    const action = isUnloading(choice.command)
      ? unloadLabel(u.kind, en)
      : { move: en ? 'Move' : '移動', attack: en ? 'Attack' : '攻撃', capture: en ? 'Capture' : '占領' }[choice.command.type];
    items.push((en ? englishUnitNames : japaneseUnitNames)[u.kind] + pos(u.position) + ' → ' + action + pos({ x, y }));
  }
  if (sim.outcome !== 'cleared') return '';
  return '<p>' + (en ? english : ja) + '</p><ol>' + items.map((i) => '<li>' + i + '</li>').join('') + '</ol>';
}
