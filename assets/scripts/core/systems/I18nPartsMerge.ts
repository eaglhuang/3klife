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
 * 從分檔路徑清單挑出這次要載的檔：每群取目標語系，缺檔才取 zh-TW。
 * 結果依各群在原清單首次出現的順序排列，併檔時重複鍵的勝負和全部載入一樣。
 */
export function pickPartPaths(paths: readonly string[], locale: string): string[] {
    const byGroup = new Map<string, Map<string, string>>();
    for (const path of paths) {
        const parsed = parsePartName(path.slice(path.lastIndexOf('/') + 1));
        if (!parsed) continue;
        const group = byGroup.get(parsed.group) ?? new Map<string, string>();
        group.set(parsed.locale, path);
        byGroup.set(parsed.group, group);
    }
    const picked: string[] = [];
    for (const byLocale of byGroup.values()) {
        const path = byLocale.get(locale) ?? byLocale.get(PART_FALLBACK_LOCALE);
        if (path) picked.push(path);
    }
    return picked;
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

// ── 以下為 parts/index.json 清單式合併（PROG-2-11149，供 tools_node/i18n-parts-util 與測試檢查分檔清單用）；
// ── 執行期只載 pickPartPaths 挑出的檔，再走上面的 mergeLocalePartStrings。

/** i18n/parts/index.json 的格式：{ "parts": ["T03", "T04"] }，每個名稱對應 parts/<名稱>.<語系>.json */
export interface I18nPartsIndex {
    parts: string[];
}

/** 從 index.json 內容取出分檔名稱；格式不對或非字串項目一律略過，不丟例外 */
export function parsePartsIndex(raw: unknown): string[] {
    const list = (raw as Partial<I18nPartsIndex> | null | undefined)?.parts;
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const item of list) {
        if (typeof item !== 'string' || !/^[\w.-]+$/.test(item) || seen.has(item)) continue;
        seen.add(item);
        names.push(item);
    }
    return names;
}

export interface I18nPartsMergeResult {
    /** 合併後字串表（新物件，不改傳入的總表） */
    strings: Record<string, string>;
    /** 撞鍵警告：分檔的鍵已存在於總檔或前面的分檔，該筆被捨棄 */
    warnings: string[];
    /** 實際新增的鍵數 */
    added: number;
}

/**
 * 把分檔字串表依序併進總表。
 * @param base 總檔字串（優先）
 * @param parts 依 index.json 順序排列的分檔；缺檔（載入失敗）請直接不放進來
 */
export function mergeI18nParts(
    base: Readonly<Record<string, string>>,
    parts: ReadonlyArray<{ name: string; strings: Readonly<Record<string, string>> | null | undefined }>,
): I18nPartsMergeResult {
    const strings: Record<string, string> = { ...base };
    const warnings: string[] = [];
    let added = 0;
    for (const part of parts) {
        if (!part.strings || typeof part.strings !== 'object') continue;
        for (const key of Object.keys(part.strings)) {
            const value = part.strings[key];
            if (typeof value !== 'string') continue;
            if (Object.prototype.hasOwnProperty.call(strings, key)) {
                warnings.push(`分檔 ${part.name} 的鍵 "${key}" 已存在，沿用先到者`);
                continue;
            }
            strings[key] = value;
            added++;
        }
    }
    return { strings, warnings, added };
}
