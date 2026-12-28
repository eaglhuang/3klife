// @spec-source → 太守府新畫面（PROG-2-12409）
/**
 * GovernorHallPage — 太守府：看這一季進來多少、問過一次才升級、錢糧不夠時帶去內政。
 * 資料與動作全由 host 提供；扣錢、扣糧、存檔由宿主做。
 *
 * Unity 對照：像一個 RuntimePanel，Presenter 是宿主傳進來的回呼。
 */
import { openMoraleWarning } from './MoraleWarning';
import type { Node } from 'cc';
import { governorHallAction, governorHallScreen, type GovernorHallState } from './GovernorHallLayout';
import { governorHallText, type GovernorHallT } from './GovernorHallText';
import { UxPage } from './UxPage';
import type { UxLookup } from './UxText';

export interface GovernorHallHost {
    state: () => GovernorHallState;
    /** 付錢、記下升級並存檔 */
    upgrade: () => void;
    /** 這一頁關掉後打開內政 */
    openDomestic: () => void;
    /** 這一頁關掉後打開征伐 */
    openCampaign: () => void;
    lookup?: UxLookup;
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
}

export class GovernorHallPage {
    public readonly node: Node;
    private readonly _page: UxPage;
    private readonly _t: GovernorHallT;
    private _confirming = false;

    constructor(parent: Node, private readonly _host: GovernorHallHost, name = 'GovernorHallPage') {
        this._t = governorHallText(_host.lookup);
        this._page = new UxPage(parent, name, ({ width, height, insets }) => governorHallScreen(width, height, _host.state(), this._confirming, this._t, insets), (action) => { this._act(action); });
        this.node = this._page.node;
    }

    public get isOpen(): boolean { return this.node.active; }

    public open(): void {
        this._confirming = false;
        this._page.show();
        this._host.bringToFront?.(this.node);
        this._page.render();
        const unrest = this._host.state().unrest;
        if (unrest?.view.level === 'warn') openMoraleWarning(this.node, unrest.view, this._host.lookup);
    }

    public close(): void {
        if (!this.isOpen) return;
        this._page.hide();
        this._host.onClosed?.();
    }

    private _act(action: string): void {
        if (this._confirming) {
            // 確認窗開著時，後面的按鈕不算數
            if (action !== 'yes' && action !== 'no') return;
            this._confirming = false;
            if (action === 'yes') this._host.upgrade();
        } else if (action === 'back') {
            this.close();
            return;
        } else if (governorHallAction(this._host.state()) === 'upgrade') {
            this._confirming = true;
        } else {
            const campaign = governorHallAction(this._host.state()) === 'campaign';
            this.close();
            if (campaign) this._host.openCampaign();
            else this._host.openDomestic();
            return;
        }
        this._page.render();
    }
}
