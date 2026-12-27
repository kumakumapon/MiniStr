import { validCallsign } from '../game/veteranIdentity';
import type { RosterUnit } from './armyOrganizer';

export const groupNameLength = 24;
interface UnitGroup {
  name: string;
  members: string[];
  last?: string;
}

/** Each ArmyNotes instance owns its groups. Only IDs and a navigation cursor live here. */
export class ArmyGroups {
  readonly list: UnitGroup[] = [];

  sync(units: readonly RosterUnit[]) {
    if (!this.list.length) return;
    const alive = new Set(units.map((u) => u.id));
    for (const group of this.list) {
      group.members = group.members.filter((id) => alive.has(id));
      if (group.last && !alive.has(group.last)) group.last = undefined;
    }
  }

  validate(index: number, name: string, size: number) {
    if (!validCallsign(name) || name.length > groupNameLength) return 'name';
    if (this.list.some((g, i) => i !== index && g.name.toLowerCase() === name.trim().toLowerCase())) return 'duplicate';
    if (!size) return 'empty';
  }

  save(index: number, name: string, selected: ReadonlySet<string>, units: readonly RosterUnit[]) {
    if (index !== this.list.length && !this.list[index]) return false;
    const members = units.filter((u) => selected.has(u.id)).map((u) => u.id);
    if (this.validate(index, name, members.length)) return false;
    this.list[index] = { name: name.trim(), members };
    return true;
  }

  visit(index: number, units: readonly RosterUnit[], member?: string) {
    const group = this.list[index];
    if (!group?.members.length) return;
    const last = group.last ? group.members.indexOf(group.last) : -1;
    const id = member ?? group.members[(last + 1) % group.members.length];
    if (!id || !group.members.includes(id)) return;
    const unit = units.find((u) => u.id === id);
    if (unit) {
      group.last = id;
      return unit;
    }
  }
}
