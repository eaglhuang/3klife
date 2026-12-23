// @spec-source → 頭像框 A 方牌共用元件草稿（總PM 派工 2026-12-23）
/**
 * AvatarFrameModel — 頭像框 A 方牌的純資料與純函式（不依賴 cc，可單獨檢查）。
 *
 * 所有色碼、比例、數字樣式集中在 AVATAR_FRAME_TABLE 這一張表；元件（AvatarFrame.ts）只讀這張表，
 * 示意圖與實機用同一組數值。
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

/**
 * 唯一的常數表。顏色是 #rrggbb；比例都是相對「頭像直徑 size」。
 * - kindByTier：rarityTier（武將稀有度）→ 框種類。不是圈上的 0–5 等級。
 * - styles：各框種類的顏色與發光設定
 * - dimHex：變暗時乘上的顏色（白色為不變）；套用到頭像、框、角落數字、名字
 * - level：角落數字（將階）的位置、底圓、描邊、字級
 */
export const AVATAR_FRAME_TABLE = Object.freeze({
    kindByTier: Object.freeze({
        common: 'copper',
        rare: 'silver',
        epic: 'gold',
        legendary: 'gold_glow',
        mythic: 'rainbow',
    }) as Readonly<Record<GeneralDetailRarityTier, AvatarFrameKind>>,
    styles: Object.freeze({
        copper: { kind: 'copper', ringHex: '#b87333', rainbowHex: [], glow: false, haloHex: '#000000', haloWidthRatio: 0 },
        silver: { kind: 'silver', ringHex: '#c0c6cc', rainbowHex: [], glow: false, haloHex: '#000000', haloWidthRatio: 0 },
        gold: { kind: 'gold', ringHex: '#d4a017', rainbowHex: [], glow: false, haloHex: '#000000', haloWidthRatio: 0 },
        gold_glow: { kind: 'gold_glow', ringHex: '#ffc83d', rainbowHex: [], glow: true, haloHex: '#fff6b0', haloWidthRatio: 0.14 },
        rainbow: { kind: 'rainbow', ringHex: '#ffffff', rainbowHex: ['#ff5e5e', '#ffb347', '#ffe066', '#7dff8a', '#5ec8ff', '#c08bff'], glow: true, haloHex: '#ffffff', haloWidthRatio: 0.12 },
    }) as Readonly<Record<AvatarFrameKind, AvatarFrameStyle>>,
    /** 變暗：每個色道乘上這個值（120 / 255，與 GeneralRingAvatar 相同） */
    dimHex: '#787878',
    /** 主框寬、臉的比例、性別內框寬 */
    ringRatio: 0.07,
    faceRatio: 0.8,
    genderRingRatio: 0.035,
    /** 彩光分段數 */
    rainbowSegments: 6,
    level: Object.freeze({
        /** 角落數字的圓心位置（相對 size，x 向右、y 向下為負） */
        centerX: 0.42,
        centerY: -0.42,
        /** 底圓直徑 ÷ size */
        badgeRatio: 0.34,
        badgeHex: '#1d1a14',
        /** 底圓描邊寬 ÷ size，描邊色 */
        strokeRatio: 0.025,
        strokeHex: '#ffe9a8',
        /** 字級 ÷ size，字色 */
        fontRatio: 0.22,
        textHex: '#ffffff',
        /** 文字描邊（Label.enableOutline）寬度 ÷ size */
        outlineRatio: 0.03,
        outlineHex: '#000000',
    }),
    name: Object.freeze({
        fontRatio: 0.16,
        textHex: '#ffffff',
        /** 名字 Label 的位置 ÷ size（y 向下為負） */
        offsetY: -0.38,
    }),
});

/** 將階夾在 0–5 之間並取整；NaN 或未給值當 0。 */
export function clampAvatarFrameLevel(level?: number | null): number {
    if (level === undefined || level === null || !Number.isFinite(level)) return AVATAR_FRAME_LEVEL_MIN;
    return Math.min(AVATAR_FRAME_LEVEL_MAX, Math.max(AVATAR_FRAME_LEVEL_MIN, Math.trunc(level)));
}

/**
 * rarityTier → 框樣式（對應表在 AVATAR_FRAME_TABLE.kindByTier）：
 * common→銅、rare→銀、epic→金、legendary→金加發光、mythic→彩光。
 * 未知或未給值時用銅框（最低階）。
 */
export function avatarFrameStyleOf(rarityTier?: string | null): AvatarFrameStyle {
    const kind = (rarityTier && Object.prototype.hasOwnProperty.call(AVATAR_FRAME_TABLE.kindByTier, rarityTier))
        ? AVATAR_FRAME_TABLE.kindByTier[rarityTier as GeneralDetailRarityTier]
        : 'copper';
    return AVATAR_FRAME_TABLE.styles[kind];
}

/** 角落數字要顯示的文字，例如 3 → "3"。 */
export function avatarFrameLevelText(level?: number | null): string {
    return String(clampAvatarFrameLevel(level));
}

let pickerOverride: boolean | null = null;
/** 程式切換武將名單格子用 AvatarFrame；傳 null 回到預設（關）。 */
export function setAvatarFramePickerEnabled(enabled: boolean | null): void { pickerOverride = enabled; }
/**
 * 武將名單格子是否改用 AvatarFrame。預設關（維持 GeneralRingAvatar 原樣）。
 * 網址 ?avatarFramePicker=1 可開（QA 對照用）；setAvatarFramePickerEnabled 可程式切換。
 */
export function isAvatarFramePickerEnabled(): boolean {
    if (pickerOverride !== null) return pickerOverride;
    try {
        const q = typeof location !== 'undefined' ? /[?&]avatarFramePicker=([01])/.exec(location.search) : null;
        if (q) return q[1] === '1';
    } catch { /* 無 location 環境 */ }
    return false;
}

export type PickerCellAvatarKind = 'ring' | 'frame';

/** 名單格子用哪種頭像元件：旗標開 → AvatarFrame，關 → 原 GeneralRingAvatar。 */
export function pickerCellAvatarKind(enabled: boolean): PickerCellAvatarKind {
    return enabled ? 'frame' : 'ring';
}

/**
 * 名單格子 → AvatarFrame 的資料：等級數字取將階（與圈數同為 0–5）；名字由格子自己的 Label 顯示，所以不傳。
 * rarityTier 沒給時框是銅色；dim 對應 GeneralPickerRow.dim（不能派的人，整個頭像框變暗）。
 */
export function pickerCellFrameView(row: { id: string; tier: number; rarityTier?: GeneralDetailRarityTier | null; dim?: boolean }): {
    generalId: string; level: number; rarityTier: GeneralDetailRarityTier | null; dim: boolean; name: null;
} {
    return {
        generalId: row.id,
        level: row.tier,
        rarityTier: row.rarityTier ?? null,
        dim: !!row.dim,
        name: null,
    };
}
