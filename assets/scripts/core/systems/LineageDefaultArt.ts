// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §4A.2 defaultArtOf（PROG-2-10558）
/**
 * LineageDefaultArt — 家學奧義空池補位（defaultArtOf）純邏輯（不依賴 cc）。
 *
 * 規格：父母奧義池為空時，依武將「主屬性最高項」對應一個 1 階基礎家學奧義，確定性（同一人永遠同結果）。
 * 對照表由 assets/resources/data/family-default-art.json 提供（暫定，Antigravity 可改）。
 * 武將屬性由呼叫端注入，本模組不讀武將資料。
 */

export type MainAttr = 'str' | 'int' | 'lea' | 'pol' | 'cha' | 'luk';

const MAIN_ATTRS: readonly MainAttr[] = ['str', 'int', 'lea', 'pol', 'cha', 'luk'];

export interface DefaultArtConfig {
    readonly provisional: boolean;
    /** 同分時的先後順序 */
    readonly attrOrder: readonly MainAttr[];
    readonly baseArtByPrimaryAttr: Readonly<Record<MainAttr, string>>;
}

export type GeneralStats = Partial<Record<MainAttr, number>>;

/**
 * 載入空池補位對照表；缺欄位、屬性不完整或 attrOrder 不是六項一組一律拋錯（fail-fast）。
 */
export function loadDefaultArtConfig(raw: unknown): DefaultArtConfig {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('DefaultArtConfig: 設定必須是物件');
    }
    const record = raw as Record<string, unknown>;
    const order = record.attrOrder;
    if (!Array.isArray(order) || order.length !== MAIN_ATTRS.length || !MAIN_ATTRS.every((a) => order.includes(a))) {
        throw new Error('DefaultArtConfig: attrOrder 必須是 str/int/lea/pol/cha/luk 六項各一次');
    }
    const table = record.baseArtByPrimaryAttr as Record<string, unknown> | undefined;
    if (table === null || typeof table !== 'object') {
        throw new Error('DefaultArtConfig: 缺少 baseArtByPrimaryAttr');
    }
    const missing = MAIN_ATTRS.filter((a) => typeof table[a] !== 'string' || (table[a] as string).length === 0);
    if (missing.length > 0) {
        throw new Error(`DefaultArtConfig: baseArtByPrimaryAttr 缺少或空白 ${missing.join(', ')}`);
    }
    return Object.freeze({
        provisional: record.provisional === true,
        attrOrder: Object.freeze([...(order as MainAttr[])]),
        baseArtByPrimaryAttr: Object.freeze({ ...(table as Record<MainAttr, string>) }),
    });
}

/**
 * 主屬性＝數值最高的屬性；同分依 attrOrder 先出現者。缺值視為 0。
 */
export function primaryAttrOf(stats: GeneralStats, attrOrder: readonly MainAttr[] = MAIN_ATTRS): MainAttr {
    let best = attrOrder[0];
    let bestValue = stats[best] ?? 0;
    for (const attr of attrOrder) {
        const value = stats[attr] ?? 0;
        if (value > bestValue) {
            best = attr;
            bestValue = value;
        }
    }
    return best;
}

/**
 * 建立 defaultArtOf 注入函式。統計資料查不到的武將退回 attrOrder 第一項的奧義（確定性，不拋錯）。
 */
export function createDefaultArtOf(params: {
    config: DefaultArtConfig;
    statsOf: (generalId: string) => GeneralStats | undefined;
}): (generalId: string) => string {
    const { config } = params;
    return (generalId: string): string => {
        const stats = params.statsOf(generalId);
        const attr = stats ? primaryAttrOf(stats, config.attrOrder) : config.attrOrder[0];
        return config.baseArtByPrimaryAttr[attr];
    };
}
