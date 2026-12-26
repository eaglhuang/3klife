/**
 * LifeRadialMenuModel — 大街點人物的圓形選單（純邏輯，不依賴 cc、無中文）
 *
 * 版面座標＝場景中心為原點、y 往上。整組固定在右下角（直拿拇指好按），不蓋底部人物卡與底欄。
 */
import { cssUnit } from './LifeSlotSkip';

export type RadialAction = 'chat' | 'gift' | 'eat' | 'spar' | 'file' | 'cancel';

export const RADIAL_ACTIONS: readonly RadialAction[] = ['chat', 'gift', 'eat', 'spar', 'file', 'cancel'];

/** 選單最多開多久（秒）；加上打招呼的收尾仍在「互動 ≤15 秒」內 */
export const RADIAL_MENU_MAX_SEC = 12;

/** 玩家↔武將的既有友誼行為（friendship-action-weights.json；兩者都是每季 2 次） */
export const RADIAL_FRIENDSHIP_ID: Readonly<Record<'eat' | 'spar', string>> = {
    eat: 'life_auto_eat_together',
    spar: 'life_auto_greet', // 表裡沒有每季 2 次的切磋行為，暫借打招呼
};

export interface RadialLayoutInput {
    w: number;
    h: number;
    headX: number;
    headY: number;
    headR: number;
    /** 底部保留高度（底欄按鈕）、頂部保留高度 */
    bottom: number;
    top: number;
}

export interface RadialButtonPos { id: RadialAction; x: number; y: number }

export interface RadialLayout { d: number; buttons: RadialButtonPos[] }

/** 按鈕直徑、間距、貼邊距離（螢幕 CSS px） */
export const RADIAL_D_CSS = 60;
const GAP_CSS = 8;
const MARGIN_CSS = 12;

/** 固定排在右下角（三欄兩排），在底部保留區之上；取消永遠是右下那一格 */
export function radialLayout(i: RadialLayoutInput): RadialLayout {
    const u = cssUnit(i.w, i.h);
    const d = Math.round(RADIAL_D_CSS * u);
    const step = d + GAP_CSS * u;
    const margin = MARGIN_CSS * u;
    const right = i.w / 2 - margin - d / 2;
    const y0 = Math.min(i.h / 2 - i.top - d / 2 - step, -i.h / 2 + i.bottom + margin + d / 2);
    const at = (id: RadialAction, col: number, row: number): RadialButtonPos => ({ id, x: right - step * (2 - col), y: y0 + step * row });
    return { d, buttons: [at('chat', 0, 1), at('gift', 1, 1), at('eat', 2, 1), at('spar', 0, 0), at('file', 1, 0), at('cancel', 2, 0)] };
}
