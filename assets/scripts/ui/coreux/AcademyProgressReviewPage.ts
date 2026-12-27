// @spec-source → 期末加點草圖-1225（學府白瓷釉＋細金邊；進度回顧同一套）
/**
 * AcademyProgressReviewPage — 學府進度回顧的全螢幕畫面宿主（UxPage）。
 * markWidePage 讓開著時轉手機，大廳跟著換設計尺寸，本頁重排。
 */
import { Node } from 'cc';
import type { AcademyFlowViewState } from '../core/AcademyFlowView';
import { markWidePage } from '../core/SelfRedrawingScreens';
import { academyProgressReviewLayout } from './AcademyProgressReviewLayout';
import { UxPage } from './UxPage';

type UxPageFactory = (...args: ConstructorParameters<typeof UxPage>) => UxPage;

export class AcademyProgressReviewPage {
    private _view: AcademyFlowViewState | null = null;
    private _press: () => void = () => undefined;
    private _page: UxPage | null = null;
    /** 右上返回的文字（由 controller 依語系查 ui.academy.mobile.back 後傳入） */
    private _backLabel = '';

    /** createPage 只有測試會換（cc 替身畫不出 UxPage） */
    constructor(private readonly _createPage: UxPageFactory = (...args) => new UxPage(...args)) {}

    public render(parent: Node, view: AcademyFlowViewState, press: () => void, bringToFront: (node: Node) => void, backLabel: string): void {
        this._view = view;
        this._press = press;
        this._backLabel = backLabel;
        if (!this._page || this._page.node.isValid === false || this._page.node.parent !== parent) {
            if (this._page && this._page.node.isValid !== false) this._page.node.destroy();
            this._page = this._createPage(parent, 'AcademyProgressReviewPage',
                (s) => academyProgressReviewLayout(s.width, s.height, this._view!, s.insets, this._backLabel),
                (action) => { if ((action === 'confirm' || action === 'back') && this._view) this._press(); });
            markWidePage(this._page.node);
        }
        this._page.show();
        this._page.render();
        bringToFront(this._page.node);
    }

    public hide(): void {
        this._view = null;
        if (this._page && this._page.node.isValid !== false) this._page.hide();
    }
}
