/**
 * AcademyUiTheme — 學府畫面共用色票與字級（PROG-2-11336 施工卡 A）
 *
 * 色值取自 academy-ux-1205 設計稿（羊皮紙主畫面、深棕支援卡編組）。
 * 版面與 skin 共用同一組槽名 `academy.ux.*`：
 *   - academy-parchment-default：羊皮紙（主畫面、事件、期中考評、結業成績單）
 *   - academy-deck-default：深棕色票（支援卡編組）
 * 同一版面換 skin 即可換色，不需改節點名稱。
 *
 * 字級以設計單位計算；手機 812 寬下最小約 10px，故內文與標籤不小於 30。
 */

export interface AcademyRgba {
    readonly r: number;
    readonly g: number;
    readonly b: number;
    readonly a: number;
}

/** 羊皮紙色票（主畫面與多數彈窗） */
export const ACADEMY_PARCHMENT_PALETTE = {
    pageBase: '#EFE4C8',
    panelPaper: '#F8F1DE',
    panelInner: '#FBF6E8',
    cardPaper: '#FFFDF5',
    drawerPaper: '#F4EAD2',
    edgeTan: '#D2C19C',
    inkBrown: '#2B2118',
    inkDeep: '#3B2A17',
    inkSoft: '#6B5230',
    woodTop: '#2A1F16',
    woodMid: '#4A3D2C',
    gold: '#C9A34E',
    goldLight: '#E8C77A',
    goldPale: '#F2D58A',
    sealRed: '#B5402A',
    jadeGreen: '#3F7A6B',
    danger: '#7A1F1F',
} as const;

/** 深棕色票（支援卡編組） */
export const ACADEMY_DECK_PALETTE = {
    pageDeep: '#1D1812',
    panelDeep: '#2A2118',
    panelInner: '#3B2A17',
    cardDeep: '#3F3424',
    buttonDeep: '#4A3D2C',
    buttonPrimary: '#8C6A34',
    textLight: '#F3E9D2',
    textMuted: '#D8C9A6',
    gold: '#E8C77A',
    goldPale: '#F2D58A',
} as const;

/** 字級（設計單位）：標題、內文、小字、頂列、按鈕、數值 */
export const ACADEMY_FONT_SIZES = {
    title: 40,
    body: 32,
    small: 30,
    topbar: 32,
    button: 32,
    stat: 30,
} as const;

/** 共用 skin 槽名（layout 節點的 skinSlot 只用這些名稱） */
export const ACADEMY_SKIN_SLOTS = {
    pageBg: 'academy.ux.page.bg',
    topbarBg: 'academy.ux.topbar.bg',
    panelBg: 'academy.ux.panel.bg',
    panelInnerBg: 'academy.ux.panel.inner.bg',
    cardBg: 'academy.ux.card.bg',
    drawerBg: 'academy.ux.drawer.bg',
    buttonBg: 'academy.ux.button.bg',
    buttonPrimaryBg: 'academy.ux.button.primary.bg',
    labelTitle: 'academy.ux.label.title',
    labelBody: 'academy.ux.label.body',
    labelSmall: 'academy.ux.label.small',
    labelTopbar: 'academy.ux.label.topbar',
    labelButton: 'academy.ux.label.button',
    labelStat: 'academy.ux.label.stat',
    // 修業主畫面（PROG-2-11370）新增
    courseClear: 'academy.ux.course.clear',
    barTrack: 'academy.ux.bar.track',
    barEnergy: 'academy.ux.bar.energy',
    barTurnTrack: 'academy.ux.bar.turnTrack',
    barTurn: 'academy.ux.bar.turn',
    buttonNextBg: 'academy.ux.button.next.bg',
    buttonDangerBg: 'academy.ux.button.danger.bg',
    labelTopbarSub: 'academy.ux.label.topbarSub',
    labelTopbarCenter: 'academy.ux.label.topbarCenter',
    labelBtnInk: 'academy.ux.label.btnInk',
    labelWrapCenter: 'academy.ux.label.wrapCenter',
    labelWrapLeft: 'academy.ux.label.wrapLeft',
    labelCourse: 'academy.ux.label.course',
    labelStrip: 'academy.ux.label.strip',
    labelStripBias: 'academy.ux.label.stripBias',
    labelChip: 'academy.ux.label.chip',
    labelNoticeSmall: 'academy.ux.label.noticeSmall',
    labelGuideName: 'academy.ux.label.guideName',
    labelTag: 'academy.ux.label.tag',
    labelMarquee: 'academy.ux.label.marquee',
} as const;

export const ACADEMY_SKIN_IDS = {
    parchment: 'academy-parchment-default',
    deck: 'academy-deck-default',
} as const;

/** 將 #RRGGBB 轉成 RGBA（alpha 0～255）；格式錯誤時丟出例外 */
export function academyHexToRgba(hex: string, alpha: number = 255): AcademyRgba {
    const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
    if (!m) {
        throw new Error(`academyHexToRgba: 色碼格式錯誤：${hex}`);
    }
    const n = parseInt(m[1], 16);
    return {
        r: (n >> 16) & 0xff,
        g: (n >> 8) & 0xff,
        b: n & 0xff,
        a: Math.max(0, Math.min(255, Math.round(alpha))),
    };
}
