// @spec-source → 武將人物介面規格書.md §6.6（五階血脈傳承奧義）；r45 fix5 點亮失敗提示
/**
 * 點亮奧義失敗時給玩家看的一行提示（純邏輯，不依賴 cc）。
 *
 * 只有玩家操作會遇到的原因才跳：血脈／等級類（上限、名聲、事蹟、史詩）與已全部點亮。
 * GENERAL_NOT_FOUND 是資料層狀態（武將不在名冊），不是玩家可處理的條件，只寫 log。
 * 文案全部沿用 zh-TW.json 既有鍵，不新增語系鍵。
 */
import type { UltimateAwakenReason } from '../../core/systems/BloodlineTransmissionUltimate';
import { NEXT_STEP_KEYS } from './UltimateStageSummary';
import { ultimateText, type UltimateTextLookup } from './UltimateTexts';

/** 這些原因會跳提示；其餘（目前只有 GENERAL_NOT_FOUND）不跳 */
const HINTED_REASONS: ReadonlySet<string> = new Set<UltimateAwakenReason>([
    'CAP_LOCKED',
    'ALREADY_MAX',
    'FAME_SHORT',
    'INCIDENT_SHORT',
    'EPIC_REQUIRED',
]);

/** 提示文字；不該跳的原因回傳 null */
export function ultimateAwakenHintLine(reason: UltimateAwakenReason | 'GENERAL_NOT_FOUND', lookup: UltimateTextLookup): string | null {
    if (!HINTED_REASONS.has(reason)) return null;
    const next = ultimateText(lookup, NEXT_STEP_KEYS[reason as UltimateAwakenReason]);
    if (reason === 'ALREADY_MAX') return next;
    return ultimateText(lookup, 'ui.general.ultimate.summary', ultimateText(lookup, 'ui.general.ultimate.awaken_blocked'), next);
}

/** 武將資料未載入（cfg 空）時的提示鍵（r48 新申請，見 i18n-requests/PROG-r48-ultimate-loading.json） */
export const ULTIMATE_AWAKEN_LOADING_KEY = 'ui.general.ultimate.awaken_loading_r48';
const ULTIMATE_AWAKEN_LOADING_FALLBACK = '武將資料還沒載入好，稍後再試';

/** 武將資料未載入時呼叫 announce 跳一行；語系表沒有新鍵時退回 zh-TW 預設；回傳是否有跳 */
export function announceUltimateAwakenNotLoaded(
    lookup: UltimateTextLookup,
    announce: (line: string) => void,
): boolean {
    const localized = lookup(ULTIMATE_AWAKEN_LOADING_KEY);
    announce(localized === ULTIMATE_AWAKEN_LOADING_KEY ? ULTIMATE_AWAKEN_LOADING_FALLBACK : localized);
    return true;
}

/** 點亮失敗時呼叫 announce 跳一行；回傳是否有跳 */
export function announceUltimateAwakenFailure(
    reason: UltimateAwakenReason | 'GENERAL_NOT_FOUND',
    lookup: UltimateTextLookup,
    announce: (line: string) => void,
): boolean {
    const line = ultimateAwakenHintLine(reason, lookup);
    if (line === null) return false;
    announce(line);
    return true;
}
