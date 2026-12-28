// @spec-source → 背包新畫面（PROG-2-12430）
/**
 * BagPage — 背包全螢幕頁面；流程在 BagFlow，這裡只負責開關與重畫。
 * Unity 對照：一個全螢幕 Panel（View），Presenter 是 BagFlow。
 */
import type { Node } from 'cc';
import { mountUiButton, type UiButtonHandle } from '../kit/UiButton';
import type { UiPopupHandle } from '../kit/UiPopup';
import { BagFlow, type BagFlowHost } from './BagFlow';
import type { UxScreen } from './BagLayout';
import { openTreasureCodex } from './TreasureCodexPopup';
import type { UxFrame } from './UxDraw';
import { UxPage } from './UxPage';

export interface BagPageHost extends BagFlowHost {
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
    /** 使用成功後存檔等收尾 */
    onUsed?: () => void;
    onError?: (error: unknown) => void;
}

export class BagPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private _flow: BagFlow;
    private _codexSlot: UxScreen['codex'];
    private _codexButton: UiButtonHandle | null = null;
    private _codexPopup: UiPopupHandle | null = null;

    constructor(parent: Node, private readonly _host: BagPageHost, name = 'BagPage') {
        this._flow = new BagFlow(_host);
        this._page = new UxPage(parent, name, ({ width, height, insets }) => {
            const screen = this._flow.draw(width, height, insets);
            this._codexSlot = screen.codex;
            return screen;
        }, (action) => { void this.act(action); });
        this._page.afterRender = (_painter, frame) => this._placeCodex(frame);
        this.node = this._page.node;
    }

    public get isOpen(): boolean { return this.node.active; }

    public open(): void {
        this._flow = new BagFlow(this._host);
        this._page.show();
        this._host.bringToFront?.(this.node);
        this._page.render();
    }

    public close(): void {
        if (!this.isOpen) return;
        this._codexPopup?.destroy();
        this._codexPopup = null;
        this._page.hide();
        this._host.onClosed?.();
    }

    /** 寶物圖鑑入口（預覽開關）：畫面有留位置才掛共用按鈕；離開寶物頁籤或開著小視窗時藏起來 */
    private _placeCodex(frame: UxFrame): void {
        const slot = this._flow.modal ? undefined : this._codexSlot;
        if (!slot) {
            if (this._codexButton) this._codexButton.node.active = false;
            return;
        }
        const view = { id: 'bag.treasure_codex', role: 'secondary', text: { literal: slot.label } } as const;
        if (this._codexButton?.node.isValid) this._codexButton.update(view);
        else this._codexButton = mountUiButton(this.node, view, (event) => {
            const codex = event.type === 'press' ? this._host.treasureCodex?.() : undefined;
            if (codex) this._codexPopup = openTreasureCodex(this.node, codex, this._host.lookup, this._host.codexExtras?.());
        });
        this._codexButton.node.active = true;
        const s = frame.scale;
        this._codexButton.place((slot.x + slot.w / 2 - frame.w / 2) * s, (frame.h / 2 - slot.y - slot.h / 2) * s, slot.w * s, slot.h * s);
    }

    public async act(action: string): Promise<void> {
        const flow = this._flow;
        try {
            const next = await flow.act(action);
            if (next.kind === 'none' || flow !== this._flow || !this.node.isValid) return;
            if (next.kind === 'close') { this.close(); next.after?.(); return; }
            if (action === 'yes' || action === 'go') this._host.onUsed?.();
        } catch (error) {
            this._host.onError?.(error);
        }
        if (this.node.isValid && this.isOpen) this._page.render();
    }
}
