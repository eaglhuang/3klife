/**
 * AcademyBondRing — 教官羈絆圈分級（純邏輯，不依賴 cc）。
 *
 * 羈絆 0～39 無圈；40～59 單圈（銀灰細圈）；60～79 雙圈（內深金、外亮金）；80 以上彩圈（五色分段環）。
 * 門檻與色碼寫在 assets/resources/data/academy-bond-rings.json，調整數值不必改程式。
 * 設定缺欄位或格式不對時，該欄位退回本檔預設值，不會因此讓畫面壞掉。
 */
import bondRingJson from '../../../../resources/data/academy-bond-rings.json';

export type BondRingTier = 'none' | 'single' | 'double' | 'rainbow';

export interface BondRingConfig {
    /** 進入該級的最低羈絆值（含） */
    thresholds: { single: number; double: number; rainbow: number };
    single: { color: string };
    double: { inner: string; outer: string };
    /** 彩圈五色，依序沿圓環分段 */
    rainbow: { colors: string[] };
}

export const DEFAULT_BOND_RING_CONFIG: BondRingConfig = {
    thresholds: { single: 40, double: 60, rainbow: 80 },
    single: { color: '#B4B2A9' },
    double: { inner: '#BA7517', outer: '#EF9F27' },
    rainbow: { colors: ['#E24B4A', '#EF9F27', '#97C459', '#378ADD', '#7F77DD'] },
};

const HEX = /^#[0-9A-Fa-f]{6}$/;

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hexOr(v: unknown, fallback: string): string {
    return typeof v === 'string' && HEX.test(v) ? v : fallback;
}

/**
 * 把原始 JSON 整理成可用設定。null／undefined／非物件 → 全用預設。
 * 門檻必須是有限數字且 single ≤ double ≤ rainbow，否則整組門檻退回預設。
 */
export function parseBondRingConfig(raw: unknown): BondRingConfig {
    const d = DEFAULT_BOND_RING_CONFIG;
    if (!isRecord(raw)) return d;
    const th = isRecord(raw.thresholds) ? raw.thresholds : {};
    const { single, double, rainbow } = th;
    const numsOk = [single, double, rainbow].every((n) => typeof n === 'number' && Number.isFinite(n));
    const ordered = numsOk && (single as number) <= (double as number) && (double as number) <= (rainbow as number);
    const thresholds = ordered
        ? { single: single as number, double: double as number, rainbow: rainbow as number }
        : d.thresholds;
    const sg = isRecord(raw.single) ? raw.single : {};
    const db = isRecord(raw.double) ? raw.double : {};
    const rb = isRecord(raw.rainbow) ? raw.rainbow : {};
    const colors = Array.isArray(rb.colors) && rb.colors.length > 0 && rb.colors.every((c) => typeof c === 'string' && HEX.test(c))
        ? (rb.colors as string[])
        : d.rainbow.colors;
    return {
        thresholds,
        single: { color: hexOr(sg.color, d.single.color) },
        double: { inner: hexOr(db.inner, d.double.inner), outer: hexOr(db.outer, d.double.outer) },
        rainbow: { colors: [...colors] },
    };
}

/** 羈絆值對應的圈級；非有限數字視為 0（無圈） */
export function bondRingTier(bond: number, config: BondRingConfig = ACADEMY_BOND_RING_CONFIG): BondRingTier {
    if (!Number.isFinite(bond)) return 'none';
    if (bond >= config.thresholds.rainbow) return 'rainbow';
    if (bond >= config.thresholds.double) return 'double';
    if (bond >= config.thresholds.single) return 'single';
    return 'none';
}

/** 執行期使用的設定（由 academy-bond-rings.json 解析） */
export const ACADEMY_BOND_RING_CONFIG: BondRingConfig = parseBondRingConfig(bondRingJson);
