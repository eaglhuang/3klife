// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.2、§6.5（PM 裁決 2026-11-29）
/**
 * EnrollmentBeautyEvent — 入學當日女將保底（純邏輯，不依賴 cc）。
 *
 * 入學當天若名冊完全沒有在世女武將（舊存檔情境），阿米當天強制觸發一次「民間美女」事件，
 * 讓一位女性入名冊，之後才進行傳承儀式。不生成臨時客卿。
 * 走現有民間美女事件（地下城救美 DungeonRescue 的民女，來源記 DUNGEON），不另寫一套產人邏輯。
 * 事件本身免費：不扣銀兩、不消耗開蒙禮（束脩禮盒）。
 * 重讀存檔不重複：事件產生的武將 id 由孩子 id 決定（同孩子同 id，入冊會被去重），
 * 且帶有 ENROLLMENT_BEAUTY_FLAG 標記；名冊裡只要出現過帶標記者（即使已過世）就不再觸發。
 *
 * Unity 對照：像進場前的一次性保底檢查，條件成立就補一個必要角色，旗標寫在角色資料上所以存讀檔安全。
 */
import type { GeneralConfig } from '../../models/GeneralUnit';
import { GENERAL_STATUS_DEAD } from '../GeneralAging';
import { buildRescuedGeneral } from '../DungeonRescue';

/** 寫在武將 hiddenFlags 上的標記，用來判斷這個存檔是否已觸發過 */
export const ENROLLMENT_BEAUTY_FLAG = 'enrollment-beauty-event';

export type EnrollmentBeautyReason = 'triggered' | 'has-female' | 'already-done';

export interface EnrollmentBeautyResult {
    triggered: boolean;
    reason: EnrollmentBeautyReason;
    /** 觸發時產生的女武將（尚未入冊，由呼叫端入冊） */
    general?: GeneralConfig;
    /** 這個事件的銀兩花費，固定 0 */
    feeSilver: 0;
    /** 這個事件消耗的開蒙禮（束脩禮盒）數量，固定 0 */
    giftConsumed: 0;
    /** 阿米的提示句（玩家可見） */
    lines: string[];
}

const isFemaleGeneral = (g: GeneralConfig): boolean => /^(女|female|f)$/i.test(String(g.gender ?? '').trim());
const isAlive = (g: GeneralConfig): boolean => String(g.status ?? '').toLowerCase() !== GENERAL_STATUS_DEAD;
const hasFlag = (g: GeneralConfig): boolean => ((g as { hiddenFlags?: string[] }).hiddenFlags ?? []).includes(ENROLLMENT_BEAUTY_FLAG);

/** 這位孩子入學當日事件產生的女武將 id（同孩子永遠同 id） */
export function enrollmentBeautyIdOf(childId: string): string {
    return `enrollment-beauty-${childId}`;
}

/** 入學當日檢查：名冊沒有在世女武將且從未觸發過，才產生一位民間美女（民女）。 */
export function checkEnrollmentBeauty(
    roster: readonly GeneralConfig[],
    childId: string,
    random: () => number,
): EnrollmentBeautyResult {
    const base = { feeSilver: 0 as const, giftConsumed: 0 as const };
    if (roster.some(hasFlag)) return { ...base, triggered: false, reason: 'already-done', lines: [] };
    if (roster.some((g) => isFemaleGeneral(g) && isAlive(g))) return { ...base, triggered: false, reason: 'has-female', lines: [] };
    const built = buildRescuedGeneral('commoner', enrollmentBeautyIdOf(childId), random);
    const general = { ...built, hiddenFlags: [...((built as { hiddenFlags?: string[] }).hiddenFlags ?? []), ENROLLMENT_BEAUTY_FLAG] } as GeneralConfig;
    return {
        ...base,
        triggered: true,
        reason: 'triggered',
        general,
        lines: [
            '阿米：少主入學在即，府裡卻還沒有一位女師可請。',
            `阿米：巧了，今天有位${general.name}登門投靠，先請她入冊，再行傳承儀式。`,
        ],
    };
}
