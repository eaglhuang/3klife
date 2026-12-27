// @spec-source → 放走俘虜頓悟改成先問再扣（PROG-2-12450）
/** EpiphanyCardPage — 放走俘虜後的頓悟小卡；ask() 回 true＝按「學」、false＝按「先不要」。 */
import { Director, director, type Node } from 'cc';
import { markSelfRedrawing } from '../core/SelfRedrawingScreens';
import { acceptEpiphanyYes, EPIPHANY_SHOW_DELAY_MS } from './EpiphanyCardGuard';
import { epiphanyCardScreen, type EpiphanyCardView } from './EpiphanyCardLayout';
import { epiphanyCardText } from './EpiphanyCardText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export class EpiphanyCardPage {
    private readonly _page: UxPage;
    private _view: EpiphanyCardView = { cost: 0, gold: 0 };
    private _resolve: ((learn: boolean) => void) | null = null;

    constructor(parent: Node, lookup?: UxLookup) {
        const t = epiphanyCardText(lookup);
        this._page = new UxPage(parent, 'EpiphanyCardPage', ({ width, height, insets }) => epiphanyCardScreen(width, height, this._view, t, insets), (action) => this.act(action));
        // 尺寸一變自己重畫：卡開著時轉手機，大廳可以讓畫面跟著轉
        markSelfRedrawing(this._page.node);
    }

    /** 小卡的節點，宿主用來把它拉到最前 */
    public get node(): Node { return this._page.node; }

    /** 正在等玩家回答（含小卡露出前的延遲） */
    public get asking(): boolean { return this._resolve !== null; }

    private _timer: ReturnType<typeof setTimeout> | null = null;
    private _shownAt: number | null = null;
    private _answered = false;

    /** 這次詢問玩家有沒有按過「學」或「先不要」 */
    public get answered(): boolean { return this._answered; }

    /** 宿主要走了：不再等，當作沒回答 */
    public cancel(): void { this._close(false); }

    public ask(view: EpiphanyCardView): Promise<boolean> {
        this._close(false);
        this._view = view;
        this._answered = false;
        return new Promise((resolve) => {
            this._resolve = resolve;
            this._timer = setTimeout(() => this._open(), EPIPHANY_SHOW_DELAY_MS);
        });
    }

    public act(action: string): void {
        if (action !== 'yes' && action !== 'no') return;
        if (action === 'yes' && !acceptEpiphanyYes(this._shownAt, Date.now(), this._onTop())) return;
        this._answered = this._resolve !== null;
        this._close(action === 'yes');
    }

    private _open(): void {
        this._timer = null;
        // 場景已離開：當作不學，不扣錢
        if (!this._page.node.isValid) { this._close(false); return; }
        this._page.show();
        this._page.render();
        this._shownAt = Date.now();
        this._raise();
        // 俘虜頁、典禮、提親等窗會自己往上抬；開著時每幀壓回最上層
        director.on(Director.EVENT_BEFORE_DRAW, this._raise, this);
    }

    private _close(learn: boolean): void {
        if (this._timer !== null) clearTimeout(this._timer);
        this._timer = null;
        director.off(Director.EVENT_BEFORE_DRAW, this._raise, this);
        const done = this._resolve;
        this._resolve = null;
        this._shownAt = null;
        if (this._page.node.isValid) this._page.hide();
        done?.(learn);
    }

    private _onTop(): boolean {
        const siblings = this._page.node.parent?.children;
        return !!siblings && siblings[siblings.length - 1] === this._page.node;
    }

    private _raise(): void {
        const node = this._page.node;
        if (!node.isValid) { this._close(false); return; }
        if (node.parent && !this._onTop()) node.setSiblingIndex(node.parent.children.length - 1);
    }
}
