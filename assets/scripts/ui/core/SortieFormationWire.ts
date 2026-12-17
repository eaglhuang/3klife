// 出征編制新頁（DeployFormation）的舊頁資料接線；開關預設關。
/**
 * SortieFormationWire — 出征編制新頁的資料組裝（純 TS，不依賴 cc）。
 * 只吃舊頁已算好的現有資料：主將、參謀官、副官、敵將名、預判字、可否出征、是否有一鍵最佳。
 * 缺的不編：沒有兵力就不寫兵力（舊頁目前沒有逐將兵力來源，先留空）。
 */
import { deployFormationInputOf, type DeployWireSources } from '../coreux/DeployFormationWire';
import type { DeployFormationInput } from '../coreux/DeployFormationModel';

export interface SortieFormationSnapshot {
    commander: { id: string; name: string } | null;
    /** 出征兵力上限（computeSortiePoolMax，與舊編制頁同一份）；沒有出征資料就 null */
    commanderTroops: number | null;
    strategist: { id: string; name: string } | null;
    deputy: { id: string; name: string } | null;
    enemyName: string | null;
    /** sortiePredictText 或首戰教學文案；沒有就 null */
    advice: string | null;
    canSortie: boolean;
    bestAvailable: boolean;
    /** 固定格數（舊頁的參謀官＋副官＋主將三格；新頁依設計可擴） */
    slotCount: number;
}

/** 舊頁快照 → 新頁輸入（經 deployFormationInputOf 統一格式） */
export function sortieFormationInputOf(snap: SortieFormationSnapshot): DeployFormationInput {
    const others: DeployWireSources['others'] = [snap.strategist, snap.deputy]
        .filter((g): g is { id: string; name: string } => g !== null)
        .map((g) => ({ id: g.id, name: g.name }));
    return deployFormationInputOf({
        commander: snap.commander,
        commanderTroops: snap.commanderTroops,
        others,
        slotCount: snap.slotCount,
        enemyName: snap.enemyName,
        advice: snap.advice,
        canSortie: snap.canSortie,
        bestAvailable: snap.bestAvailable,
    });
}
