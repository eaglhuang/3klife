/**
 * PrisonCellPanel — 監獄列表彈窗的掛載與刷新（cc 相關，但不寫規則）
 *
 * ?powFour=1：open() 改開四選一畫面（PrisonChoosePanel），列表畫面不掛。
 *
 * 規則與文字都在 PrisonCellController；這裡只負責：
 *   - 依 mountHost 掛上 prison-cell-screen，綁關閉、換頁、每列探望
 *   - 每列的招降／釋放／贖金按鈕由 PrisonActionButtons 動態建立，點擊後交給 controller 並刷新
 *   - 大廳入口的人數與顯示由 entryView() 提供，接線（點擊開啟）由呼叫端做
 *
 * 宿主（LobbyScene）只需要：new PrisonCellPanel({...}).open()，不必知道列表細節。
 */
import type { Node } from 'cc';
import { applyFlowView } from './NurtureFlowViewApplier';
import type { UITemplateBinder } from './UITemplateBinder';
import { mountPrisonActionButtons, type PrisonActionButtons } from './PrisonActionButtons';
import { PRISON_PAGE_SIZE, PrisonCellController, type PrisonCellDeps } from './PrisonCellController';
import { powFourFlagged } from '../../core/systems/PowFour';
import { PrisonChoosePanel } from './PrisonChoosePanel';

export const PRISON_CELL_HOST_NAME = 'PrisonCellHost';
export const PRISON_CELL_SCREEN_ID = 'prison-cell-screen';

export interface PrisonCellButtonBinding {
    readonly buttonId: string;
    readonly handler: () => void;
}

/** 宿主掛上來的畫面：需要 node（開關顯示）與 binder（取節點、套文字） */
export interface PrisonCellHost {
    readonly node: Node;
    readonly binder: UITemplateBinder | null;
}

export interface PrisonCellPanelDeps<H extends PrisonCellHost> extends PrisonCellDeps {
    /** 以下兩項只有 ?powFour=1 的四選一畫面用，沒給也能玩 */
    readonly wallet?: { gold(): number };
    readonly territoryLevel?: () => number;
    /** 掛上畫面（宿主實作，通常是 LobbyScene 的 _mountPreviewScreenHost） */
    mountHost(hostName: string, screenId: string, bindings: PrisonCellButtonBinding[]): Promise<H | null>;
    /** Optional dressing of a freshly built layout (portrait premium skin) */
    decorate?(binder: UITemplateBinder): void;
    /** 把彈窗移到最上層 */
    bringToFront(node: Node): void;
    /** ?powFour=1：斬首前的確認窗；沒給就不能斬 */
    confirmDanger?(view: { title: string; body: string; confirm: string; cancel: string }): Promise<boolean>;
}

export class PrisonCellPanel<H extends PrisonCellHost = PrisonCellHost> {
    private readonly _controller: PrisonCellController;
    private _host: H | null = null;
    private _rowActions: PrisonActionButtons | null = null;

    private _choose: PrisonChoosePanel<H> | null = null;

    constructor(private readonly _deps: PrisonCellPanelDeps<H>) {
        this._controller = new PrisonCellController(_deps);
    }

    /** 大廳入口：沒有俘虜就隱藏；標出人數 */
    entryView(): { visible: boolean; label: string } {
        return this._controller.entryView();
    }

    /** 開啟彈窗；第一次開會先掛畫面 */
    async open(): Promise<void> {
        if ((this._deps.powFour ?? powFourFlagged)()) {
            this._choose ??= new PrisonChoosePanel<H>(this._deps);
            await this._choose.open();
            return;
        }
        if (!this._host) await this._mount();
        if (!this._host) return;
        this._host.node.active = true;
        this._deps.bringToFront(this._host.node);
        this.refresh();
    }

    close(): void {
        this._choose?.close();
        if (this._host) this._host.node.active = false;
    }

    /** The layout was rebuilt (rotation): the row buttons went with the old nodes, create them again */
    relayout(): void {
        if (this._choose) { this._choose.refresh(); return; }
        this._mountRows();
        this.refresh();
    }

    /** 把 controller 的 view 套到畫面與按鈕 */
    refresh(): void {
        const view = this._controller.getView();
        const binder = this._host?.binder;
        if (binder) applyFlowView(binder, view);
        this._rowActions?.refresh(view);
    }

    private async _mount(): Promise<void> {
        const rowButtons: PrisonCellButtonBinding[] = [];
        for (let i = 0; i < PRISON_PAGE_SIZE; i++) {
            rowButtons.push({ buttonId: `btnPrisonVisit${i}`, handler: () => { void this._rowAction(i, (uid) => this._controller.visit(uid)); } });
        }
        this._host = await this._deps.mountHost(PRISON_CELL_HOST_NAME, PRISON_CELL_SCREEN_ID, [
            { buttonId: 'btnClosePrison', handler: () => this.close() },
            { buttonId: 'btnPrisonPrev', handler: () => { this._controller.turnPage(-1); this.refresh(); } },
            { buttonId: 'btnPrisonNext', handler: () => { this._controller.turnPage(1); this.refresh(); } },
            ...rowButtons,
        ]);
        this._mountRows();
    }

    private _mountRows(): void {
        const binder = this._host?.binder;
        if (!binder) return;
        const visitNodes = Array.from({ length: PRISON_PAGE_SIZE }, (_, i) => binder.getButton(`btnPrisonVisit${i}`)?.node ?? null);
        this._rowActions = mountPrisonActionButtons({
            visitNodes,
            onRecruit: (i) => { void this._rowAction(i, (uid) => this._controller.recruit(uid)); },
            onRelease: (i) => { void this._rowAction(i, (uid) => this._controller.release(uid)); },
            onRansom: (i) => { void this._rowAction(i, (uid) => this._controller.ransom(uid)); },
            onBehead: (i) => { void this._behead(i); },
        });
        this._deps.decorate?.(binder);
    }

    private async _behead(i: number): Promise<void> {
        const uid = this._controller.pageRows()[i]?.targetUid;
        if (!uid) return;
        const view = this._controller.beheadConfirm(uid);
        if (view && await this._deps.confirmDanger?.(view)) await this._controller.behead(uid);
        this.refresh();
    }

    /** 對目前頁第 i 列的俘虜做一件事，結束後刷新 */
    private async _rowAction(i: number, act: (uid: string) => Promise<string>): Promise<void> {
        const uid = this._controller.pageRows()[i]?.targetUid;
        if (!uid) return;
        await act(uid);
        this.refresh();
    }
}
