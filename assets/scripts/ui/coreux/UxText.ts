// @spec-source → 季報信箱與日報新畫面（PROG-2-12399）
/** UxText — 新畫面共用的文字查表：先用四語系檔，還沒翻譯時退回繁中備援表。 */
export type UxLookup = (key: string, ...args: string[]) => string;
export type UxT<K extends string> = (key: K, ...args: string[]) => string;

export function uxText<K extends string>(table: Readonly<Record<K, string>>, lookup?: UxLookup): UxT<K> {
    return (key, ...args) => {
        const found = lookup ? lookup(key, ...args) : key;
        if (found && found !== key) return found;
        return table[key].replace(/\{(\d+)\}/g, (_m, i: string) => args[Number(i)] ?? '');
    };
}
