// 分檔合併：純函式，不依賴 cc，方便單元測試。
// 規則：總檔優先；分檔只補總檔沒有的鍵；兩個分檔撞鍵時 index.json 列在前面的優先；撞鍵一律回報警告。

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
