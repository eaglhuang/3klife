/**
 * TreatyPanelModel — 盟約畫面的純邏輯（不依賴 cc）。
 *
 * - 盟約畫面只透過 TreatyPort 取資料與送出動作；port 由結盟模組合一後的介面實作
 *   （#3793 取代 RivalNations.proposeAlliance）。本檔不 import RivalNations，也不改它。
 * - buildTreatyPanelModel 把 port 給的勢力清單轉成列資料：狀態、條款、剩餘期限、可否提議／解除。
 * - 文字一律給 i18n 鍵與參數，不寫死中文；畫面不出現「AI」「系統」字樣。
 *
 * Unity 對照：相當於 ViewModel（Presenter 先整理好資料），View 只負責排版與綁按鈕。
 */

/** 結盟模組對外的唯讀勢力資料（合一後由模組提供）。 */
export interface TreatyNationView {
    readonly id: string;
    readonly name: string;
    readonly allied: boolean;
    readonly atWar: boolean;
    readonly relation: number;
    /** 結盟剩餘季數；模組沒有期限機制時省略，畫面顯示「無期限」 */
    readonly remainingSeasons?: number;
    /** 是否為可結盟的勢力（霸主型、盜賊型不結盟） */
    readonly canAlly: boolean;
    /** 模組是否已提供解除結盟；未提供（省略或 false）時解除鍵停用 */
    readonly dissolvable?: boolean;
}

export interface TreatyActionResult {
    readonly ok: boolean;
    readonly message: string;
}

/** 盟約畫面需要的全部介面；由結盟模組實作。 */
export interface TreatyPort {
    listNations(): readonly TreatyNationView[];
    proposeAlliance(id: string): TreatyActionResult;
    dissolveAlliance(id: string): TreatyActionResult;
}

export type TreatyStatus = 'allied' | 'neutral' | 'war' | 'refuses';

export interface TreatyRow {
    readonly id: string;
    readonly name: string;
    readonly status: TreatyStatus;
    /** 條款的 i18n 鍵（依序顯示） */
    readonly clauseKeys: readonly string[];
    /** 剩餘期限：`treaty.term.none` 或 `treaty.term.seasons`（參數為季數） */
    readonly termKey: string;
    readonly termArgs: readonly string[];
    readonly canPropose: boolean;
    readonly canDissolve: boolean;
}

export interface TreatyPanelModel {
    readonly rows: readonly TreatyRow[];
    readonly alliedCount: number;
}

/** 與他國結盟後，通商價打 8 折（RivalTrade：結盟國付出打 8 折）。 */
export const TREATY_CLAUSE_KEYS = Object.freeze({
    tradeDiscount: 'treaty.clause.trade_discount',
});

export const TREATY_TERM_NONE_KEY = 'treaty.term.none';
export const TREATY_TERM_SEASONS_KEY = 'treaty.term.seasons';

function statusOf(nation: TreatyNationView): TreatyStatus {
    if (nation.allied) return 'allied';
    if (nation.atWar) return 'war';
    if (!nation.canAlly) return 'refuses';
    return 'neutral';
}

function rowOf(nation: TreatyNationView): TreatyRow {
    const status = statusOf(nation);
    const allied = status === 'allied';
    const hasTerm = allied && nation.remainingSeasons !== undefined;
    return {
        id: nation.id,
        name: nation.name,
        status,
        clauseKeys: allied ? [TREATY_CLAUSE_KEYS.tradeDiscount] : [],
        termKey: hasTerm ? TREATY_TERM_SEASONS_KEY : TREATY_TERM_NONE_KEY,
        termArgs: hasTerm ? [String(nation.remainingSeasons)] : [],
        canPropose: status === 'neutral',
        canDissolve: allied && nation.dissolvable === true,
    };
}

/** 依 port 目前資料組出盟約畫面的列；不改動 port。 */
export function buildTreatyPanelModel(port: TreatyPort): TreatyPanelModel {
    const rows = port.listNations().map(rowOf);
    return { rows, alliedCount: rows.filter((r) => r.status === 'allied').length };
}
