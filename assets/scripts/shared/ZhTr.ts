// @spec-source → UI 多語：程式改讀鍵，鍵還沒進主檔時逐字退回繁中原文
/** 純函式版的 I18nSystem.tr：給不依賴 cc 的顯示邏輯用。 */
export type ZhTr = (key: string, zhTW: string, ...args: string[]) => string;

export const zhOnly: ZhTr = (_key, zhTW, ...args) => args.reduce((out, arg, i) => out.split(`{${i}}`).join(arg), zhTW);

/** 把「查不到就回傳鍵名」的查表函式包成 ZhTr */
export function zhTrOf(lookup: ((key: string, ...args: string[]) => string) | undefined): ZhTr {
    if (!lookup) return zhOnly;
    return (key, zhTW, ...args) => {
        const value = lookup(key, ...args);
        return value && value !== key ? value : zhOnly(key, zhTW, ...args);
    };
}
