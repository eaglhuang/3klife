// @spec-source → 招賢館新畫面（PROG-2-12431）
/**
 * RecruitPage — 招賢館全螢幕頁面；流程與內容在 RecruitFlow，這裡只負責開關與重畫。
 * Unity 對照：一個全螢幕 Panel（View），Presenter 是 RecruitFlow。
 */
import type { Node } from 'cc';
import { RecruitFlow, type RecruitFlowHost } from './RecruitFlow';
import { UxPage } from './UxPage';

export interface RecruitPageHost extends RecruitFlowHost {
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
    /** 招募或尋訪丟錯時；畫面會留在原頁 */
    onError?: (error: unknown) => void;
}

export class RecruitPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private _flow: RecruitFlow;

    constructor(parent: Node, private readonly _host: RecruitPageHost, name = 'RecruitPage') {
        this._flow = new RecruitFlow(_host);
        this._page = new UxPage(parent, name, ({ width, height, insets }) => this._flow.draw(width, height, insets), (action) => { void this.act(action); });
        this.node = this._page.node;
    }

    public get isOpen(): boolean { return this.node.active; }

    public open(): void {
        this._flow = new RecruitFlow(this._host);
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
        } catch (error) {
            this._host.onError?.(error);
        }
        if (this.node.isValid && this.isOpen) this._page.render();
    }
}
