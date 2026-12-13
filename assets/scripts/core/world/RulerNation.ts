/**
 * RulerNation — 君主 id／勢力 id（含別名、拼音變體）→ 勢力 id（PROG-2-12270）。
 * 資料驅動：由 world-stage/nation-ruler-map.json（勢力 id → 君主 id）導出，不另手寫第二份對照。
 * 比對前先正規化（小寫、去掉 _ - 與空白），所以 gongsun_zan／gongsun-zan／gongsunzan 同一位。
 * 認不得回 null，不丟例外。
 */
import rulerMapJson from '../../../resources/data/world-stage/nation-ruler-map.json';

/** 額外變體（正規化後的鍵 → 勢力 id）；只放 nation-ruler-map 導不出來的拼音寫法（provisional）。 */
export const RULER_VARIANT_KEYS: Readonly<Record<string, string>> = {
    lubu: 'lvbu',
    lvbu: 'lvbu',
    menghuo: 'nanman',
};

/** 正規化：小寫、去掉底線／連字號／空白。 */
export function normalizeActorKey(id: string): string {
    return id.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

/** 由「勢力 id → 君主 id」表建正規化別名表（勢力 id、君主 id 都指向勢力 id）。 */
export function buildRulerAliasTable(
    nations: Readonly<Record<string, string>>,
    variants: Readonly<Record<string, string>> = RULER_VARIANT_KEYS,
): Record<string, string> {
    const out: Record<string, string> = {};
    Object.keys(variants).forEach((k) => { out[normalizeActorKey(k)] = variants[k]; });
    Object.keys(nations).forEach((nationId) => {
        out[normalizeActorKey(nationId)] = nationId;
        const ruler = nations[nationId];
        if (ruler) out[normalizeActorKey(ruler)] = nationId;
    });
    return out;
}

/** 現行資料導出的別名表（正規化鍵）。 */
export const RULER_NATION_TABLE: Readonly<Record<string, string>> = buildRulerAliasTable(
    (rulerMapJson as { nations: Record<string, string> }).nations,
);

/** 君主／勢力 id → 勢力 id；沒有或認不得回 null。 */
export function nationIdOfRuler(
    id: string | null | undefined,
    table: Readonly<Record<string, string>> = RULER_NATION_TABLE,
): string | null {
    if (!id || typeof id !== 'string') return null;
    return table[normalizeActorKey(id)] ?? null;
}
