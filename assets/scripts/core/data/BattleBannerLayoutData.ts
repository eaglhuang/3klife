/**
 * 戰場橫幅（提示條、招式名橫幅）的版面資料（PROG-2-10025）。
 *
 * 全部用「畫面比例」＋「錨點／對齊規則」表達，程式不寫死像素與畫面寬高，
 * 日後改直式或手機橫式時只換這份資料（或依畫面方向挑另一組規則）。
 * 比例座標：原點左上，x、y、寬、高皆為 0～1（佔容器的比例）。
 */
export interface BannerAlignRule {
    /** 貼齊容器哪一邊；center＝畫面正中央（insetRatio 不用，PROG-2-10459 招式名中央短橫幅） */
    anchor: 'top' | 'bottom' | 'center';
    /** 離錨點邊緣的距離（容器高度的比例；center 忽略） */
    insetRatio: number;
    /** 水平偏移（容器寬度的比例，正右負左；0＝置中） */
    xOffsetRatio: number;
}

export interface RatioRect { x: number; y: number; width: number; height: number }

export interface BattleBannerLayout {
    toast: BannerAlignRule;
    /** 重要提示（例如殘局爆發，會壓暗戰場）：貼在標題列與軍勢列下方，不停在戰場中央（PROG-2-12691） */
    importantToast: BannerAlignRule;
    skillBanner: BannerAlignRule;
    /** 敵方回合「敵軍行動中」細帶（PROG-2-10564）；enemy-thinking-main.json 的 widget 與這裡同值，由單測鎖住 */
    enemyThinking: BannerAlignRule;
    /** 橫幅不可蓋住的 HUD 區域（保留區） */
    reserved: Record<string, RatioRect>;
}

/**
 * 橫向 16:9 的實測保留區（1920x1080 虎牢關首戰，PROG-2-10564 重新量過）。
 * 頂列（標題、季節・天氣標籤、功能鈕）、軍勢／糧草列加雙方血條都是常駐 HUD，
 * 提示條與敵軍行動中細帶一律落在它們下方，由上到下依序是：細帶、提示條。
 */
export const BATTLE_BANNER_LAYOUT: BattleBannerLayout = {
    toast: { anchor: 'top', insetRatio: 0.31, xOffsetRatio: -0.04 },
    importantToast: { anchor: 'top', insetRatio: 0.235, xOffsetRatio: 0 },
    enemyThinking: { anchor: 'top', insetRatio: 0.235, xOffsetRatio: 0 },
    // PROG-2-10459：招式名橫幅改畫面正中央短橫幅（11/18 裁決；不再貼頂空帶）
    skillBanner: { anchor: 'center', insetRatio: 0, xOffsetRatio: 0 },
    reserved: {
        topBar: { x: 0, y: 0, width: 1, height: 0.075 },
        // 軍勢／糧草資訊列加雙方血條（y 108～243）：置中，不隨寬螢幕放大
        resourceRow: { x: 0.32, y: 0.1, width: 0.36, height: 0.125 },
        // 季節・天氣標籤（battle-env-chip.json：右緣 556、寬 260、頂 22）
        envChip: { x: 0.575, y: 0.02, width: 0.136, height: 0.041 },
        coachTab: { x: 0.42, y: 0.17, width: 0.16, height: 0.06 },
        summaryPanel: { x: 0, y: 0.08, width: 0.12, height: 0.18 },
        enemyInfo: { x: 0.67, y: 0.1, width: 0.2, height: 0.2 },
        wisdomBar: { x: 0.81, y: 0.1, width: 0.19, height: 0.04 },
    },
};
