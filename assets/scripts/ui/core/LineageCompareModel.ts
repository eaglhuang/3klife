/**
 * LineageCompareModel — 「親子比一比」要顯示什麼（純邏輯，不依賴 cc）。
 * 規格：docs/reports/lineage-compare-spec.md。不寫任何存檔欄位；因子與兵種「誰傳」只能用現在的資料推測。
 */
import type { GeneralConfig, GeneralGeneConfig } from '../../core/models/GeneralUnit';
import { percentStatOf, type LayeredStatKey } from '../../core/systems/StatLayers';
import { isLukVisible } from '../../core/systems/LuckVisibility';
import { factorMaskView } from '../../core/systems/FactorMask';

export const COMPARE_STATS: readonly LayeredStatKey[] = ['str', 'int', 'lea', 'pol', 'cha'];
export const COMPARE_TROOPS: readonly string[] = ['CAVALRY', 'ARCHER', 'INFANTRY', 'SIEGE'];
/** 兩邊占比差不到這個值＝爹娘各像一半 */
export const LIKE_TIE = 0.02;
const GRADES: readonly string[] = ['D', 'C', 'B', 'A', 'S'];

export type CompareSide = 'father' | 'mother' | 'both';
export type FactorFrom = CompareSide | 'other';

export interface CompareStatRow {
    readonly key: LayeredStatKey | 'luk';
    readonly father: number | null;
    readonly child: number | null;
    readonly mother: number | null;
    /** 高過父母兩人時，超過較高那位多少 */
    readonly over: number | null;
    /** 運氣未揭露 */
    readonly hidden?: { readonly father: boolean; readonly child: boolean; readonly mother: boolean };
}
export interface CompareTroopRow {
    readonly code: string;
    readonly father: string | null;
    readonly child: string | null;
    readonly mother: string | null;
    readonly over: boolean;
    readonly from: CompareSide | null;
    /** 比出生規則給得出的還高 */
    readonly trained: boolean;
}
export interface CompareFactorRow {
    /** null＝玩家還沒發現 */
    readonly name: string | null;
    readonly level: number | null;
    readonly from: FactorFrom | null;
    readonly starUp: boolean;
}
export interface LineageCompare {
    readonly mystery: boolean;
    readonly like: CompareSide | null;
    readonly surpass: readonly LayeredStatKey[];
    /** 沒有超過項目時：離爹娘最近的那一項 */
    readonly growing: LayeredStatKey | null;
    readonly stats: readonly CompareStatRow[];
    readonly troops: readonly CompareTroopRow[];
    readonly factors: readonly CompareFactorRow[];
}

const stat = (g: GeneralConfig | undefined, key: LayeredStatKey): number | null => {
    const v = g ? percentStatOf(g, key) : undefined;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
};
const grade = (g: GeneralConfig | undefined, code: string): string | null => {
    const v = g?.troopAptitude?.[code];
    return v && GRADES.indexOf(v) >= 0 ? v : null;
};

/** 三人各自的五維占比；缺任一項就不算 */
function shares(g: GeneralConfig | undefined): number[] | null {
    const values = COMPARE_STATS.map((k) => stat(g, k));
    if (values.some((v) => v === null)) return null;
    const sum = (values as number[]).reduce((a, b) => a + b, 0);
    return sum > 0 ? (values as number[]).map((v) => v / sum) : null;
}

/** 孩子比較像誰；缺一位父母就不下結論 */
export function likeWhom(child: GeneralConfig, father?: GeneralConfig, mother?: GeneralConfig): CompareSide | null {
    const c = shares(child);
    const f = shares(father);
    const m = shares(mother);
    if (!c || !f || !m) return null;
    const gap = (p: number[]): number => c.reduce((a, v, i) => a + Math.abs(v - p[i]), 0);
    const df = gap(f);
    const dm = gap(m);
    if (Math.abs(df - dm) < LIKE_TIE) return 'both';
    return df < dm ? 'father' : 'mother';
}

function higherSide(father: string | null, mother: string | null): CompareSide | null {
    const f = father ? GRADES.indexOf(father) : -1;
    const m = mother ? GRADES.indexOf(mother) : -1;
    if (f < 0 && m < 0) return null;
    return f === m ? 'both' : f > m ? 'father' : 'mother';
}

/** 出生規則：較高者降一階，下限 C、上限 A */
function bornGrade(father: string, mother: string): number {
    const top = Math.max(GRADES.indexOf(father), GRADES.indexOf(mother));
    return Math.max(1, Math.min(3, top - 1));
}

const geneOf = (g: GeneralConfig | undefined, id: string): GeneralGeneConfig | undefined => g?.genes?.find((x) => x.id === id);

export function buildLineageCompare(
    child: GeneralConfig, father: GeneralConfig | undefined, mother: GeneralConfig | undefined,
    playerLevel: number, nameOfGene: (gene: GeneralGeneConfig) => string,
): LineageCompare {
    const flags = (child as { hiddenFlags?: readonly string[] }).hiddenFlags ?? [];
    const mystery = (child as { status?: string }).status === 'Mystery' || flags.indexOf('mystery-phase') >= 0;
    const empty: LineageCompare = { mystery, like: null, surpass: [], growing: null, stats: [], troops: [], factors: [] };
    if (mystery) return empty;

    const stats: CompareStatRow[] = COMPARE_STATS.map((key) => {
        const f = stat(father, key);
        const c = stat(child, key);
        const m = stat(mother, key);
        const over = c !== null && f !== null && m !== null && c > Math.max(f, m) ? c - Math.max(f, m) : null;
        return { key, father: f, child: c, mother: m, over };
    });
    const surpass = stats.filter((r) => r.over !== null).map((r) => r.key as LayeredStatKey);
    let growing: LayeredStatKey | null = null;
    if (surpass.length === 0) {
        let best = Infinity;
        for (const r of stats) {
            if (r.child === null || (r.father === null && r.mother === null)) continue;
            const gap = Math.max(r.father ?? 0, r.mother ?? 0) - r.child;
            if (gap < best) { best = gap; growing = r.key as LayeredStatKey; }
        }
    }
    const luk = (g: GeneralConfig | undefined): { value: number | null; hidden: boolean } => {
        if (!g) return { value: null, hidden: false };
        const open = isLukVisible({ isVisible: (g as { lukVisible?: boolean }).lukVisible });
        const v = (g as { luk?: number }).luk;
        return { value: open && typeof v === 'number' ? v : null, hidden: !open };
    };
    const [lf, lc, lm] = [luk(father), luk(child), luk(mother)];
    // 運氣只列出來，不參與任何比較
    stats.push({ key: 'luk', father: lf.value, child: lc.value, mother: lm.value, over: null, hidden: { father: lf.hidden, child: lc.hidden, mother: lm.hidden } });

    const troops: CompareTroopRow[] = COMPARE_TROOPS.map((code) => {
        const f = grade(father, code);
        const c = grade(child, code);
        const m = grade(mother, code);
        const both = !!f && !!m && !!c;
        return {
            code, father: f, child: c, mother: m,
            over: both && GRADES.indexOf(c!) > Math.max(GRADES.indexOf(f!), GRADES.indexOf(m!)),
            from: c ? higherSide(f, m) : null,
            trained: both && GRADES.indexOf(c!) > bornGrade(f!, m!),
        };
    });

    const factors: CompareFactorRow[] = (child.genes ?? []).map((gene) => {
        // 還沒發現的因子不露名字、星數與來源
        if (!factorMaskView(gene, playerLevel).revealed || gene.isLocked) return { name: null, level: null, from: null, starUp: false };
        const id = gene.id ?? '';
        const f = id ? geneOf(father, id) : undefined;
        const m = id ? geneOf(mother, id) : undefined;
        // 少一位父母時，找不到的來源不能斷定是隔代
        const from: FactorFrom | null = f && m ? 'both' : f ? 'father' : m ? 'mother' : father && mother ? 'other' : null;
        const parentBest = Math.max(f?.level ?? -1, m?.level ?? -1);
        return { name: nameOfGene(gene), level: gene.level ?? null, from, starUp: parentBest >= 0 && (gene.level ?? 0) > parentBest };
    });

    return { mystery, like: likeWhom(child, father, mother), surpass, growing, stats, troops, factors };
}
