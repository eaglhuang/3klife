/** 統軍加成預覽開關（1231b 接戰場）。預設關；預覽模式用網址參數 ?troopCommand=1 開。測試可覆寫開關與設定。 */
import { previewSearch } from '../systems/PreviewUrl';
import { TROOP_COMMAND_CONFIG, troopCommandEnabled, type TroopCommandConfig } from '../systems/TroopCommandBonus';

let enabledOverride: boolean | null = null;
let configOverride: TroopCommandConfig | null = null;

/** 測試用；null＝照網址參數 */
export function setTroopCommandOverride(value: boolean | null): void {
    enabledOverride = value;
}

/** 測試用（試係數）；null＝用正式資料檔 */
export function setTroopCommandConfigOverride(config: TroopCommandConfig | null): void {
    configOverride = config;
}

export function troopCommandOn(): boolean {
    if (enabledOverride !== null) return enabledOverride;
    try {
        // previewSearch 只在預覽建置回傳網址，打包版一律得到空字串
        return troopCommandEnabled(true, previewSearch());
    } catch {
        return false;
    }
}

export function troopCommandConfig(): TroopCommandConfig {
    return configOverride ?? TROOP_COMMAND_CONFIG;
}
