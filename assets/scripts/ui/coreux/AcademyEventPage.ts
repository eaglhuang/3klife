// @spec-source → 學府「校內事件／季事件」專用畫面（風華祭同一套配色與按鈕）
/**
 * AcademyEventPage — 校內事件／季事件的全螢幕畫面宿主（UxPage）。
 *
 * 由 AcademyFlowController 每次刷新時 render(view)；view 為 null 之前用 hide() 收掉。
 * 直橫轉向的排法見 academyEventPageLayout，轉向時不會消失或卡住（畫面會重畫）。
 * 點選項／確認鈕的行為由控制器決定（onAction 傳入的 action：opt0／opt1／opt2／confirm）。
 */
import { Node } from 'cc';
import { academyEventPageLayout, type AcademyEventPageAction, type AcademyEventPageView } from './AcademyEventPageLayout';
import { UxPage } from './UxPage';
import { uxFrame } from './UxDraw';
import { markWidePage } from '../core/SelfRedrawingScreens';

type UxPageFactory = (...args: ConstructorParameters<typeof UxPage>) => UxPage;

export class AcademyEventPage {
    private _view: AcademyEventPageView | null = null;
    private _page: UxPage | null = null;
    private _onAction: ((action: AcademyEventPageAction) => void) | null = null;

    /** createPage 只有測試會換（cc 替身畫不出 UxPage） */
    constructor(private readonly _createPage: UxPageFactory = (...args) => new UxPage(...args)) {}

    public get shown(): boolean {
        return this._view !== null;
    }

    /** 顯示或更新畫面；父節點銷毀後會重建。回傳 false＝頁面建不出來或沒打開，呼叫端要留舊的選項鈕 */
    public render(parent: Node, view: AcademyEventPageView, onAction: (action: AcademyEventPageAction) => void, bringToFront?: (node: Node) => void): boolean {
        try {
            return this._show(parent, view, onAction, bringToFront);
        } catch (error) {
            console.error('[AcademyEventPage] 事件頁畫不出來，改用舊選項鈕', error);
            this.hide();
            return false;
        }
    }

    private _show(parent: Node, view: AcademyEventPageView, onAction: (action: AcademyEventPageAction) => void, bringToFront?: (node: Node) => void): boolean {
        this._onAction = onAction;
        this._view = view;
        if (!this._page || this._page.node.isValid === false) {
            this._page = this._createPage(parent, 'AcademyEventPage', (s) => {
                const v = this._view;
                if (!v) return { frame: uxFrame(s.width, s.height, s.insets), items: [] };
                return academyEventPageLayout(s.width, s.height, v, s.insets);
            }, (action) => {
                if (this._view && this._onAction && (action === 'opt0' || action === 'opt1' || action === 'opt2' || action === 'confirm')) this._onAction(action);
            });
            // 開著時轉手機，大廳要跟著換設計尺寸，本頁才排得出橫拿版面
            markWidePage(this._page.node);
        } else if (this._page.node.parent !== parent) {
            this._page.node.removeFromParent();
            parent.addChild(this._page.node);
        }
        // 每次都要 show：hide() 之後節點是關掉的，只在建立時開會讓第二次事件整頁不見（卡關）
        this._page.show();
        this._page.render();
        // 本頁節點只建一次：之後新建的修業頁會排在上面把它蓋住，所以每次顯示都抬到最上層
        if (bringToFront) bringToFront(this._page.node);
        else this._page.node.setSiblingIndex(parent.children.length - 1);
        return this._page.node.active !== false;
    }

    /** 收掉畫面（沒有要顯示的事件時）；沒開過就不做事 */
    public hide(): void {
        this._view = null;
        this._onAction = null;
        if (this._page && this._page.node.isValid !== false) this._page.hide();
    }
}
