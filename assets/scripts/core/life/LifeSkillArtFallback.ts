/**
 * LifeSkillArtFallback.ts — 生活技能插圖缺圖備援（純邏輯，不依賴 cc）
 *
 * 插圖缺檔時，彈出卡改顯示「技能名首字＋類別色塊」的文字徽章。
 * - 類別色取自生活圈既有 UI 色盤（LifePanelView／LifeUiKit 已用過的色），不新增美術資源。
 * - 圖檔存在時仍優先用圖；本模組只負責缺圖時的替代資料，不讀檔。
 */

export interface RgbColor { r: number; g: number; b: number }

export interface SkillArtBadge {
    /** 顯示用首字（一個 Unicode 字元） */
    initial: string;
    /** 類別色塊底色 */
    background: RgbColor;
    /** 首字文字色：淺底用深字，深底用白字 */
    foreground: RgbColor;
}

const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const INK: RgbColor = { r: 28, g: 32, b: 44 };
const NEUTRAL: RgbColor = { r: 54, g: 62, b: 84 };

/** 八個技能類別對應的既有 UI 色（與 catalog 的 categories 一一對應）。 */
const CATEGORY_COLORS: Readonly<Record<string, RgbColor>> = {
    craft: { r: 214, g: 160, b: 60 },
    food: { r: 150, g: 70, b: 60 },
    nature: { r: 70, g: 110, b: 170 },
    letters: { r: 200, g: 170, b: 120 },
    medicine: { r: 92, g: 78, b: 40 },
    music: { r: 255, g: 240, b: 120 },
    martial: { r: 240, g: 236, b: 228 },
    market: { r: 255, g: 214, b: 120 },
};

function copyRgb(c: RgbColor): RgbColor {
    return { r: c.r, g: c.g, b: c.b };
}

/** 類別→底色；未知類別退回中性色，不拋錯。 */
export function categoryBadgeColor(category: string): RgbColor {
    const c = Object.prototype.hasOwnProperty.call(CATEGORY_COLORS, category) ? CATEGORY_COLORS[category] : undefined;
    return copyRgb(c ?? NEUTRAL);
}

/** 底色的相對亮度（0～1，WCAG 近似公式）。 */
function luminance(c: RgbColor): number {
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
}

/** 淺底（亮度 ≥ 0.6）用深字，其餘用白字。 */
export function badgeForeground(background: RgbColor): RgbColor {
    return luminance(background) >= 0.6 ? copyRgb(INK) : copyRgb(WHITE);
}

/**
 * 取技能名首字。以 Unicode 碼位切，避免切斷代理對；名稱為空時退回技能代號首字母大寫；
 * 都沒有時回傳 "?"。
 */
export function skillInitial(name: string | undefined, skillId: string): string {
    const trimmed = (name ?? '').trim();
    if (trimmed.length > 0) return Array.from(trimmed)[0];
    const id = (skillId ?? '').trim();
    if (id.length > 0) return Array.from(id)[0].toUpperCase();
    return '?';
}

/** 組出缺圖時的文字徽章資料。 */
export function skillArtBadge(input: { name?: string; skillId: string; category: string }): SkillArtBadge {
    const background = categoryBadgeColor(input.category);
    return {
        initial: skillInitial(input.name, input.skillId),
        background,
        foreground: badgeForeground(background),
    };
}
