/**
 * Renown.ts — 玩家名聲（0～100）純邏輯。
 *
 * 規格：doc_spec_1596 §5.12（毀約 −30、攻打盟友 −40；系統不存在時先記 renownPending）。
 * 目前 master 的 `resources.fame`（GameSession）是另一套經濟資源（上限 2000），
 * 單將的 GeneralRankProgress 也是武將個人名聲，兩者都不是 0～100 的外交名聲，故另開本檔。
 * 數值在 assets/resources/data/world-stage/renown-tuning.json（全部暫定）。
 * 不含畫面與存檔接線；接線點見 PR 描述。
 */
import tuningJson from '../../../../resources/data/world-stage/renown-tuning.json';

export type RenownSource = 'betrayAlliance' | 'attackAlly' | 'battleWin' | 'beautyContestRank';

export interface RenownTermBand {
    readonly minRenown: number;
    readonly term: number;
}

export interface RenownTuning {
    readonly min: number;
    readonly max: number;
    readonly startValue: number;
    readonly sourceDelta: {
        readonly betrayAlliance: number;
        readonly attackAlly: number;
        readonly battleWin: number;
        readonly beautyContestRank: Readonly<Record<string, number>>;
    };
    readonly reasonKey: Readonly<Record<RenownSource, string>>;
    readonly termBands: readonly RenownTermBand[];
}

export function renownTuning(): RenownTuning {
    return tuningJson as RenownTuning;
}

function toFiniteOr(value: unknown, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** 夾到 0～100 並四捨五入成整數；非數字（NaN、undefined）回傳起始值。 */
export function clampRenown(value: unknown): number {
    const t = renownTuning();
    const n = toFiniteOr(value, t.startValue);
    return Math.min(t.max, Math.max(t.min, Math.round(n)));
}

/** 存檔讀回時正規化：字串數字也接受；缺欄位或壞值用起始值。 */
export function normalizeRenownSave(raw: unknown): number {
    if (typeof raw === 'string' && raw.trim() !== '') return clampRenown(Number(raw));
    return clampRenown(raw);
}

/** 加減名聲，結果一律夾在 0～100。 */
export function applyRenownChange(current: number, delta: number): number {
    return clampRenown(clampRenown(current) + toFiniteOr(delta, 0));
}

/** 單一來源的名聲變化量。beautyContestRank 只在 1～3 名有值，其餘為 0。 */
export function renownDeltaFor(source: RenownSource, rank?: number): number {
    const d = renownTuning().sourceDelta;
    switch (source) {
        case 'betrayAlliance': return d.betrayAlliance;
        case 'attackAlly': return d.attackAlly;
        case 'battleWin': return d.battleWin;
        case 'beautyContestRank': {
            const key = rank === 1 || rank === 2 || rank === 3 ? String(rank) : 'other';
            return toFiniteOr(d.beautyContestRank[key], 0);
        }
        default: return 0;
    }
}

/** 名聲來源的顯示文字 key（RENOWN. 前綴，文字檔另行新增）。 */
export function renownReasonKey(source: RenownSource): string {
    return renownTuning().reasonKey[source];
}

/**
 * 名聲對外交的答應率加減值（結盟與請援共用）。
 * 依 termBands 取「minRenown ≤ 名聲」中最高的一階；回傳值為小數（+0.05 = 加 5 個百分點）。
 */
export function renownTermFor(renown: number): number {
    const bands = renownTuning().termBands;
    const r = clampRenown(renown);
    let term = bands.length > 0 ? bands[0].term : 0;
    for (const band of bands) {
        if (r >= band.minRenown) term = band.term;
    }
    return term;
}
