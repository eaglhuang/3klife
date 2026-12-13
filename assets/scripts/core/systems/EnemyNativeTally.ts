// @spec-source → 兵種（虎符）系統 shard-a 規則 7（敵方天生裝備）、規則 8（招降後隨身虎符移交）
/**
 * EnemyNativeTally — 敵方名將天生虎符（純邏輯，不依賴 cc）
 *
 * 規格：敵方（AI）武將星級達三星以上，天生自動裝備並帶著對應虎符出戰；每將限一個。
 * 對照表與開關在 resources/data/enemy-native-tallies.json，本模組只做查表與判定。
 *
 * 星級來源：generals.json 沒有獨立「星級」欄位，採 rarityTier 推得（見 JSON 的 $note），保守解讀。
 */
import nativeTallyData from '../../../resources/data/enemy-native-tallies.json';

export interface EnemyNativeTallyEntry {
    generalId: string;
    star: number;
    tacticId: string;
}

export interface EnemyNativeTallyConfig {
    enabled: boolean;
    minStar: number;
    entries: readonly EnemyNativeTallyEntry[];
}

export const ENEMY_NATIVE_TALLY_CONFIG: EnemyNativeTallyConfig = nativeTallyData as EnemyNativeTallyConfig;

/** 查敵將的天生虎符（tacticId）；開關關閉、星級不足、沒有對照時回 null */
export function nativeTallyTacticOf(
    generalId: string,
    config: EnemyNativeTallyConfig = ENEMY_NATIVE_TALLY_CONFIG,
): string | null {
    if (!config.enabled) return null;
    const entry = config.entries.find((item) => item.generalId === generalId);
    if (!entry || entry.star < config.minStar) return null;
    return entry.tacticId;
}
