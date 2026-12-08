/**
 * I18nPartsMerge — 語系分檔（resources/i18n/parts/{群}.{locale}.json）併入主檔的純函式。不依賴 cc。
 *
 * 規則：
 *   - 分檔命名：{群}.{locale}.json，例如 T13.en.json（群 = T13，語系 = en）。
 *   - 某群缺目標語系檔時，回退使用 zh-TW 的同群檔（缺語系時回退 zh-TW）。
 *   - 主檔（resources/i18n/{locale}.json）優先：同鍵在分檔與主檔都有時，以主檔為準，並記警告。
 *   - 同一語系內不同群出現同鍵時，後載入者覆蓋並記警告。
 */

export const PART_FALLBACK_LOCALE = 'zh-TW';

const PART_NAME_RE = /^(.+)\.(zh-TW|zh-CN|en|ja)$/;

export interface PartFile {
    /** 資產名稱（去副檔名），例如 "T13.en" */
    name: string;
    strings: Record<string, string>;
}

export interface MergeResult {
    strings: Record<string, string>;
    warnings: string[];
}

/** 解析 "T13.en" → { group: "T13", locale: "en" }；不符合命名回傳 null */
export function parsePartName(name: string): { group: string; locale: string } | null {
    const m = PART_NAME_RE.exec(name);
    return m ? { group: m[1], locale: m[2] } : null;
}

/**
 * 把分檔併入主檔，回傳目標語系最終字串表與警告清單。
 * @param locale 目標語系
 * @param parts 所有已載入的分檔（可含其他語系、其他群）
 * @param mainStrings 主檔字串（resources/i18n/{locale}.json）
 */
export function mergeLocalePartStrings(
    locale: string,
    parts: readonly PartFile[],
    mainStrings: Readonly<Record<string, string>>,
): MergeResult {
    const warnings: string[] = [];

    // 依群挑檔：目標語系優先，缺則回退 zh-TW
    const byGroup = new Map<string, Map<string, PartFile>>();
    for (const part of parts) {
        const parsed = parsePartName(part.name);
        if (!parsed) {
            warnings.push(`[I18nParts] 分檔命名不合規，略過：${part.name}`);
            continue;
        }
        const group = byGroup.get(parsed.group) ?? new Map<string, PartFile>();
        group.set(parsed.locale, part);
        byGroup.set(parsed.group, group);
    }

    const partStrings: Record<string, string> = {};
    for (const [group, byLocale] of byGroup) {
        const picked = byLocale.get(locale) ?? byLocale.get(PART_FALLBACK_LOCALE);
        if (!picked) {
            warnings.push(`[I18nParts] 群 ${group} 缺 ${locale} 與 ${PART_FALLBACK_LOCALE} 分檔，略過`);
            continue;
        }
        if (!byLocale.has(locale)) {
            warnings.push(`[I18nParts] 群 ${group} 缺 ${locale} 分檔，回退 ${PART_FALLBACK_LOCALE}`);
        }
        for (const [key, value] of Object.entries(picked.strings)) {
            if (key in partStrings) {
                warnings.push(`[I18nParts] 分檔鍵重複（${locale}）：${key}，以群 ${group} 為準`);
            }
            partStrings[key] = value;
        }
    }

    // 主檔優先：同鍵以主檔覆蓋分檔
    for (const key of Object.keys(partStrings)) {
        if (key in mainStrings) {
            warnings.push(`[I18nParts] 分檔鍵與主檔衝突（${locale}）：${key}，以主檔為準`);
        }
    }

    return { strings: { ...partStrings, ...mainStrings }, warnings };
}
