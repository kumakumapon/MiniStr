import { applyFourArmyCommand, observeFourArmy, type FourArmyState, type FourArmyCommand } from '../src/game/fourArmyEngine';
import { samePosition } from '../src/game/terrain';
import { optionsFor } from './cpu-support';

export type Opportunity = { step: number; state: FourArmyState; actor: FourArmyCommand['actor']; applied: FourArmyCommand };
type Option = ReturnType<typeof optionsFor>[number];

export function strike({ state, actor }: Opportunity, option: Option) {
  if (option.move) {
    const moved = applyFourArmyCommand(state, { actor, ...option.move });
    if (!moved.ok) return;
    const at = moved.value.units.find((u) => u.id === option.unitId)?.position;
    if (!at || !samePosition(at, option.move.destination)) return;
    state = moved.value;
  }
  const shot = applyFourArmyCommand(state, { actor, ...option.attack });
  if (shot.ok) return shot.value;
}

// Each branch starts at the actual decision. Enemy identity is retrospective.
// Rebuild the helper's observation after the first shot before considering a second.
export function intercept(frames: Opportunity[], unitId: string, targetId: string) {
  let seen = 0,
    options = 0;
  const actual: number[] = [];
  let best: { step: number; hp: number; helpers: Option[] } | undefined;
  function choices(frame: Opportunity) {
    const o = observeFourArmy(frame.state, frame.actor);
    if (!o.ok || !o.value.units.some((u) => u.id === targetId)) return;
    return optionsFor({ ...frame, observation: o.value, ranked: [] }, { unitId }, targetId);
  }
  function examine(frame: Opportunity, helpers: Option[]) {
    const next = strike(frame, helpers.at(-1)!);
    if (!next || !next.units.some((u) => u.id === unitId)) return;
    const hp = next.units.find((u) => u.id === targetId)?.hp ?? 0;
    if (!best || hp < best.hp || (hp === best.hp && helpers.length < best.helpers.length)) best = { step: frame.step, hp, helpers };
    return hp > 0 ? next : undefined;
  }
  for (const frame of frames) {
    const c = frame.applied;
    if (c.type === 'attack' && c.unitId !== unitId && c.targetId === targetId) actual.push(frame.step);
    const candidates = choices(frame);
    if (!candidates) continue;
    seen++;
    options += candidates.length;
    if (best?.hp === 0 && best.helpers.length === 1) continue;
    for (const first of candidates) {
      const next = examine(frame, [first]);
      if (!next || best?.hp === 0) continue;
      const secondFrame = { ...frame, state: next };
      for (const second of choices(secondFrame) ?? []) {
        if (second.unitId === first.unitId) continue;
        examine(secondFrame, [first, second]);
        if (best?.hp === 0) break;
      }
    }
  }
  const reason = !frames.length ? 'no-turn' : !seen ? 'unseen' : !options ? 'no-shot' : !best ? 'rejected' : best.hp === 0 ? 'kill' : 'damage';
  return { frames: frames.length, seen, options, actual, best, reason };
}
