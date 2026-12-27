/**
 * StreetCharPopupModel — 街上點武將彈窗的純邏輯（不依賴 cc，可直接在 tests 跑）
 *
 * 負責：生活台詞挑選（避開上一句、同 seed 結果固定）、彈窗可做的事清單。
 * 不負責：畫面（StreetQHeadProto 的彈窗節點）、台詞的翻譯（呼叫端用 tr(key, zh)）。
 */

export interface SoloLine {
    id: string;
    key: string;
    zh: string;
}

/** 彈窗裡玩家可做的事：打招呼（武將冒一句話）、看看他在做什麼（顯示目前所在店面） */
export type CharPopupAction = 'greet' | 'look' | 'do';

export const CHAR_POPUP_ACTIONS: readonly CharPopupAction[] = ['greet', 'look', 'do'];

/** 挑一句生活台詞；lines 只有一句時就用那句，否則排除 lastId 避免連續重複 */
export function pickSoloLine(lines: readonly SoloLine[], seed: number, lastId: string | null): SoloLine | null {
    if (lines.length === 0) return null;
    const pool = lines.length > 1 && lastId !== null ? lines.filter((l) => l.id !== lastId) : lines;
    const idx = Math.floor(Math.abs(seed)) % pool.length;
    return pool[idx] ?? null;
}

/** 依店面不同的「可做的事」：按鈕字＋武將的回應句 */
export interface VenueAction {
    key: string;
    zh: string;
    replies: SoloLine[];
    /** 只給成年人（當家與對方都成年） */
    adultOnly?: boolean;
}

/** 依所在店面取可做的事；沒列到的店面用 default；資料沒有 default 時回 null（按鈕不顯示） */
export function venueActionFor(actions: Record<string, VenueAction> | undefined, venue: string, adults = false): VenueAction | null {
    if (!actions) return null;
    const own = actions[venue];
    return (own && (adults || !own.adultOnly) ? own : actions['default']) ?? null;
}
