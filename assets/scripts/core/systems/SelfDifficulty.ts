// [自選難度] 玩家自選戰鬥難度的規則層（純函式，不依賴 cc）。
// 規則（使用者裁定）：玩家自選難度時關掉「戰力拉平」，敵方主將能力直接乘該難度倍數；
// 沒有自選難度的地方完全維持原規則（AiPowerMatch 拉平、關卡難度、原獎勵）。
// 與 aiDifficulty 的差別：aiDifficulty 是關卡或系統指定的 AI 難度（會參與戰力拉平）；
// selfDifficulty 是玩家主動選的難度（不拉平，獎勵依倍數調整）。

/** 功能開關：預設關閉。給使用者看過畫面才開。 */
export const SELF_DIFFICULTY_ENABLED = false;

/** 可自選的難度（不含 hell） */
export const SELF_DIFFICULTY_IDS = ['easy', 'normal', 'hard', 'nightmare'] as const;

export type SelfDifficulty = (typeof SELF_DIFFICULTY_IDS)[number];

/**
 * 解析玩家自選難度。功能關閉、或字串不是可自選的四個難度（含 hell）時回傳 null。
 * 回傳 null 時呼叫端走原本規則。
 */
export function resolveSelfDifficulty(
    raw: string | null | undefined,
    enabled: boolean = SELF_DIFFICULTY_ENABLED,
): SelfDifficulty | null {
    if (!enabled) return null;
    if (typeof raw !== 'string') return null;
    return (SELF_DIFFICULTY_IDS as readonly string[]).includes(raw) ? (raw as SelfDifficulty) : null;
}

/** 自選難度的獎勵倍數（糧草、黃金、武將經驗、掉落機率共用）；沒有自選難度為 1 */
export function selfDifficultyRewardMul(difficulty: SelfDifficulty | null): number {
    switch (difficulty) {
        case 'easy': return 0.7;
        case 'hard': return 1.3;
        case 'nightmare': return 1.6;
        case 'normal':
        case null:
        default:
            return 1;
    }
}

/**
 * 糧草、黃金、經驗乘倍數後取整：Math.round；原值大於 0 時至少 1（避免小數被四捨五入成 0）。
 * 原值為 0 或倍數為 1 時原值回傳（不動既有數字）。
 */
export function scaleRewardAmount(value: number, mul: number): number {
    if (mul === 1 || value <= 0) return value;
    return Math.max(1, Math.round(value * mul));
}

/**
 * 掉落機率乘倍數，夾在 0 ～ chanceCap。倍數為 1 時原值回傳（連上限都不動）。
 */
export function scaleLootChance(chance: number, mul: number, chanceCap: number): number {
    if (mul === 1) return chance;
    return Math.min(chanceCap, Math.max(0, chance * mul));
}
