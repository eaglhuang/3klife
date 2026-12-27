// @spec-source → 學府怪答案與童言圖鑑規格書.md (doc_spec_1500) §5 學府考卷彈窗
/**
 * AcademyWhimsyPaperView — 「學府考卷」小彈窗的純函式 ViewState（不依賴 cc）。
 *
 * 排布全用錨點與相對比例（0～1，相對父容器），不寫死像素，日後橫式、直式都能用同一份資料。
 * 文字來自 academy-whimsy-config.json；之後上 i18n 時把 texts 換成語系鍵即可。
 */
import { hideUnmetAmi } from '../../core/systems/AmiPresence';
import type { AcademyWhimsyConfig, WhimsyChoice, WhimsyEntry } from '../../core/systems/nurture/AcademyWhimsy';

/** 相對父容器的矩形：中心錨點 (cx, cy) 與寬高 (w, h)，皆 0～1 */
export interface RatioRect {
    cx: number;
    cy: number;
    w: number;
    h: number;
}

export interface WhimsyPaperButton {
    choice: WhimsyChoice;
    label: string;
    /** 相對於彈窗面板的矩形 */
    rect: RatioRect;
}

export interface WhimsyPaperViewState {
    /** 彈窗面板相對整個畫面的矩形（置中） */
    panel: RatioRect;
    title: string;
    categoryLabel: string;
    /** 阿米的引導句 */
    guideLine: string;
    /** 孩子寫在考卷上的怪答案 */
    paperText: string;
    /** 大人的反應（只困惑，不解釋） */
    adultLine: string;
    buttons: readonly WhimsyPaperButton[];
}

export const WHIMSY_PAPER_PANEL: RatioRect = { cx: 0.5, cy: 0.5, w: 0.6, h: 0.55 };

export function buildWhimsyPaperViewState(entry: WhimsyEntry, cfg: AcademyWhimsyConfig): WhimsyPaperViewState {
    return {
        panel: WHIMSY_PAPER_PANEL,
        title: cfg.texts.popupTitle,
        categoryLabel: cfg.categories[entry.category],
        guideLine: hideUnmetAmi(cfg.texts.amiIntro),
        paperText: entry.paper,
        adultLine: entry.adult,
        buttons: [
            { choice: 'scold', label: cfg.texts.scoldLabel, rect: { cx: 0.27, cy: 0.88, w: 0.44, h: 0.14 } },
            { choice: 'keep', label: cfg.texts.keepLabel, rect: { cx: 0.73, cy: 0.88, w: 0.44, h: 0.14 } },
        ],
    };
}
