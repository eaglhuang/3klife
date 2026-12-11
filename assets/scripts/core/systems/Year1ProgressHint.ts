// @spec-source → 首年目標清單（PROG-2-10062）；新手缺口報告 1207 第 (1) 點；PROG-2-11021
/**
 * Year1ProgressHint — 首年進度提示與上鎖原因（純邏輯，不依賴 cc）
 *
 * 職責：從既有的首年目標視圖（buildYear1GoalsView 的結果）算出大廳精簡提示要用的步數、
 * 下一步名稱鍵與導向；並把「按鈕為什麼點不進去」整理成 i18n 鍵加參數。
 * 不另存狀態：進度一律由 Year1GoalsView 推導，避免與存檔不同步。
 * 不負責：畫面節點、按鈕事件、字串翻譯（呼叫端用 t(key, ...params) 組字）。
 */
import type { Year1GoalTable, Year1GoalsView } from './Year1Goals';
import { expRequiredForTier, type LobbyActionLock } from './OfficerFeatureUnlocks';

export type Year1ProgressHintKey = 'year1.hint.step' | 'year1.hint.done' | 'year1.hint.wrapup' | 'year1.hint.hidden';

export interface Year1ProgressHint {
    /** 呼叫端查翻譯用的鍵：step 需要參數 {0}=步數、{1}=總步數、{2}=下一步名稱（已翻譯） */
    readonly key: Year1ProgressHintKey;
    /** 目前要做的步數（1 起算）；全部完成時等於總步數 */
    readonly step: number;
    readonly total: number;
    /** 下一步目標的名稱鍵（呼叫端 t() 後填入 {2}）；沒有下一步為 null */
    readonly nextNameKey: string | null;
    /** 下一步導向的大廳功能 id；沒有為 null */
    readonly nextAction: string | null;
}

/**
 * 首年進度提示。view.visible 為 false（不在第 1 年）回 hidden。
 * 下一步為 null 時：全部完成 → done；衝刺已結算沒進前三（不會再完成）→ wrapup。
 */
export function buildYear1ProgressHint(table: Year1GoalTable, view: Year1GoalsView): Year1ProgressHint {
    const total = table.goals.length;
    if (!view.visible || total === 0) {
        return { key: 'year1.hint.hidden', step: 0, total, nextNameKey: null, nextAction: null };
    }
    const next = view.next;
    if (view.completedCount >= total) {
        return { key: 'year1.hint.done', step: total, total, nextNameKey: null, nextAction: null };
    }
    if (!next) {
        return { key: 'year1.hint.wrapup', step: view.completedCount, total, nextNameKey: null, nextAction: null };
    }
    return {
        key: 'year1.hint.step',
        step: Math.min(view.completedCount + 1, total),
        total,
        nextNameKey: next.nameKey,
        nextAction: next.nextAction ?? null,
    };
}

export type LockReasonKey = 'lobby.lock.reason' | 'lobby.lock.reason_exp';

export interface LockReason {
    /** 無上鎖時 key 為 null，不需要顯示原因 */
    readonly key: LockReasonKey | null;
    /**
     * 參數順序：
     *  - lobby.lock.reason：{0}=功能名稱、{1}=需要的官職名稱
     *  - lobby.lock.reason_exp：{0}=功能名稱、{1}=需要的官職名稱、{2}=需要的官職經驗、{3}=目前官職經驗
     */
    readonly params: ReadonlyArray<string | number>;
}

/**
 * 上鎖原因白話說明；沒鎖回 key=null。
 * 傳入 currentExp 且有經驗門檻時用長版（含經驗進度），否則用短版。數值全部來自安裝後的官職資料，不寫死。
 */
export function buildLockReason(name: string, lock: LobbyActionLock, currentExp?: number): LockReason {
    if (!lock.locked) return { key: null, params: [] };
    const need = expRequiredForTier(lock.requiredTier);
    if (currentExp === undefined || need <= 0) {
        return { key: 'lobby.lock.reason', params: [name, lock.requiredTitle] };
    }
    return {
        key: 'lobby.lock.reason_exp',
        params: [name, lock.requiredTitle, need, Math.max(0, Math.floor(currentExp))],
    };
}

/** 大廳精簡條的接線決策：textKey 為 null 代表隱藏；其餘照 hint 組字，點擊導向 action（null＝只顯示不導向） */
export interface Year1StripWire {
    readonly textKey: Year1ProgressHintKey | null;
    readonly textParams: ReadonlyArray<string | number>;
    readonly action: string | null;
}

/** nextName 為已翻譯的下一步名稱（hint.nextNameKey 為 null 時傳空字串） */
export function buildYear1StripWire(hint: Year1ProgressHint, nextName: string): Year1StripWire {
    if (hint.key === 'year1.hint.hidden') return { textKey: null, textParams: [], action: null };
    if (hint.key === 'year1.hint.step') {
        return { textKey: hint.key, textParams: [hint.step, hint.total, nextName], action: hint.nextAction };
    }
    return { textKey: hint.key, textParams: [], action: null };
}

/** 上鎖原因組字：沒鎖回 null；參數一律轉成字串後交給 t（與 i18n 的 {0}{1}… 對應） */
export function lockReasonText(reason: LockReason, t: (key: string, ...args: string[]) => string): string | null {
    if (reason.key === null) return null;
    return t(reason.key, ...reason.params.map((value) => String(value)));
}
