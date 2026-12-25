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
import { UxPage, type UxPageSize } from './UxPage';

export type AcademyGradResultPageLike = Pick<UxPage, 'node' | 'show' | 'hide' | 'render'>;
export type AcademyGradResultPageFactory = (parent: Node, draw: (s: UxPageSize) => ReturnType<typeof academyGradScreen>, onAction: (a: string) => void) => AcademyGradResultPageLike;

const uxPage: AcademyGradResultPageFactory = (parent, draw, onAction) => new UxPage(parent, 'AcademyGradResultPage', draw, onAction);

export class AcademyGradResultPage {
    private _page: AcademyGradResultPageLike | null = null;
    private _view: AcademyGradView | null = null;
    /** 上次 sync 是否要求顯示（轉向時據此決定要不要重畫） */
    private _open = false;
    private _press: (action: string) => void = () => undefined;
    private _panel: 'recap' | 'shop' | 'detail' | undefined;
    private _pageNo = 0;

    constructor(private readonly _enabled: boolean = ACADEMY_MOBILE_UI_ON, private readonly _factory: AcademyGradResultPageFactory = uxPage) {}

    /** data 為 null、橫屏或旗標關時收起；回傳目前是否顯示 */
    public sync(parent: Node, data: AcademyGradView | null, press: (action: string) => void): boolean {
        const size = view.getVisibleSize();
        if (!data || !academyGradUseMobile(size.width, size.height, this._enabled)) {
            if (this._page?.node.isValid) this._page.hide();
            this._open = false;
            this._panel = undefined;
            this._pageNo = 0;
            return false;
        }
        if (!this._page || !this._page.node.isValid || this._page.node.parent !== parent) {
            this._page = this._factory(parent, (s) => {
                const v = this._view!;
                return academyGradScreen(s.width, s.height, { ...v, result: v.result && { ...v.result, panel: this._panel, page: this._pageNo } }, s.insets);
            }, (action) => this.onAction(action));
            // 轉向：直式重畫手機版、橫屏收起（不畫舊橫版）；面板與頁碼保留，不重置
            this._page.node.on(Node.EventType.SIZE_CHANGED, () => { if (this._open) this._applyOrientation(); });
            // 收起的節點收不到自己的尺寸事件，轉回直式要靠父節點
            parent.on?.(Node.EventType.SIZE_CHANGED, this._onParentResize, this);
        }
        this._open = true;
        this._view = data;
        this._press = press;
        this._page.node.setSiblingIndex(parent.children.length - 1);
        // 提示條放回最上層，買戰法失敗的提示才看得到
        parent.getChildByName('ToastContainer')?.setSiblingIndex(parent.children.length - 1);
        this._page.show();
        this._page.render();
        return true;
    }

    private _onParentResize(): void {
        if (this._open && this._page?.node.isValid && !this._page.node.active) this._applyOrientation();
    }

    private _applyOrientation(): void {
        const page = this._page;
        if (!page || !page.node.isValid) return;
        const size = view.getVisibleSize();
        if (academyGradUseMobile(size.width, size.height, this._enabled)) {
            page.show();
            page.render();
        } else {
            page.hide();
        }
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
