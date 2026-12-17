// @spec-source → 紅顏來信新版型（PROG-2-12467）
/**
 * BeautyLetterPage — 紅顏來信頁，可以直接當 OpeningOfferPopupController 的宿主（mountHost 回傳這個物件）。
 * 控制器只會改 node.active 來開關，所以開關時的重畫與放圖掛在節點事件上。開關預設關、尚未接線。
 */
import { Node } from 'cc';
import type { OpeningOffer } from '../../core/systems/OpeningOffer';
import type { MentorHoldingsButtonBinding } from '../core/MentorHoldingsController';
import { beautyLetterScreen } from './BeautyLetterLayout';
import { beautyLetterView, type BeautySender, type BeautyLetterView } from './BeautyLetterModel';
import { beautyLetterText } from './BeautyLetterText';
import { uxFrame } from './UxDraw';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

/** 返回＝先收起來、不算婉拒，和「赴約」一樣只關窗（付款還沒開放） */
const BUTTON_OF: Readonly<Record<string, string>> = { go: 'btnOfferBuy', back: 'btnOfferBuy', no: 'btnOfferDecline' };

export class BeautyLetterPage {
    /** 沒有舊版 UI 綁定 */
    public readonly binder = null;
    private readonly _page: UxPage;
    private _view: BeautyLetterView | null = null;

    constructor(parent: Node, private readonly _bindings: readonly MentorHoldingsButtonBinding[], lookup?: UxLookup) {
        const t = beautyLetterText(lookup);
        this._page = new UxPage(parent, 'OpeningOfferHost', ({ width, height, insets }) => (
            this._view ? beautyLetterScreen(width, height, this._view, t, insets) : { frame: uxFrame(width, height, insets), items: [] }
        ), (action) => this.act(action));
        this.node.on(Node.EventType.ACTIVE_IN_HIERARCHY_CHANGED, () => {
            if (this.node.active) this._refresh();
            else this._page.hide();
        });
    }

    public get node(): Node { return this._page.node; }

    /** 控制器的 apply：換一封信 */
    public setLetter(offer: OpeningOffer, sender: BeautySender): void {
        this._view = beautyLetterView(offer, sender);
        if (this.node.active) this._refresh();
    }

    public act(action: string): void {
        this._bindings.find((b) => b.buttonId === BUTTON_OF[action])?.handler();
    }

    private _refresh(): void {
        this._page.show();
        this._page.render();
    }
}
