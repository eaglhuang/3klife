// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §2.3 版面資料
/**
 * VictoryResultSections — 勝利戰果沒有內容的區塊不顯示時，剩下的區塊怎麼分位置（純函式，不依賴 cc）
 */
export interface SectionSize { w: number; h: number }

export interface VictorySectionsInput {
    portrait: boolean;
    hasExp: boolean;
    hasPrestige: boolean;
    exp: SectionSize;
    loot: SectionSize;
    prestige: SectionSize;
    pose: SectionSize;
    center: SectionSize;
    /** 主列的區塊間距 */
    spacing: number;
}

export interface VictorySectionsPlan {
    showExp: boolean;
    showPrestige: boolean;
    poseH: number;
    centerW: number;
    centerH: number;
    lootH: number;
    /** 直式：立繪框占主將欄寬的比例 */
    heroSlotRatio: number;
}

/** 直式主將欄至少要占主列的高度比例（原版面只放得下頭像） */
const PORTRAIT_POSE_MIN_SHARE = 0.36;

export function planVictorySections(i: VictorySectionsInput): VictorySectionsPlan {
    const showExp = i.hasExp;
    const showPrestige = i.hasPrestige;
    if (!i.portrait) {
        return {
            showExp, showPrestige, poseH: i.pose.h,
            centerW: showPrestige ? i.center.w : i.center.w + i.spacing + i.prestige.w,
            centerH: i.center.h,
            lootH: showExp ? i.loot.h : i.center.h,
            heroSlotRatio: 0.36,
        };
    }
    let centerH = showExp ? i.center.h : i.center.h - i.exp.h;
    let lootH = i.loot.h;
    let poseH = i.pose.h + (i.center.h - centerH) + (showPrestige ? 0 : i.prestige.h + i.spacing);
    const total = i.pose.h + i.center.h + (showPrestige ? i.prestige.h : 0);
    // 三塊都有內容時，從戰利品區勻高度給立繪（最多勻掉一半）
    const lack = Math.max(0, total * PORTRAIT_POSE_MIN_SHARE - poseH);
    const give = Math.min(lack, lootH / 2);
    poseH += give;
    lootH -= give;
    centerH -= give;
    return { showExp, showPrestige, poseH, centerW: i.center.w, centerH, lootH, heroSlotRatio: poseH > i.pose.h * 1.3 ? 0.56 : 0.36 };
}

/**
 * 直式各區塊（經驗、戰利品、聲望）共用的內距（設計單位）：x、top 避開框線，bottom 避開下方角花；
 * 經驗區兩欄要放得下升級字句，左右用較窄的 expX（頭像本身還有留白）
 *（角花約 55 見方；上方角花靠標題再往內縮避開）
 */
export const VICTORY_SECTION_INSET = { x: 60, expX: 32, top: 28, bottom: 56 } as const;

/** 與 result-popup-victory.portrait.json 的列高一致 */
export const VICTORY_PORTRAIT_ROWS = {
    title: 52, expCell: 164, expColumns: 2, lootCell: 150, lootColumns: 4, gridGap: 8,
    expSpacing: 2, lootSpacing: 4,
    /** One or two generals get one wide cell each with a large portrait */
    expCellBig: 226, prestigeLine: 48, prestigeSpacing: 4, lootEmpty: 64,
    /** 主將立繪至少要有的高度，不夠時跟按鈕列借 */
    poseMin: 200,
    /** 兩排按鈕縮到這裡為止（每顆仍在觸控下限之上） */
    buttonRowMin: 264,
} as const;

export interface PortraitSectionsInput {
    mainH: number;
    buttonRowH: number;
    spacing: number;
    /** 經驗格數；0＝整塊不顯示 */
    expCells: number;
    lootSlots: number;
    lootEmpty: boolean;
    /** 聲望列數；0＝整塊不顯示 */
    prestigeLines: number;
}

export interface PortraitSectionsPlan {
    expH: number;
    expRowH: number;
    /** Single column with large portraits */
    expBig: boolean;
    lootH: number;
    lootRowH: number;
    prestigeH: number;
    centerH: number;
    poseH: number;
    mainH: number;
    buttonRowH: number;
}

/** 直式：每一塊的高度照內容算（含共用內距），剩下的給主將立繪，內容不會超出框 */
export function planPortraitSections(i: PortraitSectionsInput): PortraitSectionsPlan {
    if (i.expCells > 0 && i.expCells <= VICTORY_PORTRAIT_ROWS.expColumns) {
        const big = planRows(i, true);
        if (big.poseH >= VICTORY_PORTRAIT_ROWS.poseMin) return big;
    }
    return planRows(i, false);
}

function planRows(i: PortraitSectionsInput, expBig: boolean): PortraitSectionsPlan {
    const r = VICTORY_PORTRAIT_ROWS;
    const edge = VICTORY_SECTION_INSET.top + VICTORY_SECTION_INSET.bottom;
    const grid = (count: number, columns: number, cell: number): number => {
        const rows = Math.ceil(count / columns);
        return rows > 0 ? rows * cell + (rows - 1) * r.gridGap : 0;
    };
    const expRowH = grid(i.expCells, expBig ? 1 : r.expColumns, expBig ? r.expCellBig : r.expCell);
    const expH = i.expCells > 0 ? edge + r.title + r.expSpacing + expRowH : 0;
    const lootRowH = grid(i.lootSlots, r.lootColumns, r.lootCell);
    const lootH = edge + r.title
        + (lootRowH > 0 ? r.lootSpacing + lootRowH : 0)
        + (i.lootEmpty ? r.lootSpacing + r.lootEmpty : 0);
    const prestigeH = i.prestigeLines > 0 ? edge + r.title + i.prestigeLines * (r.prestigeSpacing + r.prestigeLine) : 0;
    const centerH = lootH + (expH > 0 ? expH + i.spacing : 0);
    const left = i.mainH - centerH - (prestigeH > 0 ? prestigeH + i.spacing : 0) - i.spacing;
    const borrowed = Math.min(Math.max(0, r.poseMin - left), Math.max(0, i.buttonRowH - r.buttonRowMin));
    return {
        expH, expRowH, expBig, lootH, lootRowH, prestigeH, centerH,
        poseH: Math.max(0, left + borrowed),
        mainH: i.mainH + borrowed,
        buttonRowH: i.buttonRowH - borrowed,
    };
}
