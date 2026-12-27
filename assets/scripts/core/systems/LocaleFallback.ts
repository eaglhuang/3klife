// @spec-source → 特殊兵種與虎符UI多語系鍵值字典規格書.md (doc_spec_0342) §4.2 安全回退 TargetLang → zh-TW → zh-CN → KeyName（PROG-2-2027）
/**
 * LocaleFallback — 多語系查表回退鏈。純函式，不依賴 cc。
 */

/** §4.2：目標語系查不到時依序往下找 */
export const LOCALE_FALLBACK_CHAIN: readonly string[] = ['zh-TW', 'zh-CN'];

/** 目標語系在前、回退語系在後，去除重複 */
export function localeLookupOrder(locale: string): string[] {
    const order = [locale];
    for (const l of LOCALE_FALLBACK_CHAIN) if (!order.includes(l)) order.push(l);
    return order;
}

/** 還沒寫好的佔位文字（含「待寫」／「待写」）一律不給玩家看；「待寫回」是正常用語，不算 */
export const PENDING_TEXT_PATTERN = /待[寫写](?!回)/;

export function isPendingText(text: string): boolean {
    return PENDING_TEXT_PATTERN.test(text);
}

/** 依回退鏈上有沒有被擋下的佔位文字（有的話回空字串，不能退回鍵名） */
function hasPendingEntry(
    key: string,
    locale: string,
    tableOf: (locale: string) => Readonly<Record<string, string>> | undefined,
): boolean {
    return localeLookupOrder(locale).some((l) => isPendingText(tableOf(l)?.[key] ?? ''));
}

/** 依回退鏈查字串；空字串與佔位文字視為缺條目。全部查不到回傳 undefined。 */
export function lookupLocalizedString(
    key: string,
    locale: string,
    tableOf: (locale: string) => Readonly<Record<string, string>> | undefined,
): string | undefined {
    for (const l of localeLookupOrder(locale)) {
        const value = tableOf(l)?.[key];
        if (typeof value === 'string' && value.length > 0 && !isPendingText(value)) return value;
    }
    return undefined;
}

/**
 * 依回退鏈查字串；空字串視為缺條目。全部查不到時回傳 key 本身，永不回 undefined。
 * （t(key) 的既有契約：許多呼叫端以「結果 === key」判斷缺字，故缺字行為不變。）
 * 表裡只有佔位文字時回空字串。
 * tableOf 回傳該語系目前已載入的字串表，未載入回 undefined。
 */
export function resolveLocalizedString(
    key: string,
    locale: string,
    tableOf: (locale: string) => Readonly<Record<string, string>> | undefined,
): string {
    return lookupLocalizedString(key, locale, tableOf) ?? (hasPendingEntry(key, locale, tableOf) ? '' : key);
}

/**
 * 保底版：目標語系 → zh-TW → zh-CN 都查不到時，回傳呼叫端附上的 zhTW 原文（PROG-2-12159），絕不回傳 key 本身。
 * zhTWSource 為空白時才退回 key（只剩開發期除錯用）。
 * zhTWSource 是佔位文字、或只查到佔位文字又沒有原文時回空字串。
 */
export function resolveLocalizedStringOr(
    key: string,
    locale: string,
    tableOf: (locale: string) => Readonly<Record<string, string>> | undefined,
    zhTWSource: string,
): string {
    const found = lookupLocalizedString(key, locale, tableOf);
    if (found !== undefined) return found;
    if (isPendingText(zhTWSource)) return '';
    if (zhTWSource.length > 0) return zhTWSource;
    return hasPendingEntry(key, locale, tableOf) ? '' : key;
}
