// @spec-source → 結算明細多語系（PROG-2-10612 遺留；純顯示層翻譯，不改數值）
/**
 * LineTranslate — 結算明細文字列的翻譯介面。
 *
 * 產生端（戰績、兵力、戰後獎賞）只負責組字；翻譯由呼叫端注入。
 * key 找不到譯文（語系未載入或缺鍵）時，退回 zhTemplate（繁中模板）並填入 {0}{1}… 佔位值，
 * 所以不傳翻譯器時輸出與原本的繁中字串完全相同。
 */
export type LineTranslate = (key: string, zhTemplate: string, ...args: (string | number)[]) => string;

/** 把 {0}{1}… 換成對應參數；缺參數時保留原佔位符 */
export function fillTemplate(template: string, args: readonly (string | number)[]): string {
    return template.replace(/\{(\d+)\}/g, (whole, index: string) => {
        const value = args[Number(index)];
        return value === undefined ? whole : String(value);
    });
}

/** 預設翻譯器：只用繁中模板（與改版前輸出一致） */
export const ZH_LINE_TRANSLATE: LineTranslate = (_key, zhTemplate, ...args) => fillTemplate(zhTemplate, args);
