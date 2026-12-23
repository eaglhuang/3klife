// @spec-source → 學府支援編組新畫面（PROG-2-12645-deckux）
/**
 * SupportDeckPage — 學府「支援編組」全螢幕頁的繪製外殼；版面由 SupportDeckLayout 算好。
 * 只負責：畫出 model、滾輪／拖曳捲動選卡列（捲動不發動作）、點擊回呼 onAction(action)。
 * 不接正式流程；狀態（model）由呼叫端給，這裡不寫任何存檔。
 */
import { EventTouch, Node } from 'cc';
import { AlbumDragScroll } from './AlbumDrag';
import { buildSupportDeckScreen, supportDeckGeom, supportDeckMaxScrollRow, supportDeckScrollRow, type SupportDeckPageModel } from './SupportDeckLayout';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface SupportDeckPageHost {
    lookup?: UxLookup;
}

const EMPTY_MODEL: SupportDeckPageModel = {
    cards: [], slots: [null, null, null, null, null], friend: { state: 'empty' }, filter: 'all', scrollRow: 0,
    picking: 'own', helpOpen: false, confirmEnabled: false,
};

export class SupportDeckPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private _model: SupportDeckPageModel = EMPTY_MODEL;
    private readonly _drag = new AlbumDragScroll();
    /** 上一次觸控是拖曳過的：放手後那個 Button 點擊要擋掉 */
    private _clickBlocked = false;

    constructor(parent: Node, private readonly _host: SupportDeckPageHost, private readonly _onAction: (action: string) => void) {
        this._page = new UxPage(parent, 'SupportDeckPage', ({ width, height, insets }) => buildSupportDeckScreen(this._model, width, height, insets, this._host.lookup), (action) => {
            if (!this._clickBlocked) this._onAction(action);
        });
        this.node = this._page.node;
        // 滾輪：一格＝一列，只改選卡列表的捲動列
        this.node.on('mouse-wheel', (event: { getScrollY(): number }) => {
            const dy = event.getScrollY();
            if (dy !== 0 && this._scrollBy(dy < 0 ? 1 : -1)) this._page.render();
        });
        // 拖曳捲動：捕捉階段聽，卡片按鈕會吃掉觸控事件
        this.node.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
            this._clickBlocked = false;
            const at = this._frameAt(e);
            if (at && this._inList(at.x, at.y)) this._drag.begin(at.y, this._model.scrollRow);
        }, this, true);
        this.node.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
            if (!this._drag.active) return;
            const at = this._frameAt(e);
            if (!at) return;
            const size = this._page.size();
            const g = supportDeckGeom(size.width, size.height, size.insets);
            const max = supportDeckMaxScrollRow(this._model, size.width, size.height, size.insets);
            const next = this._drag.move(at.y, g.cardH + g.gap, max);
            if (next !== null && next !== this._model.scrollRow) {
                this._model = { ...this._model, scrollRow: next };
                this._page.render();
            }
        }, this, true);
        const release = (): void => {
            this._clickBlocked = this._drag.dragged;
            this._drag.end();
        };
        this.node.on(Node.EventType.TOUCH_END, release, this, true);
        this.node.on(Node.EventType.TOUCH_CANCEL, release, this, true);
    }

    public get isOpen(): boolean { return this.node.active; }

    public show(model: SupportDeckPageModel): void {
        this._model = model;
        this._page.show();
        this._page.render();
    }

    public hide(): void {
        this._page.hide();
    }

    /** 換新狀態並重畫（呼叫端收到動作後自行更新 model）；捲動列會被夾在上限內 */
    public setModel(model: SupportDeckPageModel): void {
        this._model = model;
        if (this.node.active) this._page.render();
    }

    private _scrollBy(delta: number): boolean {
        const size = this._page.size();
        const max = supportDeckMaxScrollRow(this._model, size.width, size.height, size.insets);
        const cur = supportDeckScrollRow(this._model, size.width, size.height, size.insets);
        const next = Math.min(max, Math.max(0, cur + delta));
        if (next === cur) return false;
        this._model = { ...this._model, scrollRow: next };
        return true;
    }

    /** 觸控位置換成畫面座標（左上為原點）；UI 座標原點在左下 */
    private _frameAt(e: EventTouch): { x: number; y: number } | null {
        const size = this._page.size();
        const loc = e.getUILocation();
        return { x: loc.x, y: size.height - loc.y };
    }

    private _inList(x: number, y: number): boolean {
        const size = this._page.size();
        const { grid } = supportDeckGeom(size.width, size.height, size.insets);
        return x >= grid.x && x <= grid.x + grid.w && y >= grid.y && y <= grid.y + grid.h;
    }
}
