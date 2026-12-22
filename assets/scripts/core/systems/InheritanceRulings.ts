/**
 * InheritanceRulings — 傳承卡加成上限與「待琢磨」負向突變顯示（使用者 12/22 裁定）。
 * 規格：人物傳承數值模型_B項 §五。純函式，不依賴 cc；數值取自 inheritance-rulings.provisional.json。
 *
 * 1. 傳承卡單項加成上限 cardBonusCap（預設 +10）：clampCardBonus。
 * 2. 負向突變不隱藏：describeNegativeMutation 回傳可克服的「待琢磨」特性（文字走 i18n key，不在這裡寫死）。
 * 3. 存檔只存最終五維與 parentIds：toFinalStatsOnly 把中間計算欄位剝掉，不新增存檔欄位。
 */
export interface UnrefinedTraitConfig {
    traitId: string;
    nameKey: string;
    descKey: string;
    overcomeVia: string[];
}

export interface InheritanceRulings {
    cardBonusCap: number;
    unrefinedTrait: UnrefinedTraitConfig;
}

export const DEFAULT_INHERITANCE_RULINGS: InheritanceRulings = Object.freeze({
    cardBonusCap: 10,
    unrefinedTrait: Object.freeze({
        traitId: 'trait_unrefined',
        nameKey: 'lineage.trait.unrefined.name',
        descKey: 'lineage.trait.unrefined.desc',
        overcomeVia: ['academy', 'dojo'],
    }) as UnrefinedTraitConfig,
}) as InheritanceRulings;

/** 讀設定；缺欄位或型別錯誤逐欄退回預設。 */
export function parseInheritanceRulings(raw: unknown): InheritanceRulings {
    const d = DEFAULT_INHERITANCE_RULINGS;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
    const src = raw as Record<string, unknown>;
    const cap = src.cardBonusCap;
    const cardBonusCap = typeof cap === 'number' && Number.isFinite(cap) && cap >= 0 ? Math.floor(cap) : d.cardBonusCap;
    const t = (src.unrefinedTrait && typeof src.unrefinedTrait === 'object' ? src.unrefinedTrait : {}) as Record<string, unknown>;
    const str = (v: unknown, fb: string): string => (typeof v === 'string' && v.length > 0 ? v : fb);
    const via = Array.isArray(t.overcomeVia) && t.overcomeVia.every((x) => typeof x === 'string') && t.overcomeVia.length > 0
        ? (t.overcomeVia as string[]).slice() : d.unrefinedTrait.overcomeVia.slice();
    return {
        cardBonusCap,
        unrefinedTrait: {
            traitId: str(t.traitId, d.unrefinedTrait.traitId),
            nameKey: str(t.nameKey, d.unrefinedTrait.nameKey),
            descKey: str(t.descKey, d.unrefinedTrait.descKey),
            overcomeVia: via,
        },
    };
}

/** 傳承卡單項加成夾制：負數、非有限數視為 0；超過上限取上限。 */
export function clampCardBonus(raw: number, rulings: InheritanceRulings = DEFAULT_INHERITANCE_RULINGS): number {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
    return Math.min(Math.round(raw), rulings.cardBonusCap);
}

export interface NegativeMutationDisplay {
    /** 受影響的屬性鍵 */
    statKey: string;
    /** 突變扣減量（正數，僅供提示 tooltip；不寫入存檔） */
    deficit: number;
    traitId: string;
    nameKey: string;
    descKey: string;
    /** 可透過哪些設施克服 */
    overcomeVia: string[];
}

/** 負向突變 → 「待琢磨」顯示資料；mutation 為非負向（>=0）時回傳 null。 */
export function describeNegativeMutation(
    statKey: string,
    mutation: number,
    rulings: InheritanceRulings = DEFAULT_INHERITANCE_RULINGS,
): NegativeMutationDisplay | null {
    if (typeof mutation !== 'number' || !Number.isFinite(mutation) || mutation >= 0) return null;
    const t = rulings.unrefinedTrait;
    return { statKey, deficit: Math.abs(Math.round(mutation)), traitId: t.traitId, nameKey: t.nameKey, descKey: t.descKey, overcomeVia: t.overcomeVia.slice() };
}

/** 子嗣存檔形狀：只留最終五維與 parentIds，剝掉任何中間計算欄位。 */
export interface InheritedChildSave {
    stats: Record<string, number>;
    parentIds: string[];
}

export function toFinalStatsOnly(child: { stats: Record<string, number>; parentIds: readonly string[] }): InheritedChildSave {
    return { stats: { ...child.stats }, parentIds: child.parentIds.slice() };
}
