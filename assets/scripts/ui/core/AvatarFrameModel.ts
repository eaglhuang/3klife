// @spec-source → 頭像框 A 方牌共用元件草稿（總PM 派工 2026-12-23）
/**
 * AvatarFrameModel — 頭像框 A 方牌的純資料與純函式（不依賴 cc，可單獨檢查）。
 *
 * 所有色碼、透明度、比例、數字與名字樣式集中在 AVATAR_FRAME_TABLE 這一張表；
 * 元件（AvatarFrame.ts）只讀這張表，示意圖與實機用同一組數值。
 *
 * 框色依等階 rarityTier：common＝銅、rare＝銀、epic＝金、legendary＝金加發光、mythic＝彩光。
 * 等級（將階 0–5）只取整數並夾在範圍內，文字由 avatarFrameLevelText 產生。
 * 性別內框顏色不在這裡算，沿用 core/systems/AvatarTalkHead 的 avatarTalkFrameColor。
 */
import type { GeneralDetailRarityTier } from '../../core/models/GeneralUnit';

export type AvatarFrameKind = 'copper' | 'silver' | 'gold' | 'gold_glow' | 'rainbow';

export interface AvatarFrameStyle {
    readonly kind: AvatarFrameKind;
    /** 主框顏色（彩光時不用，改看 rainbowHex） */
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
 * 唯一的常數表。顏色是 #rrggbb；比例都是相對「框邊長 size」（頭像直徑）；px 是設計單位像素。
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
        gold_glow: { kind: 'gold_glow', ringHex: '#ffc83d', rainbowHex: [], glow: true, haloHex: '#fff6b0', haloWidthRatio: 0.05 },
        rainbow: { kind: 'rainbow', ringHex: '#ffffff', rainbowHex: ['#ff5e5e', '#ffb347', '#ffe066', '#7dff8a', '#5ec8ff', '#c08bff'], glow: true, haloHex: '#ffffff', haloWidthRatio: 0.045 },
    }) as Readonly<Record<AvatarFrameKind, AvatarFrameStyle>>,
    /** 框幾何：主框寬、臉的比例、性別內框寬、彩光分段數 */
    ringRatio: 0.045,
    faceRatio: 0.94,
    genderRingRatio: 0.035,
    rainbowSegments: 6,
    /** 變暗：整個元件（頭像、框、數字、名字）亮度乘此值，不改透明度 */
    dimBrightness: 0.45,
    /** 互動：可點按下縮放；可點區域最小邊長（px） */
    pressScale: 0.95,
    minHitPx: 48,
    level: Object.freeze({
        /**
         * 規則：等級由呼叫端傳入 level（數字）。level 為 undefined、null、NaN、非整數、或 ≤ 0 時，
         * 整塊數字（底牌與文字）都不畫，絕不顯示「0」。此規則寫在 AvatarFrame 元件內，所有畫面都適用（見 avatarFrameLevelVisible）。
         */
        /** 框邊長小於此值（px）不顯示數字 */
        hideBelowPx: 48,
        /** 字高 ÷ 框邊長，最小字高（px） */
        fontRatio: 0.26,
        minFontPx: 14,
        textHex: '#ffffff',
        /** 文字描邊：深色、2px */
        outlineHex: '#000000',
        outlineWidthPx: 2,
        /** 底色黑 70% 圓角小牌；寬高與圓角以字高的倍數算 */
        badgeHex: '#000000',
        badgeAlpha: 0.7,
        badgeWidthEm: 1.6,
        badgeHeightEm: 1.25,
        badgeRadiusEm: 0.3,
        /** 放右下角（名字關閉）；名字開啟時移到右上角，兩者不重疊 */
        cornerX: 0.42,
        cornerYBottom: -0.42,
        cornerYTop: 0.42,
    }),
    name: Object.freeze({
        /** 名字底條：黑 60%，放底部；高與寬以框邊長的比例算 */
        barHex: '#000000',
        barAlpha: 0.6,
        barHeightRatio: 0.24,
        barWidthRatio: 0.9,
        barCenterY: -0.38,
        fontRatio: 0.16,
        textHex: '#ffffff',
        /** 最多 4 字；超過時縮字、不截斷（Label SHRINK） */
        maxChars: 4,
        /** 預設開；由 AvatarFrameView.nameOverlay 覆寫 */
        defaultOverlay: true,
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

/**
 * 角落等級數字是否要畫（整塊：底牌與文字一起）。
 * level 為 undefined、null、NaN、非整數、或 ≤ 0 時不畫，絕不顯示「0」。
 * 規則在元件內強制執行，呼叫端不需判斷。
 */
export function avatarFrameLevelVisible(level?: number | null): boolean {
    return typeof level === 'number' && Number.isInteger(level) && level > 0;
}

/** 角落數字要顯示的文字，例如 3 → "3"。 */
export function avatarFrameLevelText(level?: number | null): string {
    return String(clampAvatarFrameLevel(level));
}

/** 框邊長 px 小於門檻時不顯示角落數字。 */
export function avatarFrameShowsLevel(sizePx: number): boolean {
    return sizePx >= AVATAR_FRAME_TABLE.level.hideBelowPx;
}

/** 數字字高（px）：框邊長 × 比例，不小於最小字高。 */
export function avatarFrameLevelFontPx(sizePx: number): number {
    return Math.max(AVATAR_FRAME_TABLE.level.minFontPx, Math.round(sizePx * AVATAR_FRAME_TABLE.level.fontRatio));
}

/** 互動區域邊長（px）：不小於 minHitPx。 */
export function avatarFrameHitSizePx(sizePx: number): number {
    return Math.max(AVATAR_FRAME_TABLE.minHitPx, sizePx);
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
 * 名單格子 → AvatarFrame 的資料：等級數字取將階（與圈數同為 0–5）；名字由格子自己的 Label 顯示，
 * 所以 name 為 null、nameOverlay 為 false。rarityTier 沒給時框是銅色；dim 對應 GeneralPickerRow.dim（整個頭像框變暗）。
 */
export function pickerCellFrameView(row: { id: string; tier: number; rarityTier?: GeneralDetailRarityTier | null; dim?: boolean }): {
    generalId: string; level: number; rarityTier: GeneralDetailRarityTier | null; dim: boolean; name: null; nameOverlay: false;
} {
    return {
        generalId: row.id,
        level: row.tier,
        rarityTier: row.rarityTier ?? null,
        dim: !!row.dim,
        name: null,
        nameOverlay: false,
    };
}
