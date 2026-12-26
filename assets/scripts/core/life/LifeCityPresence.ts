/**
 * LifeCityPresence — 誰不會出現在玩家的城（純邏輯，不 import cc）
 *
 * 別國諸侯與麾下（未滅亡勢力的名冊；名冊還沒掛上時退回 rival-rosters.json）＋我方大牢裡的俘虜。
 * 勢力滅亡後，它的人視為在野，可以上街。
 */
import type { RivalWorld } from '../systems/RivalNations';

export type RivalRosterTable = Readonly<Record<string, { readonly generals: readonly string[] }>>;

export function cityOutsiderIds(world: RivalWorld, table: RivalRosterTable, held: Iterable<string>): Set<string> {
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
    return out;
}
