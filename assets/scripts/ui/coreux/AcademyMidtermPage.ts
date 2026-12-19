// @spec-source → 學府期中考成績（設計 academy-ux v4 04）；派工 12/17 16:10 傳承組
/**
 * AcademyMidtermPage — 期中考成績頁的接線函式（開關預設關）。
 *
 * 這頁只看結果：方針（三選一）仍在舊的打斷流程選，結算後才開這頁。按「繼續修業」關頁並呼叫 onContinue。
 * 開關 ACADEMY_MIDTERM_COREUX_ON 為 false 時回 null，舊期中頁照走。
 * 接點由 a0ad 統一插入（見 N\大廳接點-1217.md）。
 */
import type { Node } from 'cc';
import { academyMidtermScreen, type AcademyEventScreen } from './AcademyEventLayout';
import { midtermPageView, type MidtermPageInput } from './AcademyEventPageModel';
import { UxPage, type UxPageSize } from './UxPage';

/** 總開關：預設關 */
export const ACADEMY_MIDTERM_COREUX_ON = false;

export interface AcademyMidtermPageHost {
    /** 從現有學府流程取期中結算結果（沒有結果時回 null，不開頁） */
    load(): MidtermPageInput | null;
    /** 按「繼續修業」 */
    onContinue(): void;
    onClosed?: () => void;
    bringToFront?: (node: Node) => void;
}

export function openAcademyMidtermPage(parent: Node, host: AcademyMidtermPageHost, enabled: boolean = ACADEMY_MIDTERM_COREUX_ON): UxPage | null {
    if (!enabled) return null;
    const input = host.load();
    if (!input) return null;
    const page: UxPage = new UxPage(parent, 'AcademyMidtermPage', ({ width, height, insets }: UxPageSize): AcademyEventScreen => {
        return academyMidtermScreen(width, height, midtermPageView(input), insets);
    }, (action) => {
        if (action !== 'continue') return;
        page.hide();
        page.node.destroy();
        host.onContinue();
        host.onClosed?.();
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
