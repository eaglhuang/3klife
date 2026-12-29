/**
 * ArtifactEnhance — 神器強化計算（純邏輯，不依賴 cc，不接畫面、不寫存檔）。
 *
 * 輸入：神器等級、武將對應技能等級、店鋪等級。
 * 輸出：成功率（上限 successCap）、暴擊率（技能等級 × critPerSkillLevel）、成功／失敗結果。
 *
 * 規則（v67 預做，數字全在 assets/resources/data/artifact-enhance.provisional.json）：
 * - 成功率 = clamp(基礎成功率[神器等級] + 技能等級 × skillSuccessBonusPerLevel + 店鋪加成[店鋪等級], 0, successCap)。
 * - 暴擊率 = 技能等級 × critPerSkillLevel（總PM 指定）。
 * - 每次強化消耗材料 materialCostByLevel[神器等級]。
 * - 亂數由呼叫端傳入，順序固定：先擲成功（r < 成功率 即成功），再擲暴擊（r < 暴擊率 即暴擊）。
 * - 成功：神器等級 +1（不超過最高級）。失敗：等級不變，不掉級、不壞。
 * - 暴擊：退回材料 floor(材料 ÷ 2)，實際消耗 = 材料 − 退回量（即 ceil(材料 ÷ 2)）。暴擊與成功／失敗獨立，兩種結果都適用。
 * - 已達最高級的神器不能再強化（reason: 'max_level'）。
 * - 非法輸入（NaN、非整數、負數、超過上限）回 reason: 'invalid_input'，不丟錯。
 */
import artifactEnhanceJson from '../../../resources/data/artifact-enhance.provisional.json';

export interface ArtifactEnhanceConfig {
    readonly maxArtifactLevel: number;
    readonly maxSkillLevel: number;
    readonly maxShopLevel: number;
    readonly successCap: number;
    /** 下標 = 目前神器等級（0 ～ maxArtifactLevel − 1） */
    readonly baseSuccessByLevel: readonly number[];
    readonly skillSuccessBonusPerLevel: number;
    /** 下標 = 店鋪等級（0 ～ maxShopLevel） */
    readonly shopSuccessBonusByLevel: readonly number[];
    readonly critPerSkillLevel: number;
    /** 下標 = 目前神器等級（0 ～ maxArtifactLevel − 1） */
    readonly materialCostByLevel: readonly number[];
}

export interface ArtifactEnhanceInput {
    /** 神器目前等級，整數 0 ～ maxArtifactLevel */
    readonly artifactLevel: number;
    /** 武將對應技能等級，整數 0 ～ maxSkillLevel */
    readonly skillLevel: number;
    /** 店鋪等級，整數 0 ～ maxShopLevel */
    readonly shopLevel: number;
}

export type ArtifactEnhanceRejectReason = 'invalid_input' | 'max_level';

export type ArtifactEnhanceRejected = { ok: false; reason: ArtifactEnhanceRejectReason; message: string };

export type ArtifactEnhanceChanceResult =
    | { ok: true; successRate: number; critRate: number }
    | ArtifactEnhanceRejected;

export type ArtifactEnhanceResult =
    | ArtifactEnhanceRejected
    | {
          ok: true;
          successRate: number;
          critRate: number;
          success: boolean;
          crit: boolean;
          levelBefore: number;
          levelAfter: number;
          materialCost: number;
          materialRefund: number;
          materialSpent: number;
      };

/** 預設設定（來自 artifact-enhance.provisional.json）。 */
export const ARTIFACT_ENHANCE_CONFIG = artifactEnhanceJson as unknown as ArtifactEnhanceConfig;

function isInt(v: unknown, min: number, max: number): v is number {
    return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

/** 四捨五入到小數第四位，避免浮點誤差（0.04 × 3 = 0.12000000000000001）。 */
function round4(x: number): number {
    return Math.round(x * 10000) / 10000;
}

function checkInput(input: ArtifactEnhanceInput, config: ArtifactEnhanceConfig): ArtifactEnhanceRejected | null {
    if (!isInt(input.artifactLevel, 0, config.maxArtifactLevel)) {
        return { ok: false, reason: 'invalid_input', message: `神器等級須為 0～${config.maxArtifactLevel} 的整數，收到 ${input.artifactLevel}` };
    }
    if (!isInt(input.skillLevel, 0, config.maxSkillLevel)) {
        return { ok: false, reason: 'invalid_input', message: `技能等級須為 0～${config.maxSkillLevel} 的整數，收到 ${input.skillLevel}` };
    }
    if (!isInt(input.shopLevel, 0, config.maxShopLevel)) {
        return { ok: false, reason: 'invalid_input', message: `店鋪等級須為 0～${config.maxShopLevel} 的整數，收到 ${input.shopLevel}` };
    }
    if (input.artifactLevel === config.maxArtifactLevel) {
        return { ok: false, reason: 'max_level', message: '神器已達最高級，不能再強化' };
    }
    return null;
}

/** 只算機率，不擲骰。 */
export function enhanceChance(
    input: ArtifactEnhanceInput,
    config: ArtifactEnhanceConfig = ARTIFACT_ENHANCE_CONFIG,
): ArtifactEnhanceChanceResult {
    const bad = checkInput(input, config);
    if (bad) return bad;
    const base = config.baseSuccessByLevel[input.artifactLevel];
    const shop = config.shopSuccessBonusByLevel[input.shopLevel];
    const raw = base + input.skillLevel * config.skillSuccessBonusPerLevel + shop;
    const successRate = round4(Math.min(config.successCap, Math.max(0, raw)));
    const critRate = round4(input.skillLevel * config.critPerSkillLevel);
    return { ok: true, successRate, critRate };
}

function checkRoll(r: number): number {
    if (typeof r !== 'number' || !Number.isFinite(r) || r < 0 || r >= 1) {
        throw new Error(`enhanceArtifact：亂數必須在 [0, 1) 之間，收到 ${r}`);
    }
    return r;
}

/**
 * 強化一次。rng 每次呼叫回傳 [0, 1)；本函式固定呼叫兩次（先成功、後暴擊）。
 * 同一組 rng 輸出與同一輸入必得同一結果（可重現）。
 */
export function enhanceArtifact(
    input: ArtifactEnhanceInput,
    rng: () => number,
    config: ArtifactEnhanceConfig = ARTIFACT_ENHANCE_CONFIG,
): ArtifactEnhanceResult {
    const chance = enhanceChance(input, config);
    if ('reason' in chance) return chance;

    const success = checkRoll(rng()) < chance.successRate;
    const crit = checkRoll(rng()) < chance.critRate;

    const materialCost = config.materialCostByLevel[input.artifactLevel];
    const materialRefund = crit ? Math.floor(materialCost / 2) : 0;
    const materialSpent = materialCost - materialRefund;
    const levelBefore = input.artifactLevel;
    const levelAfter = success ? Math.min(config.maxArtifactLevel, levelBefore + 1) : levelBefore;

    return {
        ok: true,
        successRate: chance.successRate,
        critRate: chance.critRate,
        success,
        crit,
        levelBefore,
        levelAfter,
        materialCost,
        materialRefund,
        materialSpent,
    };
}
