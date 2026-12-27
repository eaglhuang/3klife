/**
 * MissionVolunteer — 本季哪些任務有人自告奮勇（純函式，不寫存檔）。
 *
 * 資格：心情 EAGER、可派、加權主屬性達門檻（門檻看任務定義 keyStats 權重最高那一項）。
 * 名額：每位武將、全體每季各有上限。名單由存檔種子＋季＋任務 id 推出，讀檔前後一致；
 * 本季已派出且派的人合格的任務算掉一個名額，不另外記欄位。
 */
import type { MissionBalance } from './MissionBalance';
import { isAgeBarred } from './MissionFitness';
import { deriveUnit } from './MissionRng';
import type { MissionDefinition, MissionGeneralFacts, MissionStatKey } from './MissionTypes';

export interface VolunteerMission {
    id: string;
    def: MissionDefinition;
    /** 本季已派出的執行者；尚未派出時省略 */
    dispatchedTo?: string;
}

export interface VolunteerInput {
    season: number;
    saveSeed: number;
    missions: readonly VolunteerMission[];
    /** 名冊事實；本季才派出的人不可帶「任務中」，否則名單會隨派遣重排 */
    generals: readonly MissionGeneralFacts[];
    eagerIds: ReadonlySet<string>;
    tuning: MissionBalance['volunteer'];
}

export function meetsVolunteerThreshold(def: MissionDefinition, general: MissionGeneralFacts, tuning: MissionBalance['volunteer']): boolean {
    const keys = def.requirement.keyStats;
    let primary: MissionStatKey | null = null;
    let total = 0;
    let sum = 0;
    for (const key of Object.keys(keys) as MissionStatKey[]) {
        const weight = Math.max(0, keys[key] ?? 0);
        if (primary === null || weight > (keys[primary] ?? 0)) primary = key;
        total += weight;
        sum += weight * (general.stats[key] ?? 0);
    }
    return primary !== null && total > 0 && sum / total >= tuning.thresholds[primary];
}

/** 回傳 任務 id → 自告奮勇的武將 id（只含尚未派出的任務） */
export function planVolunteers(input: VolunteerInput): Map<string, string> {
    const { season, saveSeed, tuning } = input;
    const byId = new Map(input.generals.map((g) => [g.id, g]));
    const count = new Map<string, number>();
    let used = 0;
    for (const m of input.missions) {
        if (!m.dispatchedTo) continue;
        const g = byId.get(m.dispatchedTo);
        if (!g || !input.eagerIds.has(g.id) || !meetsVolunteerThreshold(m.def, g, tuning)) continue;
        used += 1;
        count.set(g.id, (count.get(g.id) ?? 0) + 1);
    }
    const order = (missionId: string, purpose: string): number => deriveUnit(saveSeed, missionId, `volunteer:${season}:${purpose}`);
    const out = new Map<string, string>();
    const open = input.missions.filter((m) => !m.dispatchedTo).sort((a, b) => order(a.id, '') - order(b.id, '') || (a.id < b.id ? -1 : 1));
    for (const m of open) {
        if (used + out.size >= tuning.perSeason) break;
        const pick = input.generals
            .filter((g) => input.eagerIds.has(g.id) && g.block.length === 0 && !isAgeBarred(g, m.def.theme) && (count.get(g.id) ?? 0) < tuning.perGeneralPerSeason
                && meetsVolunteerThreshold(m.def, g, tuning))
            .sort((a, b) => order(m.id, a.id) - order(m.id, b.id) || (a.id < b.id ? -1 : 1))[0];
        if (!pick) continue;
        out.set(m.id, pick.id);
        count.set(pick.id, (count.get(pick.id) ?? 0) + 1);
    }
    return out;
}
