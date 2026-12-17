// @spec-source → 背包新畫面（PROG-2-12430）
/**
 * BagPage — 背包全螢幕頁面；流程在 BagFlow，這裡只負責開關與重畫。
 * Unity 對照：一個全螢幕 Panel（View），Presenter 是 BagFlow。
 */
import type { Node } from 'cc';
import { BagFlow, type BagFlowHost } from './BagFlow';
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

    constructor(parent: Node, private readonly _host: BagPageHost, name = 'BagPage') {
        this._flow = new BagFlow(_host);
        this._page = new UxPage(parent, name, ({ width, height, insets }) => this._flow.draw(width, height, insets), (action) => { void this.act(action); });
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
        this._page.hide();
        this._host.onClosed?.();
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
