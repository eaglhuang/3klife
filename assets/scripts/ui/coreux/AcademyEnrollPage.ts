// @spec-source → 學府修業畫面與接線設計 §13.5.1 入學選人；設計圖 academy-ux v4 01（12/18 直屏接線）
/**
 * AcademyEnrollPage — 學府入學選人頁的接線函式（直屏，開關預設關）。
 *
 * 畫面排法用 AcademyEnrollLayout（直式／橫式都有）；本檔只負責包裝：
 * 補上「返回」與「上一位／下一位」（layout 本身沒有這兩顆鈕），並把按鈕動作交回宿主。
 * 入學、換人與返回都由宿主（AcademyFlowController）執行，本檔不寫存檔。
 * 開關 ACADEMY_ENROLL_PORTRAIT_ON 為 false 時回 null，舊入學畫面照走。
 */
import type { Node } from 'cc';
import { academyEnrollScreen, type AcademyEnrollScreen, type AcademyEnrollView } from './AcademyEnrollLayout';
import { academyEnrollPager } from './AcademyEnrollPageModel';
import { uxPager } from './UxDraw';
import { UxPage, type UxPageSize } from './UxPage';

/** 總開關：預設關 */
export const ACADEMY_ENROLL_PORTRAIT_ON = false;

export interface AcademyEnrollPageLoad {
    view: AcademyEnrollView;
    /** 返回鈕文字（由宿主給，沿用既有字串） */
    backLabel: string;
    /** 目前入學者的索引與總數（給翻頁列用） */
    pager: { page: number; pages: number };
}

export interface AcademyEnrollPageHost {
    /** 從現有入學流程取要顯示的內容（每次重畫都會呼叫） */
    load(): AcademyEnrollPageLoad;
    /** 按「入學」 */
    onEnroll(): void;
    /** 按「返回」：宿主關閉整個入學畫面 */
    onBack(): void;
    /** 翻頁：step 為 -1 或 1 */
    onStep(step: number): void;
}

export function openAcademyEnrollPage(parent: Node, host: AcademyEnrollPageHost, enabled: boolean = ACADEMY_ENROLL_PORTRAIT_ON): UxPage | null {
    if (!enabled) return null;
    const screen = ({ width, height, insets }: UxPageSize): AcademyEnrollScreen => {
        const data = host.load();
        const s = academyEnrollScreen(width, height, data.view, insets);
        const f = s.frame;
        const y0 = f.safe.y + 8;
        const h0 = 44;
        // 返回鈕：左上角
        s.items.push({ k: 'button', name: 'AcEnrollBack', action: 'back', style: 'dark', icon: 'left', label: data.backLabel, size: f.portrait ? 13 : 26, x: f.safe.x + 8, y: y0, w: f.portrait ? 96 : 150, h: h0 });
        // 翻頁列：右上角（沒有子嗣時兩顆鈕都停用）
        const pw = f.portrait ? 240 : 360;
        uxPager(f, s.items, { x: f.safe.x + f.safe.w - 8 - pw, y: y0, w: pw, h: h0 }, data.pager.page, data.pager.pages, 'AcEnroll');
        return s;
    };
    const page: UxPage = new UxPage(parent, 'AcademyEnrollPage', screen, (action) => {
        if (action === 'enroll') { host.onEnroll(); return; }
        if (action === 'back') { page.hide(); host.onBack(); return; }
        if (action.startsWith('page:')) { host.onStep(Number(action.slice(5))); }
    });
    page.show();
    page.render();
    return page;
}

/** 供宿主組 view 用：由控制器資料轉成頁面資料（純函式，見 AcademyEnrollPageModel） */
export { academyEnrollPageView, academyEnrollPager } from './AcademyEnrollPageModel';
