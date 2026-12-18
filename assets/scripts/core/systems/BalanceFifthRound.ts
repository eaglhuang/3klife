import balanceJson from '../../../resources/data/balance-fifth-round.json';

/**
 * 名將平衡第五輪定案（暫定）的數值讀取。來源：資料檔 balance-fifth-round.json。
 *
 * 開關 enabled 預設 false：未核准上線前，所有效果函式都回傳「不影響」的中性值（無硬頂、無加成）。
 * 讀不到或型別錯誤一律丟錯（fail-fast），不回退預設值。
 *
 * 純函式，不 import cc。
 */

export interface BalanceFifthRoundConfig {
    readonly enabled: boolean;
    readonly hardCap: number;
    readonly aiHeirPerNth: number;
    readonly startBonus: number;
    readonly strongCardAccel: number;
    readonly aiCompensationCap: number;
    readonly lineageCard: { readonly coefficient: number; readonly starBonusPerStar: number };
}

function requireNumber(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`balance-fifth-round: ${field} 必須是有限數字，收到 ${String(value)}`);
    }
    return value;
}

export function parseBalanceFifthRound(raw: unknown): BalanceFifthRoundConfig {
    const r = raw as Record<string, unknown> | null | undefined;
    if (!r || typeof r !== 'object') throw new Error('balance-fifth-round: 資料為空');
    if (typeof r.enabled !== 'boolean') throw new Error(`balance-fifth-round: enabled 必須是布林，收到 ${String(r.enabled)}`);
    const lineage = (r.lineageCard ?? {}) as Record<string, unknown>;
    const config: BalanceFifthRoundConfig = {
        enabled: r.enabled,
        hardCap: requireNumber(r.hardCap, 'hardCap'),
        aiHeirPerNth: requireNumber(r.aiHeirPerNth, 'aiHeirPerNth'),
        startBonus: requireNumber(r.startBonus, 'startBonus'),
        strongCardAccel: requireNumber(r.strongCardAccel, 'strongCardAccel'),
        aiCompensationCap: requireNumber(r.aiCompensationCap, 'aiCompensationCap'),
        lineageCard: {
            coefficient: requireNumber(lineage.coefficient, 'lineageCard.coefficient'),
            starBonusPerStar: requireNumber(lineage.starBonusPerStar, 'lineageCard.starBonusPerStar'),
        },
    };
    if (config.hardCap < 1) throw new Error(`balance-fifth-round: hardCap 不可小於 1，收到 ${config.hardCap}`);
    if (config.aiHeirPerNth < 1 || !Number.isInteger(config.aiHeirPerNth)) throw new Error('balance-fifth-round: aiHeirPerNth 必須是正整數');
    return config;
}

export const BALANCE_FIFTH_ROUND: BalanceFifthRoundConfig = parseBalanceFifthRound(balanceJson);

/** 硬頂倍率：開關關閉時回 null（表示不套用硬頂）；開啟時回資料值 */
export function balanceHardCap(config: BalanceFifthRoundConfig = BALANCE_FIFTH_ROUND): number | null {
    return config.enabled ? config.hardCap : null;
}

/** AI 繼承者：第 n 人（從 1 起算）是否為繼承者；開關關閉時一律 false */
export function isAiHeirSlot(n: number, config: BalanceFifthRoundConfig = BALANCE_FIFTH_ROUND): boolean {
    if (!config.enabled || !Number.isInteger(n) || n < 1) return false;
    return n % config.aiHeirPerNth === 0;
}

/** AI 補償上限：開關關閉時回 null */
export function balanceAiCompensationCap(config: BalanceFifthRoundConfig = BALANCE_FIFTH_ROUND): number | null {
    return config.enabled ? config.aiCompensationCap : null;
}
