// @spec-source → 學府畢業成績（設計 academy-ux v4 06）；派工 12/17 16:10 傳承組
/**
 * AcademyGradPage — 畢業成績頁的接線函式（開關預設關）。
 *
 * 只看結果，按「收下」關頁並呼叫 onClose。開關 ACADEMY_GRAD_COREUX_ON 為 false 時回 null，舊結業彈窗照走。
 * 支援卡編組（07）尚未接，本檔不含。接點由 a0ad 統一插入（見 N\大廳接點-1217.md）。
 */
import type { Node } from 'cc';
import { academyGradScreen, type AcademyGradScreen } from './AcademyGradLayout';
import { gradPageView, type GradPageInput } from './AcademyGradPageModel';
import { UxPage, type UxPageSize } from './UxPage';

/** 總開關：預設關 */
export const ACADEMY_GRAD_COREUX_ON = false;

export interface AcademyGradPageHost {
    /** 從現有結業流程取結果（沒有結果時回 null，不開頁） */
    load(): GradPageInput | null;
    onClose(): void;
    bringToFront?: (node: Node) => void;
}

export function openAcademyGradPage(parent: Node, host: AcademyGradPageHost, enabled: boolean = ACADEMY_GRAD_COREUX_ON): UxPage | null {
    if (!enabled) return null;
    const input = host.load();
    if (!input) return null;
    const page: UxPage = new UxPage(parent, 'AcademyGradPage', ({ width, height, insets }: UxPageSize): AcademyGradScreen => {
        return academyGradScreen(width, height, gradPageView(input), insets);
    }, (action) => {
        if (action !== 'close') return;
        page.hide();
        page.node.destroy();
        host.onClose();
    });
    page.show();
    host.bringToFront?.(page.node);
    page.render();
    return page;
}
