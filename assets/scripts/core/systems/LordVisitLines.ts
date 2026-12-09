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
