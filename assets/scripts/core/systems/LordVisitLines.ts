/**
 * LordVisitLines — 諸侯來訪台詞查詢（純函式，不依賴 cc）。
 *
 * 鍵格式：worldstage.lord.visit.<君主個人 id>.<情境>.<欄位>.<序號>
 *   欄位：opening（開場，0～1）、accept（玩家答應，0）、reject（玩家拒絕，0）
 *   文字在 resources/i18n/parts/LORD2.<語系>.json（四語系同鍵）。
 * 國 id → 君主個人 id 對照在 resources/data/world-stage/nation-ruler-map.json。
 */
import rulerMap from '../../../resources/data/world-stage/nation-ruler-map.json';

export const LORD_VISIT_FIELDS = ['opening', 'accept', 'reject'] as const;
export type LordVisitField = typeof LORD_VISIT_FIELDS[number];

const NATION_TO_LORD: Readonly<Record<string, string>> = (rulerMap as { nations: Record<string, string> }).nations;

/** 傳入國 id 或君主個人 id 都可，回傳君主個人 id；未知國 id 原樣回傳。 */
export function lordIdOf(nationOrLordId: string): string {
    return NATION_TO_LORD[nationOrLordId] ?? nationOrLordId;
}

export function lordVisitKey(lordId: string, scene: string, field: LordVisitField, index = 0): string {
    return `worldstage.lord.visit.${lordId}.${scene}.${field}.${index}`;
}

/**
 * 依國（或君主）與情境取一句台詞。lookup 由呼叫端提供（例如 i18n.t 的包裝），查不到回傳 null。
 * index 預設 0；需要變化時由呼叫端傳入（例如 seed % 句數）。
 */
export function lordVisitLine(
    nationOrLordId: string,
    scene: string,
    lookup: (key: string) => string | undefined,
    field: LordVisitField = 'opening',
    index = 0,
): string | null {
    const text = lookup(lordVisitKey(lordIdOf(nationOrLordId), scene, field, index));
    return text && text.trim() ? text : null;
}

/**
 * 挑一句諸侯口頭禪（面板標題旁、事件標題旁共用）：情境 kind 對應 opening 欄位，依 seed 在句數內輪替。
 * lookup 查不到（鍵缺）時回 null，呼叫端自行退回 i18n 佔位。
 */
export function pickLordLine(
    lordId: string,
    kind: string,
    lookup: (key: string) => string | undefined,
    seed = 0,
): string | null {
    const count = LORD_VISIT_OPENING_COUNT;
    const start = ((Math.trunc(seed) % count) + count) % count;
    for (let step = 0; step < count; step++) {
        const text = lookup(lordVisitKey(lordIdOf(lordId), kind, 'opening', (start + step) % count));
        if (text && text.trim()) return text;
    }
    return null;
}

/** 每位諸侯每情境的 opening 句數（與 LORD2 parts 一致） */
export const LORD_VISIT_OPENING_COUNT = 2;
