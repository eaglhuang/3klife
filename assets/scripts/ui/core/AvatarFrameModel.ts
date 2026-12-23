// @spec-source → 頭像框 A 方牌共用元件草稿（總PM 派工 2026-12-23）
/**
 * AvatarFrameModel — 頭像框 A 方牌的純資料與純函式（不依賴 cc，可單獨檢查）。
 *
 * 框色依等階 rarityTier：common＝銅、rare＝銀、epic＝金、legendary＝金加發光、mythic＝彩光。
 * 金與金發光在小尺寸要分得出來：發光版多一圈外層亮環（HALO），寬度與透明度另外給。
 * 等級（將階 0–5）只取整數並夾在範圍內，文字由 avatarFrameLevelText 產生。
 * 性別內框顏色不在這裡算，沿用 core/systems/AvatarTalkHead 的 avatarTalkFrameColor。
 */
import type { GeneralDetailRarityTier } from '../../core/models/GeneralUnit';

export type AvatarFrameKind = 'copper' | 'silver' | 'gold' | 'gold_glow' | 'rainbow';

export interface AvatarFrameStyle {
    readonly kind: AvatarFrameKind;
    /** 主框顏色（彩光時不用，改看 rainbow） */
    readonly ringHex: string;
    /** 彩光的分段色；其他種類為空陣列 */
    readonly rainbowHex: readonly string[];
    /** 是否畫外層發光環 */
    readonly glow: boolean;
    /** 外層發光環顏色（glow 為 false 時不用） */
    readonly haloHex: string;
    /** 外層發光環相對頭像直徑的寬度比例 */
    readonly haloWidthRatio: number;
}

export const AVATAR_FRAME_LEVEL_MIN = 0;
export const AVATAR_FRAME_LEVEL_MAX = 5;

export const AVATAR_FRAME_RAINBOW_HEX: readonly string[] = Object.freeze([
    '#ff5e5e', '#ffb347', '#ffe066', '#7dff8a', '#5ec8ff', '#c08bff',
]);

const STYLES: Readonly<Record<AvatarFrameKind, AvatarFrameStyle>> = Object.freeze({
    copper: { kind: 'copper', ringHex: '#b87333', rainbowHex: [], glow: false, haloHex: '#000000', haloWidthRatio: 0 },
    silver: { kind: 'silver', ringHex: '#c0c6cc', rainbowHex: [], glow: false, haloHex: '#000000', haloWidthRatio: 0 },
    gold: { kind: 'gold', ringHex: '#d4a017', rainbowHex: [], glow: false, haloHex: '#000000', haloWidthRatio: 0 },
    gold_glow: { kind: 'gold_glow', ringHex: '#ffc83d', rainbowHex: [], glow: true, haloHex: '#fff6b0', haloWidthRatio: 0.14 },
    rainbow: { kind: 'rainbow', ringHex: '#ffffff', rainbowHex: AVATAR_FRAME_RAINBOW_HEX, glow: true, haloHex: '#ffffff', haloWidthRatio: 0.12 },
});

const KIND_BY_TIER: Readonly<Record<GeneralDetailRarityTier, AvatarFrameKind>> = Object.freeze({
    common: 'copper',
    rare: 'silver',
    epic: 'gold',
    legendary: 'gold_glow',
    mythic: 'rainbow',
});

/** rarityTier → 框樣式；未知或未給值時用銅框（最低階）。 */
export function avatarFrameStyleOf(rarityTier?: string | null): AvatarFrameStyle {
    const kind = (rarityTier && Object.prototype.hasOwnProperty.call(KIND_BY_TIER, rarityTier))
        ? KIND_BY_TIER[rarityTier as GeneralDetailRarityTier]
        : 'copper';
    return STYLES[kind];
}

/** 將階夾在 0–5 之間並取整；NaN 或未給值當 0。 */
export function clampAvatarFrameLevel(level?: number | null): number {
    if (level === undefined || level === null || !Number.isFinite(level)) return AVATAR_FRAME_LEVEL_MIN;
    return Math.min(AVATAR_FRAME_LEVEL_MAX, Math.max(AVATAR_FRAME_LEVEL_MIN, Math.trunc(level)));
}

/** 角落數字要顯示的文字，例如 3 → "3"。 */
export function avatarFrameLevelText(level?: number | null): string {
    return String(clampAvatarFrameLevel(level));
}
