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

  save(match: object, state: PlanBoard): ArmyPlanRecord[] {
    const drawings = this.planner.matches.get(match);
    const rosters = this.organizer.matches.get(match);
    if (!drawings && !rosters) return [];
    const armies = new Set([...(drawings?.keys() ?? []), ...(rosters?.keys() ?? [])]);
    const records = Array.from(armies, (army): ArmyPlanRecord => {
      const p = drawings?.get(army);
      const n = rosters?.get(army);
      return {
        army,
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
      const p = new ArmyPlans();
      const n = new ArmyNotes();
      p.ink = { pins: row.pins, routes: row.routes };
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
