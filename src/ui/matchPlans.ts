import { missionList } from './commander';
import { prunePlans, type ArmyPlanRecord, type PlanBoard } from '../game/planRecord';
import { ArmyNotes } from './armyOrganizer';
import type { ArmyOrganizer } from './armyOrganizerView';
import { ArmyPlans, type PlanEditor } from './fieldPlanView';

/** Only the durable fields cross a save boundary. Selection, planning tools and
 * guessed positions are always rebuilt against the current army's observation. */
export class MatchPlans {
  constructor(
    private planner: PlanEditor,
    private organizer: ArmyOrganizer,
  ) {}

  targets(match: object, army: string) {
    const p = this.planner.matches.get(match)?.get(army);
    return [...(p?.ink.pins.map((pin) => [pin.at]) ?? []), ...(p?.goals.goals.flatMap((g) => (g.at && !g.done ? [[g.at]] : [])) ?? []), ...(p?.ink.routes ?? [])].filter(
      (line) => line.length,
    );
  }
  save(match: object, state: PlanBoard): ArmyPlanRecord[] {
    const drawings = this.planner.matches.get(match);
    const rosters = this.organizer.matches.get(match);
    if (!drawings && !rosters) return [];
    const armies = new Set([...(drawings?.keys() ?? []), ...(rosters?.keys() ?? [])]);
    const records = Array.from(armies, (army): ArmyPlanRecord => {
      const missions = missionList(match, army).map(({ path, mission, group }) => ({ path, mission, ...(group ? { group } : {}) }));
      const p = drawings?.get(army);
      const n = rosters?.get(army);
      return {
        army,
        ...(missions.length ? { missions } : {}),
        ...(p?.goals.goals.length ? { goals: p.goals.goals.map(({ title, done, at }) => ({ title, done, ...(at ? { at } : {}) })) } : {}),
        ...(n?.favorites.size ? { favorites: [...n.favorites] } : {}),
        ...(n?.queue.length ? { queue: n.queue } : {}),
        pins: p?.ink.pins ?? [],
        routes: p?.ink.routes ?? [],
        hidden: p?.hidden ?? false,
        names: [...(n?.names ?? [])],
        destinations: [...(p?.march.destinations ?? [])],
        groups: n?.groups.list ?? [],
      };
    });
    return structuredClone(prunePlans(records, state));
  }

  restore(match: object, plans?: ArmyPlanRecord[]) {
    if (!plans?.length) return;
    const drawings = new Map<string, ArmyPlans>();
    const rosters = new Map<string, ArmyNotes>();
    for (const row of structuredClone(plans)) {
      const tasks = missionList(match, row.army);
      tasks.splice(0, tasks.length, ...(row.missions ?? []).map((m) => ({ ...m, report: '' })));
      const p = new ArmyPlans();
      const n = new ArmyNotes();
      p.ink = { pins: row.pins, routes: row.routes };
      for (const goal of row.goals ?? []) p.goals.goals.push(goal);
      for (const id of row.favorites ?? []) n.favorites.add(id);
      for (const request of row.queue ?? []) n.queue.push(request);
      p.hidden = row.hidden;
      p.march.restore(row.destinations);
      for (const [id, name] of row.names) n.names.set(id, name);
      n.groups.list.push(...row.groups);
      drawings.set(row.army, p);
      rosters.set(row.army, n);
    }
    this.planner.matches.set(match, drawings);
    this.organizer.matches.set(match, rosters);
  }
}
