// @spec-source → 家族傳承雙層規格書-shards/shard-d.md §9 傳承相性表（PROG-2-11321）
/**
 * LineageCompatTable — 兩位傳承師的相性總修正與 ◎○△× 符號（純邏輯，不依賴 cc，不接畫面）。
 *
 * 數值全部來自 assets/resources/data/lineage-compat.json；本檔只做查表與加總。
 * 相性修正的夾限（±compatCap）與同好加成（lifeHobby）沿用 LifeSkills 既有設定檔欄位。
 */
import compatData from '../../../resources/data/lineage-compat.json';

export type LineageStatType = '武勇' | '智略' | '統率' | '政務' | '魅力';
export type CompatSymbol = '◎' | '○' | '△' | '×';
export type MentorRelation = 'couple' | 'sworn' | 'teacher' | 'sameSchool' | 'rival';
export type MentorGender = 'male' | 'female';

/** 五項主屬性的順序，同分時取靠前者 */
export const LINEAGE_STAT_ORDER: readonly LineageStatType[] = ['武勇', '智略', '統率', '政務', '魅力'];

export interface LineageCompatTableConfig {
    schema: string;
    compatCap: number;
    lifeHobby: { minLevel: number; bonus: number; stackable: boolean };
    typeComplement: {
        pairs: Array<{ a: LineageStatType; b: LineageStatType; bonus: number }>;
        charmAny: number;
        sameType: number;
    };
    relations: Record<MentorRelation, number> & { priority: MentorRelation[] };
    rivalRareAwakenBonus: number;
    symbolThresholds: { '◎': number; '○': number; '△': number };
    specialCombos: Array<{
        id: string;
        condition: 'rival' | 'wuAndWen';
        threshold?: number;
        loreTermId: string | null;
        fameBonus: number;
    }>;
}

export interface MentorProfile {
    id: string;
    gender: MentorGender;
    /** 五項能力值；缺值視為 0 */
    stats: Partial<Record<LineageStatType, number>>;
}

export interface MentorPairInput {
    a: MentorProfile;
    b: MentorProfile;
    /** 兩人之間所有成立的關係；只計優先序最高的一種 */
    relations?: MentorRelation[];
    /** 同好加成（由 LifeSkills.lifeHobbyCompat 算出後傳入；沒有同好傳 0） */
    hobbyBonus?: number;
}

export interface CompatItem {
    key: 'type' | 'relation' | 'hobby';
    /** 白話說明的鍵值（文字由 i18n 負責，這裡只給數值與來源） */
    detail: string;
    value: number;
}

export interface SpecialComboHit {
    id: string;
    loreTermId: string | null;
    fameBonus: number;
}

export interface MentorCompatResult {
    valid: boolean;
    /** valid=false 時說明原因（同性別、同一人） */
    invalidReason: string | null;
    mainTypeA: LineageStatType | null;
    mainTypeB: LineageStatType | null;
    /** 關係只取優先序最高者；無關係為 null */
    relation: MentorRelation | null;
    items: CompatItem[];
    /** 夾限前的加總 */
    rawTotal: number;
    /** 夾限 ±compatCap 後的總修正（會加到 teacherRate） */
    total: number;
    /** valid=false 時為 null */
    symbol: CompatSymbol | null;
    /** 宿敵聯手時的稀有覺醒加成（宿敵本身仍給 −0.05） */
    rareAwakenBonus: number;
    specialCombos: SpecialComboHit[];
}

export const DEFAULT_LINEAGE_COMPAT_TABLE: LineageCompatTableConfig =
    validateLineageCompatTable(compatData as unknown as LineageCompatTableConfig);

/** 載入後檢查必要欄位；缺漏直接丟錯（fail-fast）。 */
export function validateLineageCompatTable(c: LineageCompatTableConfig): LineageCompatTableConfig {
    const need = (ok: boolean, msg: string): void => { if (!ok) throw new Error(`lineage-compat: ${msg}`); };
    need(typeof c.compatCap === 'number' && c.compatCap > 0, 'compatCap');
    need(!!c.typeComplement && Array.isArray(c.typeComplement.pairs) && typeof c.typeComplement.charmAny === 'number' && typeof c.typeComplement.sameType === 'number', 'typeComplement');
    need(!!c.relations && Array.isArray(c.relations.priority), 'relations.priority');
    for (const r of c.relations.priority) need(typeof c.relations[r] === 'number', `relations.${r}`);
    need(typeof c.rivalRareAwakenBonus === 'number', 'rivalRareAwakenBonus');
    const t = c.symbolThresholds;
    need(!!t && typeof t['◎'] === 'number' && typeof t['○'] === 'number' && typeof t['△'] === 'number', 'symbolThresholds');
    need(t['◎'] > t['○'] && t['○'] > t['△'], 'symbolThresholds 需由高到低');
    return c;
}

const EPS = 1e-9;
const round6 = (x: number): number => Math.round(x * 1e6) / 1e6;

/** 主屬性：五項中數值最高者，同分取 LINEAGE_STAT_ORDER 靠前者。 */
export function mainStatTypeOf(stats: Partial<Record<LineageStatType, number>>): LineageStatType {
    let best: LineageStatType = LINEAGE_STAT_ORDER[0];
    let bestVal = stats[best] ?? 0;
    for (const s of LINEAGE_STAT_ORDER) {
        const v = stats[s] ?? 0;
        if (v > bestVal) { best = s; bestVal = v; }
    }
    return best;
}

/** 類型互補（以主屬性比較）。 */
export function typeComplementBonus(
    a: LineageStatType, b: LineageStatType, cfg: LineageCompatTableConfig = DEFAULT_LINEAGE_COMPAT_TABLE,
): number {
    if (a === b) return cfg.typeComplement.sameType;
    const hit = cfg.typeComplement.pairs.find(p => (p.a === a && p.b === b) || (p.a === b && p.b === a));
    if (hit) return hit.bonus;
    if (a === '魅力' || b === '魅力') return cfg.typeComplement.charmAny;
    return 0;
}

/** 依優先序取出一種關係；沒有則 null。 */
export function resolveRelation(
    relations: readonly MentorRelation[] | undefined, cfg: LineageCompatTableConfig = DEFAULT_LINEAGE_COMPAT_TABLE,
): MentorRelation | null {
    if (!relations || relations.length === 0) return null;
    return cfg.relations.priority.find(r => relations.includes(r)) ?? null;
}

/** 總修正 → 符號。 */
export function compatSymbolOf(total: number, cfg: LineageCompatTableConfig = DEFAULT_LINEAGE_COMPAT_TABLE): CompatSymbol {
    const v = round6(total);
    if (v >= cfg.symbolThresholds['◎'] - EPS) return '◎';
    if (v >= cfg.symbolThresholds['○'] - EPS) return '○';
    if (v >= cfg.symbolThresholds['△'] - EPS) return '△';
    return '×';
}

/** 規格 §9 的相性計算：類型互補＋關係修正＋同好，夾 ±compatCap。 */
export function computeMentorCompat(
    input: MentorPairInput, cfg: LineageCompatTableConfig = DEFAULT_LINEAGE_COMPAT_TABLE,
): MentorCompatResult {
    const empty = (reason: string): MentorCompatResult => ({
        valid: false, invalidReason: reason, mainTypeA: null, mainTypeB: null, relation: null,
        items: [], rawTotal: 0, total: 0, symbol: null, rareAwakenBonus: 0, specialCombos: [],
    });
    if (input.a.id === input.b.id) return empty('同一人不能成組');
    if (input.a.gender === input.b.gender) return empty('傳承師必為一男一女');

    const mainA = mainStatTypeOf(input.a.stats);
    const mainB = mainStatTypeOf(input.b.stats);
    const items: CompatItem[] = [];

    const typeBonus = typeComplementBonus(mainA, mainB, cfg);
    items.push({ key: 'type', detail: `${mainA}×${mainB}`, value: typeBonus });

    const relation = resolveRelation(input.relations, cfg);
    const relationBonus = relation ? cfg.relations[relation] : 0;
    items.push({ key: 'relation', detail: relation ?? 'none', value: relationBonus });

    const hobby = input.hobbyBonus ?? 0;
    if (hobby !== 0) items.push({ key: 'hobby', detail: 'lifeHobby', value: hobby });

    const rawTotal = round6(items.reduce((s, it) => s + it.value, 0));
    const total = round6(Math.max(-cfg.compatCap, Math.min(cfg.compatCap, rawTotal)));

    const specialCombos: SpecialComboHit[] = [];
    for (const combo of cfg.specialCombos) {
        const hit = combo.condition === 'rival'
            ? !!input.relations?.includes('rival')
            : wuAndWen(input.a.stats, input.b.stats, combo.threshold ?? 90);
        if (hit) specialCombos.push({ id: combo.id, loreTermId: combo.loreTermId, fameBonus: combo.fameBonus });
    }

    return {
        valid: true,
        invalidReason: null,
        mainTypeA: mainA,
        mainTypeB: mainB,
        relation,
        items,
        rawTotal,
        total,
        symbol: compatSymbolOf(total, cfg),
        rareAwakenBonus: relation === 'rival' ? cfg.rivalRareAwakenBonus : 0,
        specialCombos,
    };
}

/** 一位武勇≥threshold、另一位智略≥threshold。 */
function wuAndWen(
    a: Partial<Record<LineageStatType, number>>, b: Partial<Record<LineageStatType, number>>, threshold: number,
): boolean {
    return ((a['武勇'] ?? 0) >= threshold && (b['智略'] ?? 0) >= threshold)
        || ((b['武勇'] ?? 0) >= threshold && (a['智略'] ?? 0) >= threshold);
}
