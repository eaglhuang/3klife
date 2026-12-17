// @spec-source → 抽將結果新版型（PROG-2-12471）
/**
 * DrawResultPage — 抽將結果頁。總覽點卡進詳情，詳情可往前往後看；再抽、收下、回大廳交給宿主。
 * Unity 對照：一個全螢幕 Page，Presenter 是傳進來的 handlers。
 */
import type { Node } from 'cc';
import { drawResultScreen } from './DrawResultLayout';
import { firstDetail, stepDetail, type DrawResultInput } from './DrawResultModel';
import { drawResultText, type DrawResultT } from './DrawResultText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface DrawResultHandlers {
    onLobby(): void; onKeep(): void; onAgain(): void; onStarUp(): void;
    /** 玩家正在看第幾位；宿主去拿自我介紹與提示 */
    onDetail(index: number): void;
}

export class DrawResultPage {
    private readonly _page: UxPage;
    private readonly _t: DrawResultT;
    private _input: DrawResultInput | null = null;
    private _handlers: DrawResultHandlers | null = null;
    private _detail: number | null = null;

    constructor(parent: Node, lookup?: UxLookup) {
        this._t = drawResultText(lookup);
        this._page = new UxPage(parent, 'DrawResultPage', ({ width, height, insets }) => drawResultScreen(width, height, this._input!, this._detail, this._t, insets), (action) => this.act(action));
    }

    public get node(): Node { return this._page.node; }
    /** 正在看第幾位；在總覽時是 null */
    public get detail(): number | null { return this._detail; }

    public open(input: DrawResultInput, handlers: DrawResultHandlers): void {
        this._input = input;
        this._handlers = handlers;
        this._detail = firstDetail(input.cards.length);
        this._page.show();
        this._page.render();
        if (this._detail !== null) handlers.onDetail(this._detail);
    }

    public close(): void { this._page.hide(); }

    /** 畫面開著時補上晚到的內容（升星告知、自我介紹） */
    public update(change: (input: DrawResultInput) => void): void {
        if (!this._input) return;
        change(this._input);
        if (this.node.active) this._page.render();
    }

    /** 動作：open:N、step:±1、back、keep、again、starUp */
    public act(action: string): void {
        const v = this._input;
        const h = this._handlers;
        if (!v || !h) return;
        const [name, arg] = action.split(':');
        const n = v.cards.length;
        if (name === 'open') this._show(Number(arg));
        else if (name === 'step' && this._detail !== null) this._show(stepDetail(this._detail, Number(arg), n));
        else if (name === 'back' && this._detail !== null && n > 1) { this._detail = null; this._page.render(); }
        else if (name === 'back' && v.back !== null) h.onLobby();
        else if (name === 'keep') h.onKeep();
        else if (name === 'again' && v.again) h.onAgain();
        else if (name === 'starUp' && v.noticeButton) h.onStarUp();
    }

    private _show(index: number): void {
        if (!this._input!.cards[index]) return;
        this._detail = index;
        this._page.render();
        this._handlers!.onDetail(index);
    }
}
