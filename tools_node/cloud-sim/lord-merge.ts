/** 深層合併資料覆寫（物件逐鍵，其他直接取代） */
export function mergeData<T>(base: T, over: any): T {
    if (over === undefined) return base;
    if (typeof over !== 'object' || over === null || Array.isArray(over)) return over;
    const out: any = { ...(base as any) };
    for (const [k, v] of Object.entries(over)) out[k] = mergeData(out[k], v);
    return out;
}
