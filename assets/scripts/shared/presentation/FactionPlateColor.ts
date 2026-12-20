/**
 * FactionPlateColor.ts — 勢力色票（線6 第一步，PROG-2-12576）
 * 純資料，不 import cc；接線待 12533 收尾與 LifeProtoScene 解鎖後另開。
 */

export type FactionStance = 'self' | 'ally' | 'neutral' | 'hostile';

export interface PlateColor {
    readonly r: number;
    readonly g: number;
    readonly b: number;
    readonly a: number;
}

export const PLATE_COLORS: Readonly<Record<FactionStance, PlateColor>> = Object.freeze({
    self: { r: 70, g: 130, b: 230, a: 255 },
    ally: { r: 80, g: 190, b: 110, a: 255 },
    neutral: { r: 210, g: 210, b: 205, a: 255 },
    hostile: { r: 220, g: 70, b: 70, a: 255 },
});

export function resolvePlateColor(stance: FactionStance): PlateColor {
    return PLATE_COLORS[stance];
}
