// @spec-source → 出征編制頁新版型（PROG-2-12459）
/**
 * DeployFormationWire — 出征編制頁新版的獨立開關與資料轉接（純 TS）。開關預設關，目前不接線、不碰 LobbyScene。
 * 只吃現有資料：武將 id／名字、兵種、出征帶兵數（SortieDeploy 的出征軍勢）、守方敵將名、sortiePredictText 的預判字。缺的不編。
 */
import type { DeployFormationInput, DeployMemberInput } from './DeployFormationModel';

export const DEPLOY_FORMATION_SWITCH = { enabled: false };

export interface DeployWireSources {
    /** 目前出戰主將；沒有就為 null */
    commander: { id: string; name: string } | null;
    /** 其他已編入的武將（參謀官、副官、出戰卡組等現有槽位，依顯示順序） */
    others: readonly { id: string; name: string; unitType?: string | null; troops?: number | null }[];
    commanderUnitType?: string | null;
    commanderTroops?: number | null;
    slotCount: number;
    enemyName: string | null;
    /** 天氣、戰局等現有情報行；沒有就空 */
    enemyLines?: readonly string[];
    /** sortiePredictText 之類的預判／建議字；沒有就 null */
    advice?: string | null;
    canSortie: boolean;
    bestAvailable: boolean;
}

export function deployFormationInputOf(src: DeployWireSources): DeployFormationInput {
    const members: DeployMemberInput[] = [];
    if (src.commander) members.push({ id: src.commander.id, name: src.commander.name, unitType: src.commanderUnitType ?? null, troops: src.commanderTroops ?? null, commander: true });
    for (const o of src.others) members.push({ id: o.id, name: o.name, unitType: o.unitType ?? null, troops: o.troops ?? null });
    return {
        commanderName: src.commander?.name ?? null,
        slotCount: src.slotCount,
        members,
        enemy: src.enemyName ? { name: src.enemyName, lines: src.enemyLines ?? [], advice: src.advice ?? null } : null,
        canSortie: src.canSortie,
        bestAvailable: src.bestAvailable,
    };
}
