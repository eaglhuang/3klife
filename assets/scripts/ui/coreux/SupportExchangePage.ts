/**
 * SupportExchangePage — 教官兌換頁（繪製層）：讀資料層與版面層畫出來，點擊回報。整頁彈窗（左下返回）＋確認框都用共用元件。
 * 不寫兌換規則與座標；發卡與扣資格由呼叫端給的 deps 做。
 */
import { Label, Node } from 'cc';
import { supportExchangeConfirm, supportExchangeModel, type SupportExchangeState } from '../../core/gacha/SupportExchange';
import type { SupportRulesV1 } from '../../shared/support/SupportRules';
import { supportExchangeLayout } from '../core/SupportExchangeLayout';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import { MaterialPlate } from '../components/MaterialPlate';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import { mountUiPopup, uiConfirm, type UiPopupHandle } from '../kit/UiPopup';
import { uiHostSize, uiInk, uiLabel, uiMaterial, uiNode, uiPlace, uiPx, uiScroll, uiScrollSize, uiString, uiWrite, type UiScroll } from '../kit/UiKitNodes';

export interface SupportExchangePageDeps {
    load(): Promise<SupportExchangeState | null>;
    rules(): SupportRulesV1;
    /** 玩家在確認框按了兌換；呼叫端做完（含領獎畫面）後回來 */
    exchange(cardId: string): Promise<void>;
    onClosed?(): void;
}

export class SupportExchangePage {
    private _popup: UiPopupHandle | null = null;
    private _total: Label | null = null;
    private _scroll: UiScroll | null = null;
    private _cards: Array<{ node: Node; button: UiButtonHandle; face: GeneralRingAvatar | null }> = [];
    private _state: SupportExchangeState | null = null;
    private _busy = false;

    constructor(private readonly _host: Node, private readonly _deps: SupportExchangePageDeps) {}

    get isOpen(): boolean {
        return this._popup !== null;
    }

    async open(): Promise<boolean> {
        // 宿主整頁重建時彈窗會跟著被銷毀
        if (this._popup && !this._popup.node.isValid) this.close();
        if (this._popup) return true;
        const state = await this._deps.load();
        if (!state || !this._host.isValid || this._popup) return this._popup !== null;
        this._state = state;
        const popup = mountUiPopup(this._host, {
            key: 'support-exchange', size: 'full', title: supportExchangeModel(state).title, close: { corner: false, mask: false }, back: true,
            titleCss: supportExchangeLayout(0, 0, 0, false).font.title,
        }, (event) => {
            if (event.type === 'close') this.close();
            if (event.type === 'relayout') this._draw();
        });
        this._popup = popup;
        this._total = uiLabel(popup.content, 'Total');
        this._scroll = uiScroll(popup.content, 'Cards');
        this._draw();
        return true;
    }

    close(): void {
        const popup = this._popup;
        if (!popup) return;
        this._popup = null;
        for (const card of this._cards) card.button.destroy();
        this._cards = [];
        this._total = null;
        this._scroll = null;
        popup.destroy();
        this._deps.onClosed?.();
    }

    private _draw(): void {
        const popup = this._popup;
        const state = this._state;
        const scroll = this._scroll;
        const total = this._total;
        if (!popup || !state || !scroll || !total) return;
        const size = popup.contentSize();
        if (size.width <= 0 || size.height <= 0) return;
        const unit = uiPx(1);
        const screen = uiHostSize(this._host);
        const model = supportExchangeModel(state);
        const layout = supportExchangeLayout(size.width / unit, size.height / unit, model.cards.length, screen.width > screen.height);
        const box = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x * unit, y: b.y * unit, w: b.w * unit, h: b.h * unit });
        const material = uiMaterial(popup.node);
        uiWrite(total, uiString(model.total), box(layout.total), layout.font.total);
        uiInk(total, material);
        uiScrollSize(scroll, box(layout.scroll), layout.contentHeight * unit);
        model.cards.forEach((card, i) => {
            const at = layout.cards[i];
            let view = this._cards[i];
            if (!view) {
                const node = uiNode(scroll.content, `Card:${card.cardId}`);
                for (const part of ['Initial', 'Name', 'Rarity', 'Cost']) uiLabel(node, part);
                const face = card.portraitId ? new GeneralRingAvatar(node, at.art.w * unit, 'Face') : null;
                const button = mountUiButton(node, { id: 'exchange.redeem', role: 'primary', text: card.button }, () => { void this._confirm(card.cardId); });
                view = { node, button, face };
                this._cards[i] = view;
            }
            uiPlace(view.node, box(at.box));
            MaterialPlate.attach(view.node, { kind: 'panel', material });
            const write = (part: string, text: string, place: typeof at.name, font: number, bold: boolean): void => {
                const label = view.node.getChildByName(part)?.getComponent(Label);
                if (!label) return;
                uiWrite(label, text, box(place), font);
                uiInk(label, material, bold);
            };
            const art = box(at.art);
            if (view.face && card.portraitId) {
                view.face.resize(art.w);
                view.face.node.setPosition(art.x, art.y, 0);
                view.face.render({ generalId: card.portraitId, tier: 1, gain: 0, gainText: '' });
            }
            write('Initial', view.face ? '' : Array.from(uiString(card.name))[0], at.art, layout.font.title, true);
            write('Name', uiString(card.name), at.name, layout.font.name, true);
            write('Rarity', card.rarity, at.rarity, layout.font.rarity, false);
            write('Cost', uiString(card.cost), at.cost, layout.font.cost, false);
            view.button.update({
                id: 'exchange.redeem', role: 'primary', text: card.button,
                ...(card.enabled ? {} : { state: { kind: 'disabled' as const } }),
            });
            const b = box(at.button);
            view.button.place(b.x, b.y, b.w, b.h);
        });
    }

    private async _confirm(cardId: string): Promise<void> {
        const state = this._state;
        if (!state || this._busy) return;
        const ask = supportExchangeConfirm(this._deps.rules(), state, cardId);
        if (!ask) return;
        this._busy = true;
        try {
            const answer = await uiConfirm(this._host, {
                key: 'support-exchange', title: ask.title, body: { literal: ask.lines.map(uiString).join('\n') }, confirm: ask.confirm, cancel: ask.cancel,
            });
            if (answer !== 'confirm' || !this._popup) return;
            await this._deps.exchange(cardId);
            const next = await this._deps.load();
            if (next && this._popup) {
                this._state = next;
                this._draw();
            }
        } finally {
            this._busy = false;
        }
    }
}
