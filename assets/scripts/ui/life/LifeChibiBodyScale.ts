/**
 * LifeChibiBodyScale — Q 版全身圖的身高修正（純函式，不依賴 cc）
 *
 * 圖檔一律裁到最外緣（含長矛、翎毛、高冠），直接照圖高縮放時帶長兵器的人身體會偏小。
 * 本檔用 data/life-chibi-body-scale.json 記的頭頂與腳底位置換算，讓每個人身體一樣高、腳踩在同一條線。
 * 店內、大街、戰場共用同一份表；沒列到的圖不修正。
 */
export interface ChibiBody { readonly head: number; readonly foot: number; readonly centerX: number }
export interface ChibiBodyFile { readonly refBody: number; readonly bodies: Readonly<Record<string, ChibiBody>> }

/** scale＝整張圖高再乘的倍數；footDrop＝腳底以下的留白占圖高比例；centerX＝身體中線在圖寬的位置 */
export interface ChibiBodyFit { readonly scale: number; readonly footDrop: number; readonly centerX: number }

const NO_FIT: ChibiBodyFit = { scale: 1, footDrop: 0, centerX: 0.5 };

/** path 可以是完整資源路徑（有無 /texture 都行）或圖檔名，例：sprites/generals/chibi/yu_jin_chibi */
export function chibiBodyFit(file: ChibiBodyFile, path: string): ChibiBodyFit {
    const name = path.replace(/\/(texture|spriteFrame)$/, '').split('/').pop()!.replace(/_chibi$/, '');
    const b = Object.prototype.hasOwnProperty.call(file.bodies, name) ? file.bodies[name] : null;
    if (!b || !(b.foot > b.head)) return NO_FIT;
    return { scale: file.refBody / (b.foot - b.head), footDrop: 1 - b.foot, centerX: b.centerX };
}
