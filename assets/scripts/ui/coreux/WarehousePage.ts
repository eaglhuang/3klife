// @spec-source → 倉庫新畫面（設計圖 橫式／直式 08～10）
/**
 * WarehousePage — 倉庫全螢幕頁面；流程在 WarehouseFlow，這裡只負責開關與重畫。
 * Unity 對照：一個全螢幕 Panel（View），Presenter 是 WarehouseFlow。
 */
import type { Node } from 'cc';
import { WarehouseFlow, type WarehouseFlowHost } from './WarehouseFlow';
import { UxPage } from './UxPage';

export interface WarehousePageHost extends WarehouseFlowHost {
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
    /** 擴容或鎖定後存檔等收尾 */
    onChanged?: () => void;
}

export class WarehousePage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private _flow: WarehouseFlow;

    constructor(parent: Node, private readonly _host: WarehousePageHost, name = 'WarehousePage') {
        this._flow = new WarehouseFlow(_host);
        this._page = new UxPage(parent, name, ({ width, height, insets }) => this._flow.draw(width, height, insets), (action) => { this.act(action); });
        this.node = this._page.node;
    }

    public get isOpen(): boolean { return this.node.active; }

    public open(): void {
        this._flow = new WarehouseFlow(this._host);
        this._page.show();
        this._host.bringToFront?.(this.node);
        this._page.render();
    }

    public close(): void {
        if (!this.isOpen) return;
        this._page.hide();
        this._host.onClosed?.();
    }

    public act(action: string): void {
        const next = this._flow.act(action);
        if (next.kind === 'none') return;
        if (next.kind === 'close') { this.close(); return; }
        if (action === 'yes' || action === 'lock') this._host.onChanged?.();
        if (this.node.isValid && this.isOpen) this._page.render();
    }
}
