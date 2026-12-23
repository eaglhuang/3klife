// @spec-source → 內政新畫面設計（PROG-2-12384）；任務新畫面（PROG-2-12393）
/**
 * PickerRarity — 選人名單格子共用的稀有度與停用原因。純邏輯，不依賴 cc。
 *
 * 內政主畫面與任務詳情兩處共用，不各寫一份。等階來源只有 core/gacha/GachaRarity 的 inferRarityTier。
 */
import type { GeneralConfig, GeneralDetailRarityTier } from '../../core/models/GeneralUnit';
import { inferRarityTier } from '../../core/gacha/GachaRarity';

/** 用武將 id 取設定算等階；查不到回最低階（銅）並警告 */
export function pickerRarityTierOf(id: string, find: ((id: string) => GeneralConfig | undefined) | undefined): GeneralDetailRarityTier {
    const general = find?.(id);
    if (!general) {
        console.warn(`[PickerRarity] 查不到武將設定 id=${id}，頭像框改用銅色`);
        return 'common';
    }
    return inferRarityTier(general);
}

/** 不可點的格子要有原因：已有就直接用；缺了用通用提示並警告 */
export function pickerDimReason(id: string, reason: string, fallback: string): string {
    if (reason) return reason;
    console.warn(`[PickerRarity] 不可點的格子缺停用原因 id=${id}，改用通用提示`);
    return fallback;
}
