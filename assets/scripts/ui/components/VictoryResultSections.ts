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
