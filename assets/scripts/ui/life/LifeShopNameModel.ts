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

/** 不用店名候選、一律取 life.scene.<id> 的建築（公會：第一年「公會」，之後「傭兵公會」） */
export const SHOP_NAME_SCENE_ONLY: ReadonlySet<string> = new Set(['mkt_guild']);

/** 候選取值：zh 語系照 pickLocalized（缺譯退 zh-TW）；非中文語系缺譯不退 zh-TW，免得漏中文 */
function candidateFor(text: LocalizedText | undefined, locale: string): string | null {
    if (!text) return null;
    if (locale.startsWith('zh')) return pickLocalized(text, locale);
    const hit = text[locale as ShopLocale];
    return typeof hit === 'string' && hit.length > 0 ? hit : null;
}

/**
 * 城市地圖景點名與玩家進店標題共用的同一支函式（r57 citymap name）。
 * sceneText ＝呼叫端讀到的 life.scene.<id> 譯文（第一年別名已由 i18n 套用）。
 * 有候選且語系可用時取候選第 0 個，否則回 sceneText。
 */
export function shopTitleOf(cfg: ShopNamesConfig | null, venueId: string, locale: string, sceneText: string): string {
    if (!cfg || SHOP_NAME_SCENE_ONLY.has(venueId)) return sceneText;
    const shop = cfg.shops.find((s) => s.venueId === venueId);
    if (!shop || shop.names.length === 0) return sceneText;
    return candidateFor(shop.names[0], locale) ?? sceneText;
}

/**
 * 季節促銷語顯示開關（預設關）。
 * 原因：life-shop-names.json 的四句促銷語都暗示打折或送禮，但市井店舖價格沒有對應變化
 * （季節價格浮動只在雜貨鋪，且冬季為漲價 ×1.1），不可誤導玩家。
 * 被排除的句子（zh-TW）：
 *   spring「春來萬物生，開春全場八折」— 暗示八折，春季係數 1.0，價格未變
 *   summer「盛夏清涼大酬賓，冰飲買一送一」— 暗示買一送一，無此規則
 *   autumn「金秋豐收慶，全場滿額送小禮」— 暗示滿額送禮，無此規則
 *   winter「寒冬暖心市，熱茶湯圓免費送」— 暗示免費，冬季係數 1.1 實為漲價
 * 要開啟前，先確認該句描述的價格或贈品真的存在。
 */
export const SHOP_PROMO_ENABLED = false;

/** 季節促銷語；seasonNo 1..4 = 春夏秋冬。開關關閉或資料缺漏回 null */
export function seasonPromoFor(
    cfg: ShopNamesConfig | null,
    seasonNo: number,
    locale: string,
    enabled: boolean = SHOP_PROMO_ENABLED,
): string | null {
    if (!enabled || !cfg || !cfg.seasonPromoSlogans) return null;
    const key = SHOP_SEASON_KEYS[seasonNo - 1];
    if (!key) return null;
    return pickLocalized(cfg.seasonPromoSlogans[key], locale);
}
