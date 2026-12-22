/**
 * StreetNeedPanelModel.ts — 點街頭武將時小面板的四需求列（純邏輯，無 Cocos 依賴、無中文字串）
 * 資料來自 StreetNeedBook；顯示名稱由 cocos/StreetNeedLabel 負責。
 */
import { NEED_KEYS } from './StreetNeedBook';
import type { NeedKey, NeedValues, StreetNeedConfig } from './StreetNeedBook';

export interface NeedRow {
    need: NeedKey;
    icon: string;
    labelKey: string;
    /** 四捨五入的整數 0..max */
    value: number;
    /** 長條填滿比例 0..1 */
    ratio: number;
    /** 低於 lowThreshold（長條改警示色） */
    low: boolean;
}

/** 面板顯示順序：飽食、精力、名望、志向 */
export const NEED_PANEL_ORDER: readonly NeedKey[] = ['hunger', 'sleep', 'social', 'fun'];

export function buildNeedRows(values: Readonly<NeedValues>, cfg: StreetNeedConfig): NeedRow[] {
    const max = cfg.max > 0 ? cfg.max : 100;
    return NEED_PANEL_ORDER.filter((k) => NEED_KEYS.indexOf(k) >= 0).map((k) => {
        const v = Math.max(0, Math.min(max, values[k]));
        return { need: k, icon: cfg.icons[k], labelKey: cfg.labelKeys[k], value: Math.round(v), ratio: v / max, low: v < cfg.lowThreshold };
    });
}
