// @spec-source → 學府手機版（使用者裁定 2026-12-23）；結業結算直式入口接線，派工 2026-12-24
/**
 * AcademyGradResultPage — 直式時把手機版結業頁畫在大廳最上層，蓋住原結業彈窗；橫屏與旗標關不畫。
 *
 * 掛在大廳根節點而不是彈窗宿主底下：沒有直屏版面的宿主會被整頁縮小，掛在底下會跟著縮。
 * Unity 對照：一個蓋在舊彈窗上的全螢幕 Panel，資料由控制器餵入。
 */
import { Node, view } from 'cc';
import { academyGradScreen, type AcademyGradView } from './AcademyGradLayout';
import { academyGradUseMobile } from './AcademyGradMobileLayout';
import { ACADEMY_MOBILE_UI_ON } from './AcademyMobileTypes';
import { UxPage } from './UxPage';

export class AcademyGradResultPage {
    private _page: UxPage | null = null;
    private _view: AcademyGradView | null = null;
    private _press: (action: string) => void = () => undefined;
    private _panel: 'recap' | 'shop' | 'detail' | undefined;
    private _pageNo = 0;

    constructor(private readonly _enabled: boolean = ACADEMY_MOBILE_UI_ON) {}

    /** data 為 null、橫屏或旗標關時收起；回傳目前是否顯示 */
    public sync(parent: Node, data: AcademyGradView | null, press: (action: string) => void): boolean {
        const size = view.getVisibleSize();
        if (!data || !academyGradUseMobile(size.width, size.height, this._enabled)) {
            if (this._page?.node.isValid) this._page.hide();
            this._panel = undefined;
            this._pageNo = 0;
            return false;
        }
        if (!this._page || !this._page.node.isValid || this._page.node.parent !== parent) {
            this._page = new UxPage(parent, 'AcademyGradResultPage', (s) => {
                const v = this._view!;
                return academyGradScreen(s.width, s.height, { ...v, result: v.result && { ...v.result, panel: this._panel, page: this._pageNo } }, s.insets);
            }, (action) => this.onAction(action));
        }
        this._view = data;
        this._press = press;
        this._page.node.setSiblingIndex(parent.children.length - 1);
        // 提示條放回最上層，買戰法失敗的提示才看得到
        parent.getChildByName('ToastContainer')?.setSiblingIndex(parent.children.length - 1);
        this._page.show();
        this._page.render();
        return true;
    }

    public onAction(action: string): void {
        const open = /^open:(recap|shop|detail)$/.exec(action);
        if (open) { this._panel = open[1] as 'recap' | 'shop' | 'detail'; this._pageNo = 0; }
        else if (action === 'panel:close') this._panel = undefined;
        // 按鈕到首末頁會停用，版面端另外夾回範圍
        else if (action === 'panel:prev') this._pageNo = Math.max(0, this._pageNo - 1);
        else if (action === 'panel:next') this._pageNo += 1;
        else { this._press(action); return; }
        this._page?.render();
    }
}
