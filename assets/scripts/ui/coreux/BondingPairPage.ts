// @spec-source → 結緣新畫面（PROG-2-12476）
/**
 * BondingPairPage — 結緣新畫面。畫面只看 BondingView；所有按鈕都交回宿主，用控制器原本的按鈕 id。
 * 「確認結緣」先用 uxConfirm 問一次，確認後才交給宿主。
 * Unity 對照：一個全螢幕 Page，Presenter 是傳進來的 handlers。
 */
import type { Node } from 'cc';
import { bondingPairScreen } from './BondingPairLayout';
import {
    buttonOn, freshBondingPairState, POTENTIAL_TOGGLE, stepPage, tabAfter, togglesPotential,
    type BondingPairState,
} from './BondingPairModel';
import { bondingPairText, type BondingPairT } from './BondingPairText';
import type { BondingView } from '../core/BondingSetupController';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface BondingPairHandlers {
    /** 宿主照控制器的按鈕 id 處理（btnCloseBond、btnConfirmBond、btnPrevFather…）；處理完再呼叫 setView 換新資料 */
    onButton(id: string): void;
}

export class BondingPairPage {
    private readonly _page: UxPage;
    private readonly _t: BondingPairT;
    private _view: BondingView | null = null;
    private _handlers: BondingPairHandlers | null = null;
    private _state: BondingPairState = freshBondingPairState();

    constructor(parent: Node, lookup?: UxLookup) {
        this._t = bondingPairText(lookup);
        this._page = new UxPage(parent, 'BondingPairPage', ({ width, height, insets }) => bondingPairScreen(width, height, this._view!, this._state, this._t, insets), (action) => this.act(action));
    }

    public get node(): Node { return this._page.node; }
    public get state(): Readonly<BondingPairState> { return this._state; }

    public open(view: BondingView, handlers: BondingPairHandlers): void {
        this._view = view;
        this._handlers = handlers;
        this._state = freshBondingPairState();
        this._page.show();
        this._page.render();
    }

    public close(): void {
        this._page.hide();
        this._view = null;
        this._handlers = null;
    }

    /** 宿主處理完按鈕後換上新的 getView() 結果 */
    public setView(view: BondingView): void {
        this._view = view;
        if (this.node.active) this._page.render();
    }

    /** 動作：back、tab:detail／ancestors／potential、prev／next、confirm:open、no、yes、btn:<控制器按鈕 id> */
    public act(action: string): void {
        const v = this._view;
        const h = this._handlers;
        if (!v || !h) return;
        const s = this._state;
        const [name, arg] = action.split(':', 2);
        if (name === 'back') {
            if (s.tab !== 'main') { this._go('main'); return; }
            h.onButton('btnCloseBond');
        } else if (name === 'tab' && (arg === 'detail' || arg === 'ancestors' || arg === 'potential')) {
            this._go(tabAfter(s.tab, arg));
        } else if (name === 'prev' || name === 'next') {
            s.page = stepPage(s.page, name === 'next' ? 1 : -1, s.pages);
            this._render();
        } else if (name === 'confirm' && arg === 'open') {
            if (!buttonOn(v.enabled, 'btnConfirmBond')) return;
            s.confirm = true;
            this._render();
        } else if (name === 'no') {
            s.confirm = false;
            this._render();
        } else if (name === 'yes') {
            s.confirm = false;
            this._render();
            h.onButton('btnConfirmBond');
        } else if (name === 'btn' && arg) {
            h.onButton(arg);
        }
    }

    /** 換分頁：進出看潛力要叫控制器切換一次 */
    private _go(to: BondingPairState['tab']): void {
        const s = this._state;
        if (togglesPotential(s.tab, to)) this._handlers?.onButton(POTENTIAL_TOGGLE);
        s.tab = to;
        s.page = 0;
        this._render();
    }

    private _render(): void {
        if (this.node.active) this._page.render();
    }
}
