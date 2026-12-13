/**
 * LifeShopNameModel.ts — 市井大街店名與季節促銷語的純邏輯（PROG-2-12130）
 *
 * 讀 life-shop-names.json（schema life-shop-names.v1）。讀不到或格式不對時一律回 null，
 * 呼叫端沿用舊文字（life.scene.<id>），不會因資料缺漏而壞掉。
 */

export type ShopLocale = 'zh-TW' | 'zh-CN' | 'en' | 'ja';

export const SHOP_LOCALE_FALLBACK: ShopLocale = 'zh-TW';

/** 季節順序與 syncClockUi 的 seasonNo（1 起算）一致 */
export const SHOP_SEASON_KEYS = ['spring', 'summer', 'autumn', 'winter'] as const;

export type LocalizedText = Partial<Record<ShopLocale, string>>;

export interface ShopEntry {
    readonly venueId: string;
    readonly names: readonly LocalizedText[];
}

export interface ShopNamesConfig {
    readonly shops: readonly ShopEntry[];
    readonly signboardSlogan?: LocalizedText;
    readonly seasonPromoSlogans?: Readonly<Record<string, LocalizedText>>;
}

function isObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 解析原始 JSON；不合格回 null（整份不用，走舊文字） */
export function parseShopNames(raw: unknown): ShopNamesConfig | null {
    if (!isObject(raw) || !Array.isArray(raw.shops)) return null;
    const shops: ShopEntry[] = [];
    for (const s of raw.shops) {
        if (!isObject(s) || typeof s.venueId !== 'string' || !Array.isArray(s.names)) continue;
        const names = s.names.filter(isObject) as LocalizedText[];
        if (names.length > 0) shops.push({ venueId: s.venueId, names });
    }
    if (shops.length === 0) return null;
    return {
        shops,
        signboardSlogan: isObject(raw.signboardSlogan) ? (raw.signboardSlogan as LocalizedText) : undefined,
        seasonPromoSlogans: isObject(raw.seasonPromoSlogans)
            ? (raw.seasonPromoSlogans as Record<string, LocalizedText>)
            : undefined,
    };
}

/** 取某語系文字；缺該語系就退回 zh-TW；都沒有回 null */
export function pickLocalized(text: LocalizedText | undefined, locale: string): string | null {
    if (!text) return null;
    const hit = text[locale as ShopLocale];
    if (typeof hit === 'string' && hit.length > 0) return hit;
    const fb = text[SHOP_LOCALE_FALLBACK];
    return typeof fb === 'string' && fb.length > 0 ? fb : null;
}

/**
 * 建築的店名。目前尚無開店狀態，固定取第 0 個候選（可傳 pick 指定第幾個，超出範圍取模）。
 * 找不到該 venue 或沒有候選時回 null。
 */
export function shopNameFor(cfg: ShopNamesConfig | null, venueId: string, locale: string, pick = 0): string | null {
    if (!cfg) return null;
    const shop = cfg.shops.find((s) => s.venueId === venueId);
    if (!shop || shop.names.length === 0) return null;
    const idx = ((pick % shop.names.length) + shop.names.length) % shop.names.length;
    return pickLocalized(shop.names[idx], locale);
}

/** 季節促銷語；seasonNo 1..4 = 春夏秋冬。資料缺漏回 null */
export function seasonPromoFor(cfg: ShopNamesConfig | null, seasonNo: number, locale: string): string | null {
    if (!cfg || !cfg.seasonPromoSlogans) return null;
    const key = SHOP_SEASON_KEYS[seasonNo - 1];
    if (!key) return null;
    return pickLocalized(cfg.seasonPromoSlogans[key], locale);
}
