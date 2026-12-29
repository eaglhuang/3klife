// @spec-source → 騎術系統與馬廄規格書 §5（馬廄）、§6（物品庫存：馬匹實體）；PROG-2-11944
/**
 * HorseStable — 馬廄的名駒存檔（純資料，不依賴 cc）
 *
 * 目前只收名駒：收服成功就把 famous-horses.json 的 horse id 記進 `stable.famousHorseIds`（依收服順序）。
 * 規格的馬匹實體（等級、經驗、潛力）與庫存 API 尚未接，這裡只存 id，之後可擴欄位而不動既有鍵。
 * 存檔欄位 stable 空時不寫；舊檔缺值讀回空馬廄。
 */
import { getFamousHorse } from './FamousHorseEvents';
import type { FamousHorseData, FamousHorseDef } from './FamousHorseEvents';

export interface StableSave {
    /** 已收服的名駒 id，依收服順序，不重複 */
    famousHorseIds: string[];
}

export const EMPTY_STABLE: StableSave = { famousHorseIds: [] };

/** 讀檔正規化：非陣列／非字串丟棄，重複 id 只留第一次，回傳新物件（不改動輸入）。 */
export function normalizeStableSave(raw: unknown): StableSave {
    const src = (raw && typeof raw === 'object') ? (raw as { famousHorseIds?: unknown }).famousHorseIds : undefined;
    if (!Array.isArray(src)) return { famousHorseIds: [] };
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const v of src) {
        if (typeof v !== 'string' || v.length === 0 || seen.has(v)) continue;
        seen.add(v);
        ids.push(v);
    }
    return { famousHorseIds: ids };
}

export function isEmptyStable(s: StableSave): boolean {
    return s.famousHorseIds.length === 0;
}

/** 收服結果原因：ok 新收進；already_owned 已擁有；not_found 資料表沒有此馬 */
export type CaptureFamousHorseReason = 'ok' | 'already_owned' | 'not_found';

export type AddFamousHorseResult =
    | { ok: true; save: StableSave }
    | { ok: false; reason: 'already_owned' | 'unknown_horse' };

/** 收進馬廄：已擁有回 already_owned；horseId 不在名駒資料表回 unknown_horse。不改動輸入。 */
export function addFamousHorse(s: StableSave, horseId: string, data: FamousHorseData): AddFamousHorseResult {
    if (!getFamousHorse(data, horseId)) return { ok: false, reason: 'unknown_horse' };
    if (s.famousHorseIds.includes(horseId)) return { ok: false, reason: 'already_owned' };
    return { ok: true, save: { famousHorseIds: [...s.famousHorseIds, horseId] } };
}

/** 已擁有的名駒 id 集合，供事件判定跳過已擁有的馬。 */
export function ownedFamousHorseIds(s: StableSave): Set<string> {
    return new Set(s.famousHorseIds);
}

/** 馬廄列表：依收服順序列出名駒定義；資料表沒有的 id 直接略過。 */
export function stableFamousHorses(s: StableSave, data: FamousHorseData): FamousHorseDef[] {
    const out: FamousHorseDef[] = [];
    for (const id of s.famousHorseIds) {
        const h = getFamousHorse(data, id);
        if (h) out.push(h);
    }
    return out;
}
