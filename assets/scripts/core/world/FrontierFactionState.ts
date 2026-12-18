/**
 * FrontierFactionState — 邊疆勢力的資料檢查與存檔欄位預留（純邏輯，不依賴 cc，可單元測試）。
 * 資料：resources/data/frontier-factions.provisional.json。
 * 存檔：預留 byTribe 欄位，未升存檔版（SAVE_VERSION_LATEST 不動）；讀到缺欄或壞值一律當空，不報錯。
 * 只留介面，不影響勢力勝負、數值或已有的邊疆事件。
 */

export interface FrontierTribeDef {
    name: string;
    provinces: string[];
    homeCities: string[];
}

export interface FrontierFactionData {
    tribes: Record<string, FrontierTribeDef>;
}

/** 每個部族預留的存檔欄位（季號；尚未使用） */
export interface FrontierTribeSave {
    lastEvalSeason?: number;
    cooldownUntilSeason?: number;
}

export interface FrontierFactionSave {
    byTribe: Record<string, FrontierTribeSave>;
}

function isFiniteNum(v: unknown): v is number {
    return typeof v === 'number' && Number.isFinite(v);
}

export function emptyFrontierFactionSave(): FrontierFactionSave {
    return { byTribe: {} };
}

/** 讀取存檔的邊疆勢力欄位；缺欄、非物件或壞值都當空，不丟例外。 */
export function readFrontierFactionSave(raw: unknown): FrontierFactionSave {
    const out = emptyFrontierFactionSave();
    if (!raw || typeof raw !== 'object') return out;
    const by = (raw as { byTribe?: unknown }).byTribe;
    if (!by || typeof by !== 'object') return out;
    for (const [id, v] of Object.entries(by as Record<string, unknown>)) {
        if (!v || typeof v !== 'object') continue;
        const r = v as Record<string, unknown>;
        const entry: FrontierTribeSave = {};
        if (isFiniteNum(r.lastEvalSeason)) entry.lastEvalSeason = r.lastEvalSeason;
        if (isFiniteNum(r.cooldownUntilSeason)) entry.cooldownUntilSeason = r.cooldownUntilSeason;
        out.byTribe[id] = entry;
    }
    return out;
}

/** 檢查資料：每個部族要有名字、至少一州，且州 id 都在 13 州之內。回傳錯誤訊息（空陣列＝通過）。 */
export function validateFrontierFactionData(data: FrontierFactionData, provinceIds: readonly string[]): string[] {
    const errs: string[] = [];
    const known = new Set(provinceIds);
    for (const [id, t] of Object.entries(data.tribes)) {
        if (!t.name) errs.push(`${id}: 缺 name`);
        if (t.provinces.length === 0) errs.push(`${id}: 沒有州`);
        for (const p of t.provinces) {
            if (!known.has(p)) errs.push(`${id}: 未知州 ${p}`);
        }
    }
    return errs;
}
