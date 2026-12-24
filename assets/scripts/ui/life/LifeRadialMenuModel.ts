/**
 * LifeRadialMenuModel — 大街點人物的圓形選單（純邏輯，不依賴 cc、無中文）
 *
 * 版面座標＝場景中心為原點、y 往上。按鈕排在頭的左右兩欄，水平上永遠不蓋到頭；
 * 貼邊時兩欄改排到同一側，整組上下夾在畫面內。
 */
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

export function radialLayout(i: RadialLayoutInput): RadialLayout {
    const d = Math.round(Math.min(i.w, i.h) * 0.2);
    const gap = Math.round(d * 0.1);
    const step = d + gap;
    const off = i.headR + d / 2 + gap;
    const left = -i.w / 2 + d / 2;
    const right = i.w / 2 - d / 2;
    let cols = [i.headX - off, i.headX + off];
    if (cols[0] < left) cols = [i.headX + off, i.headX + off + step];
    else if (cols[1] > right) cols = [i.headX - off - step, i.headX - off];
    const minY = -i.h / 2 + i.bottom + d / 2 + step * 2;
    const maxY = i.h / 2 - i.top - d / 2;
    const y0 = Math.min(maxY, Math.max(minY, i.headY));
    const at = (id: RadialAction, col: number, row: number): RadialButtonPos => ({ id, x: cols[col], y: y0 - step * row });
    return { d, buttons: [at('chat', 0, 0), at('gift', 1, 0), at('eat', 0, 1), at('spar', 1, 1), at('file', 1, 2), at('cancel', 0, 2)] };
}
