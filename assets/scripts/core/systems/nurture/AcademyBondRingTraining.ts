/**
 * AcademyBondRingTraining — 教官羈絆圈（40／60／80）對應的訓練加成（純邏輯，不依賴 cc；PROG-2-12620）。
 *
 * - 圈級門檻：單圈、雙圈取自 academy-bond-rings.json（畫面同一份）；彩圈門檻取引擎的同門特訓門檻
 *   （academy-mentor-training-config.json resonance.bondMin），這樣畫面的彩圈與引擎的友情訓練永遠同一個值。
 * - 單圈／雙圈加成數字在 academy-bond-ring-training.json（PM 暫定），旗標 enabled 預設關。
 * - 彩圈已有既有的友情訓練加成，這裡不再疊；彩圈沒亮時退回雙圈的加成。
 * 引擎（stationAcademyCourses）與畫面預覽都走 stationAcademyCourses，所以預覽的 +N 與實際訓練相同。
 */
import trainingJson from '../../../../resources/data/academy-bond-ring-training.json';
import { ACADEMY_BOND_RING_CONFIG, type BondRingTier } from './AcademyBondRing';
import { SAME_SCHOOL_BOND_MIN } from './AcademySameSchoolTraining';

export interface BondRingTrainingConfig {
    enabled: boolean;
    singlePct: number;
    doublePct: number;
}

export function parseBondRingTrainingConfig(raw: unknown): BondRingTrainingConfig {
    const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const pct = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? Math.floor(v) : 0);
    return { enabled: r.enabled === true, singlePct: pct(r.singlePct), doublePct: pct(r.doublePct) };
}

/** 執行期設定；測試可直接改 enabled 來開關 */
export const ACADEMY_BOND_RING_TRAINING: BondRingTrainingConfig = parseBondRingTrainingConfig(trainingJson);

/** 訓練用的圈級：單圈／雙圈取畫面設定，彩圈取引擎門檻 */
export function trainingRingTier(bond: number): BondRingTier {
    if (!Number.isFinite(bond)) return 'none';
    if (bond >= SAME_SCHOOL_BOND_MIN) return 'rainbow';
    if (bond >= ACADEMY_BOND_RING_CONFIG.thresholds.double) return 'double';
    if (bond >= ACADEMY_BOND_RING_CONFIG.thresholds.single) return 'single';
    return 'none';
}

/**
 * 羈絆圈給的訓練加成（百分點）。旗標關回 0；彩圈已亮（引擎既有友情訓練）回 0，不重複疊。
 */
export function bondRingTrainPct(bond: number, rainbowLit: boolean, config: BondRingTrainingConfig = ACADEMY_BOND_RING_TRAINING): number {
    if (!config.enabled) return 0;
    const tier = trainingRingTier(bond);
    if (tier === 'rainbow') return rainbowLit ? 0 : config.doublePct;
    if (tier === 'double') return config.doublePct;
    if (tier === 'single') return config.singlePct;
    return 0;
}
