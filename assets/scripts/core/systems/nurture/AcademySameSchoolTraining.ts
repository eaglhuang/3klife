import mentorTrainingJson from '../../../../resources/data/academy-mentor-training-config.json';

/**
 * 同門特訓（羈絆橘條）。對應規格 §4 P1「羈絆橘條 → 同門特訓（教官羈絆 80）」。
 *
 * 數值來源：assets/resources/data/academy-mentor-training-config.json 的 resonance 區塊
 * （PROG-2-10496）。與 YingchuanAcademy.ts 共鳴判定用同一份資料，不另立門檻。
 * bonusPct 為百分比倍率：100 = 不加成，165 = ×1.65（與 YingchuanAcademy 的語意一致，見 JSON _note）。
 *
 * 純函式，不 import cc。
 */

export interface SameSchoolTrainingConfig {
    /** 教官羈絆達到此值才解鎖同門特訓（規格 §4 P1：教官羈絆 80） */
    readonly bondMin: number;
    /** 達標時的訓練倍率，百分比整數（165 = ×1.65） */
    readonly bonusPct: number;
}

/**
 * 解析並驗證同門特訓設定。讀不到或型別錯誤一律丟錯（fail-fast），不回退預設值。
 * 規格 §4 P1：門檻必須取自 JSON，不可寫死。
 */
export function parseSameSchoolConfig(raw: unknown): SameSchoolTrainingConfig {
    const resonance = (raw as { resonance?: { bondMin?: unknown; bonusPct?: unknown } } | null | undefined)?.resonance;
    const bondMin = resonance?.bondMin;
    const bonusPct = resonance?.bonusPct;
    if (typeof bondMin !== 'number' || !Number.isFinite(bondMin)) {
        throw new Error(`academy-mentor-training-config: resonance.bondMin 必須是有限數字，收到 ${String(bondMin)}`);
    }
    // PM 裁定 12/07（暫定，傳承專家代裁）：門檻下限為 0，負數門檻無意義，直接拒讀。
    if (bondMin < 0) {
        throw new Error(`academy-mentor-training-config: resonance.bondMin 不可為負數，收到 ${bondMin}`);
    }
    if (typeof bonusPct !== 'number' || !Number.isFinite(bonusPct) || bonusPct < 100) {
        throw new Error(`academy-mentor-training-config: resonance.bonusPct 必須是不小於 100 的有限數字，收到 ${String(bonusPct)}`);
    }
    return { bondMin, bonusPct };
}

/** 同門特訓設定（自 academy-mentor-training-config.json 讀取，載入時即驗證） */
export const SAME_SCHOOL_TRAINING: SameSchoolTrainingConfig = parseSameSchoolConfig(mentorTrainingJson);

/** 同門特訓門檻（規格 §4 P1：教官羈絆 80，數值以 JSON 為準） */
export const SAME_SCHOOL_BOND_MIN: number = SAME_SCHOOL_TRAINING.bondMin;

/** 同門特訓達標加成（百分比整數，取自 JSON） */
export const SAME_SCHOOL_BONUS_PCT: number = SAME_SCHOOL_TRAINING.bonusPct;

/**
 * 規格 §4 P1：教官羈絆是否達同門特訓門檻。
 * bond 非有限數（NaN、Infinity 等）一律回 false。
 */
export function isSameSchoolReady(bond: number): boolean {
    if (!Number.isFinite(bond)) return false;
    return bond >= SAME_SCHOOL_BOND_MIN;
}

/**
 * 規格 §4 P1：同門特訓加成百分比。達標回傳 JSON 的 bonusPct，未達標回 0。
 */
export function sameSchoolBonusPct(bond: number): number {
    return isSameSchoolReady(bond) ? SAME_SCHOOL_BONUS_PCT : 0;
}

/**
 * 規格 §4 P1：套用同門特訓加成到基礎增益，四捨五入到整數。
 * 未達標回傳原值。
 *
 * 注意：公式為 baseGain × bonusPct / 100，不是 baseGain × (1 + bonusPct / 100)。
 * bonusPct 已是倍率百分比（165 = ×1.65），與 AcademyTrainingEngine 的 mentor.bonusPct 語意一致，
 * 若再加 1 會變成 ×2.65，與 JSON 說明不符。
 */
export function applySameSchoolBonus(baseGain: number, bond: number): number {
    if (!isSameSchoolReady(bond)) return baseGain;
    return Math.round((baseGain * SAME_SCHOOL_BONUS_PCT) / 100);
}
