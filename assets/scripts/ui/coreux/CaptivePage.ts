// @spec-source → 俘虜處置新版型（PROG-2-12465）
/**
 * CaptivePage — 俘虜處置頁：先選再按確定，規則全在 PrisonerDisposalController。開關預設關、尚未接線。
 * Unity 對照：MVP 的 View，Presenter 是既有的控制器。
 */
import type { Node } from 'cc';
import type { PowDecision } from '../../core/systems/PrisonerOfWar';
import type { PrisonerDisposalController } from '../core/PrisonerDisposalController';
import { captiveScreen } from './CaptiveLayout';
import { captiveView } from './CaptiveModel';
import { captiveText } from './CaptiveText';
import { uxFrame } from './UxDraw';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface CaptiveHost {
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
    /** 被別的視窗蓋住時回 false，這次點擊不算 */
    usable?: () => boolean;
    /** 結果頁按「看看某某」 */
    viewGeneral: (generalId: string) => void;
    /** 送禮成功後的道謝 */
    gifted?: (generalId: string) => void;
    failed: (error: unknown) => void;
    onClosed?: () => void;
}

export class CaptivePage {
    private readonly _page: UxPage;
    private _busy = false;

    constructor(parent: Node, private readonly _ctrl: PrisonerDisposalController, private readonly _host: CaptiveHost) {
        const t = captiveText(_host.lookup);
        this._page = new UxPage(parent, 'CaptivePage', ({ width, height, insets }) => {
            const view = captiveView(_ctrl, t);
            return view ? captiveScreen(width, height, view, t, insets) : { frame: uxFrame(width, height, insets), items: [] };
        }, (action) => { void this.act(action); });
    }

    public get node(): Node { return this._page.node; }
    public get isOpen(): boolean { return this.node.active; }

    /** 沒有待處置的俘虜就不開 */
    public open(): boolean {
        if (!this._ctrl.hasPending()) return false;
        this._ctrl.open();
        this._page.show();
        this._host.bringToFront?.(this.node);
        this._page.render();
        return true;
    }

    public close(): void {
        if (!this.isOpen) return;
        this._page.hide();
        this._host.onClosed?.();
    }

    /** 存檔完成前不收第二次點擊，免得同一位處置兩次 */
    public async act(action: string): Promise<void> {
        if (this._busy || !this.isOpen || this._host.usable?.() === false) return;
        this._busy = true;
        try {
            await this._run(action);
        } catch (error) {
            this._host.failed(error);
        } finally {
            this._busy = false;
            if (this.isOpen) this._page.render();
        }
    }

    private async _run(action: string): Promise<void> {
        const ctrl = this._ctrl;
        if (action.startsWith('pick:')) { ctrl.select(action.slice(5) as PowDecision); return; }
        switch (action) {
            case 'back':
                this.close();
                return;
            case 'go':
                if (ctrl.phase === 'choose') await ctrl.confirm();
                else if (!ctrl.next()) this.close();
                return;
            case 'more': {
                if (ctrl.phase === 'choose') { ctrl.cycle(1); return; }
                const id = ctrl.joinedGeneralId;
                if (id) this._host.viewGeneral(id);
                return;
            }
            case 'gift': {
                const id = ctrl.targetUid;
                const result = await ctrl.gift();
                if (id && result?.ok) this._host.gifted?.(id);
            }
        }
    }
}
