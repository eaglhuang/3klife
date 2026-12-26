/**
 * LifeCityPresence — 誰不會出現在玩家的城（純邏輯，不 import cc）
 *
 * 別國諸侯與麾下（未滅亡勢力的名冊；名冊還沒掛上時退回 rival-rosters.json）、他們的親屬（life-city-kin.json）＋我方大牢裡的俘虜。
 * 勢力滅亡後，它的人視為在野，可以上街。
 */
import type { RivalWorld } from '../systems/RivalNations';

export type RivalRosterTable = Readonly<Record<string, { readonly generals: readonly string[] }>>;

export type CityKinTable = Readonly<Record<string, { readonly nation: string }>>;

export function cityOutsiderIds(world: RivalWorld, table: RivalRosterTable, held: Iterable<string>, kin: CityKinTable = {}): Set<string> {
    const out = new Set<string>(held);
    const known = new Set<string>();
    for (const nation of world.nations) {
        known.add(nation.id);
        if (nation.fallen) continue;
        const ids = nation.officerRoster?.officers.map((o) => o.generalId) ?? table[nation.id]?.generals ?? [];
        ids.forEach((id) => out.add(id));
    }
    for (const nationId of Object.keys(table)) {
        if (!known.has(nationId)) table[nationId].generals.forEach((id) => out.add(id));
    }
    const fallen = new Set(world.nations.filter((n) => n.fallen).map((n) => n.id));
    for (const id of Object.keys(kin)) {
        if (!fallen.has(kin[id].nation)) out.add(id);
    }
    return out;
}
