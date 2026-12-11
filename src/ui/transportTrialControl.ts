import { transportTrials, type TransportTrial } from '../game/types';
import { getLocale } from './locale';

const labels: Record<TransportTrial, readonly [string, string]> = {
  'coastal-beaches-v1': ['輸送艦の乗降を港・砂浜に限定', 'Landing ships board and deploy at ports and beaches'],
  'helicopter-slots-v1': ['輸送ヘリを2枠にする', 'Two slots for transport helicopters'],
  'carrier-repair-v1': ['自軍港の空母で艦載機を修理', 'Repair embarked aircraft at friendly ports'],
  'cargo-damage-v1': ['被弾の半分を搭載部隊にも適用', 'Carry half the damage through to passengers'],
};
const details: Record<TransportTrial, readonly [string, string]> = {
  'coastal-beaches-v1': [
    '海に面した平原が砂浜になります。港にいる輸送艦からは隣の陸地にも降りられます。',
    'Coastal plains become beaches. A ship in port can also deploy to adjacent land.',
  ],
  'helicopter-slots-v1': ['輸送ヘリで歩兵系の部隊を2部隊まで運べます。', 'A transport helicopter can carry up to two infantry units.'],
  'carrier-repair-v1': [
    '手番開始時に自軍港の空母にいる航空機を、軍資金で各10 HPまで修理します。',
    'At turn start, pay for up to 10 HP of repairs per aircraft aboard a carrier in a friendly port.',
  ],
  'cargo-damage-v1': [
    '輸送役が戦闘で受けたダメージの半分（端数切り上げ）が各搭載部隊に及びます。',
    'Each passenger takes half the combat damage dealt to its transport, rounded up.',
  ],
};

export function renderTransportTrialControl(id: 'briefing-transport-trial' | 'four-transport-trial', selected?: TransportTrial): string {
  const english = getLocale() === 'en';
  const label = english ? 'Transport trial' : '輸送の試験規則';
  const normal = english ? 'Standard rules' : '標準規則';
  const choices = transportTrials.map((trial) => `<option value="${trial}" ${selected === trial ? 'selected' : ''}>${labels[trial][english ? 1 : 0]}</option>`).join('');
  const hint = selected ? `<small id="${id}-hint">${details[selected][english ? 1 : 0]}</small>` : '';
  return `<label>${label}<select id="${id}"${hint ? ` aria-describedby="${id}-hint"` : ''}><option value="">${normal}</option>${choices}</select></label>${hint}`;
}
