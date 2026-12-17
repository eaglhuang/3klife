// @spec-source → 大廳「更多」、諸侯榜、日報派人接線（PROG-2-12434）
/**
 * LobbyCoreUxWire — 把新畫面接到大廳：LobbyScene 給一份 context，再呼叫 openMore／openLords／openDaily／openDispatch。
 * 信箱已由 MindRequestPanel 接好，典禮在 LobbySeasonPanels。
 */
import type { Node } from 'cc';
import { isDecisionPopupOpen } from '../LobbyPopupLayer';
import { DailyDispatchPage } from '../../coreux/DailyDispatchPage';
import { openLordsBoard } from '../../coreux/LordsBoardPage';
import { moreMenuHasDot, type MoreMenuItemId } from '../../coreux/MoreMenuModel';
import { openMoreMenu } from '../../coreux/MoreMenuPage';
import { dailyDispatchHostOf, lordsSourceOf, moreSourceOf, pickMore, type LobbyCoreUxContext } from './LobbyCoreUxModel';

export class LobbyCoreUxWire {
    private _daily: DailyDispatchPage | null = null;
    private _dailySeen = false;

    constructor(private readonly _ctx: LobbyCoreUxContext) {}

    /** ☰ 鈕要不要亮 */
    public hasDot(): boolean { return moreMenuHasDot(moreSourceOf(this._ctx, this._dailySeen)); }

    public openMore(): void {
        const ctx = this._ctx;
        openMoreMenu(ctx.node, {
            source: () => moreSourceOf(ctx, this._dailySeen), onPick: (id) => this.pick(id), lookup: ctx.lookup,
            bringToFront: (node) => ctx.bringToFront(node),
            onOpen: () => ctx.holdBanners?.(true), onClose: () => ctx.holdBanners?.(false),
        });
    }

    public pick(id: MoreMenuItemId): void { pickMore(id, this._ctx, this); }

    public openLords(): void {
        const ctx = this._ctx;
        openLordsBoard(ctx.node, {
            source: lordsSourceOf(ctx.session(), (id) => ctx.nameOf(id)), openWorldMap: () => this.pick('sandtable'),
            lookup: ctx.lookup, bringToFront: (node) => ctx.bringToFront(node),
        });
    }

    /** 開日報；俘虜處置等要決定的彈窗開著就不開，回 false（日報仍在，不算看過） */
    public openDaily(): boolean {
        const children = (this._ctx.node?.children ?? []).map((c) => ({ name: c.name, active: c.active }));
        if (isDecisionPopupOpen(children)) return false;
        this._dailySeen = true;
        this._dailyPage().openDaily();
        return true;
    }

    public openDispatch(): void { this._dailyPage().openDispatch(); }

    /** 日報頁現在開著的節點；沒開就回 null（全畫面頁開著時要收起、回大廳壓層用） */
    public openDailyNode(): Node | null { return this._daily?.node.isValid && this._daily.isOpen ? this._daily.node : null; }

    /** 全畫面頁開著時先收起日報頁 */
    public hideDaily(): void { this._daily?.close(); }

    private _dailyPage(): DailyDispatchPage {
        if (!this._daily?.node.isValid) this._daily = new DailyDispatchPage(this._ctx.node, dailyDispatchHostOf(() => this._ctx.session(), this._ctx));
        return this._daily;
    }
}
