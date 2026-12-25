/**
 * LobbyScene split step 6 (Shop group, batch 3): WishAltar and OpeningOffer panels.
 * Method bodies moved from LobbyScene.ts; scene access goes through LobbyWishOfferContext.
 * LobbyScene keeps one-line delegating methods; JournalHub linkage stays in the scene (closeJournalHubChild callback).
 */
import { rebuildOnRotate } from '../../core/OrientationSceneReload';
import type { Node } from 'cc';
import { isReturnFromBattle } from '../../../core/systems/PostBattleQuietGate';
import { buildOfferDigestNote } from '../../../core/systems/SeasonDigest';
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import { services } from '../../../core/managers/ServiceLoader';
import { parseOpeningOfferTable } from '../../../core/systems/OpeningOffer';
import { ITEM_WISH_SPEED_CARD } from '../../../core/systems/PlayerInventory';
import { SPEED_CARD_PRICE } from '../../../core/systems/WishPool';
import { isTutorialBattle } from '../../../shared/BattleEntryParams';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { economySubsidyBannerText } from '../../core/DailySubsidyNotice';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { OpeningOfferPopupController } from '../../core/OpeningOfferPopupController';
import { WishAltarController, WISH_ALTAR_SLOTS } from '../../core/WishAltarController';
import type { ScreenButtonBinding } from './LobbyConstants';

/** What the WishAltar / OpeningOffer panels need from the scene (implemented by LobbyScene). */
export interface LobbyWishOfferContext {
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    bringNodeToFront(node: Node): void;
    refreshWalletPreviewState(): void;
    canRetainFlowHosts(): boolean;
    closeJournalHubChild(child: UIScreenPreviewHost | null): void;
    hideHallBubble(): void;
    refreshLobbyHallAltar(): void;
    isReady(): boolean;
    /** 別的視窗（俘虜處置、必要通知…）開著時紅顏來信先讓路（第 12 版修錯 7） */
    isOtherPanelOpen(): boolean;
    refreshMindPanel(): void;
    addSessionUnsubscriber(unsubscribe: () => void): void;
    /** Gem balance and spend stay in LobbyScene (api-bypass ratchet: regulated currency/inventory calls are not moved). */
    gems(): number;
    spendGems(amount: number): boolean;
    grantItem(itemId: string, quantity: number, source: 'SHOP'): unknown;
}

export class LobbyWishOfferPanels {
    wishAltarHost: UIScreenPreviewHost | null = null;
    openingOfferPopup: OpeningOfferPopupController<UIScreenPreviewHost> | null = null;
    private _wishAltar: WishAltarController | null = null;

    constructor(private readonly ctx: LobbyWishOfferContext) {}

    async mountWishAltar(): Promise<void> {
        const altar = new WishAltarController({
            now: () => Date.now(),
            pool: () => services().session.wishPool,
            speedCards: () => services().session.itemCount(ITEM_WISH_SPEED_CARD),
            startWish: (itemId, nowMs) => services().session.startWish(itemId, nowMs),
            speedUp: (wishId, cards, nowMs) => services().session.speedUpWish(wishId, cards, nowMs),
            // 加速卡可用玉買（SPEED_CARD_PRICE 玉／張）；addItem 在第一個 await 前就改好背包，接著 speedUp 馬上看得到卡
            gems: () => this.ctx.gems(),
            buyCard: () => {
                if (!this.ctx.spendGems(SPEED_CARD_PRICE)) return false;
                void this.ctx.grantItem(ITEM_WISH_SPEED_CARD, 1, 'SHOP');
                this.ctx.refreshWalletPreviewState();
                return true;
            },
            claim: (nowMs) => services().session.claimWishes(nowMs),
            subsidyBanner: (nowMs) => economySubsidyBannerText(services().session.dailySubsidy, nowMs),
        });
        this._wishAltar = altar;
        const afterAction = (ok: boolean): void => {
            if (ok) void services().session.save().catch(() => undefined);
            this.refreshWishAltar();
        };
        const slotHandlers = Array.from({ length: WISH_ALTAR_SLOTS }, (_, i) => ({ buttonId: `waSlot${i}`, handler: () => { afterAction(altar.tapSlot(i)); } }));
        this.wishAltarHost = await this.ctx.mountPreviewScreenHost('WishAltarHost', 'wish-altar-screen', [
            { buttonId: 'btnClose', handler: () => { this.ctx.closeJournalHubChild(this.wishAltarHost); } },
            { buttonId: 'btnPrevItem', handler: () => { altar.prevItem(); this.refreshWishAltar(); } },
            { buttonId: 'btnNextItem', handler: () => { altar.nextItem(); this.refreshWishAltar(); } },
            { buttonId: 'btnWish', handler: () => { afterAction(altar.wish()); } },
            { buttonId: 'btnClaim', handler: () => { afterAction(altar.claim()); } },
            ...slotHandlers,
        ], this.ctx.canRetainFlowHosts());
        this.wishAltarHost.node.active = false;
        rebuildOnRotate(this.wishAltarHost, () => { this.refreshWishAltar(); });
    }

    openWishAltar(): void {
        this.ctx.hideHallBubble();
        const host = this.wishAltarHost;
        if (!host || !this._wishAltar) {
            return;
        }
        this._wishAltar.reset();
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
        this.refreshWishAltar();
    }

    refreshWishAltar(): void {
        const binder = this.wishAltarHost?.binder;
        if (!binder || !this._wishAltar) {
            return;
        }
        applyFlowView(binder, this._wishAltar.getFlowView());
        this.ctx.refreshLobbyHallAltar();
    }

    /** 戰後靜默閘：有紅顏來信就收進信箱（同一季只一則，點「去看看」才拆信） */
    fileQuietOfferNote(): void {
        const popup = this.openingOfferPopup;
        if (!popup?.hasPending()) return;
        const session = services().session;
        if (session.fileSeasonDigest([buildOfferDigestNote(session.gameTime.totalSeasonsElapsed)]) === 0) return;
        void session.save().catch(() => undefined);
        this.ctx.refreshMindPanel();
    }

    async mountOpeningOffer(): Promise<void> {
        let table = null;
        try {
            const raw = await services().resource.loadJson<unknown>('data/opening-offers', { tags: ['LobbyScene'] });
            const parsed = parseOpeningOfferTable(raw);
            table = parsed.ok ? parsed.table : null;
        } catch {
            table = null;
        }
        if (!table) return;
        const offers = table;
        const popup = new OpeningOfferPopupController<UIScreenPreviewHost>({
            mountHost: (bindings) => this.ctx.mountPreviewScreenHost('OpeningOfferHost', 'opening-offer-screen', bindings, false),
            apply: (host, view) => { if (host.binder) applyFlowView(host.binder, view); },
            next: (now) => services().session.nextOpeningOffer(offers, isTutorialBattle(services().session.clearedStageIds), now),
            resolve: async (offerId, outcome, now) => {
                const session = services().session;
                const ok = session.resolveOpeningOffer(offers, offerId, outcome, now);
                if (ok) await session.save().catch(() => undefined);
                return ok;
            },
            now: () => Date.now(),
            // 大廳載入完成（_ready 在 SceneLoadProgress.complete() 前設定）才允許開窗，避免黑畫面載入中跳出
            isReady: () => this.ctx.isReady(),
            isBlocked: () => this.ctx.isOtherPanelOpen(),
            toast: (message) => { services().event.emit('SHOW_TOAST', { message, duration: 2.5 }); },
            // 支付未接、尚未開放購買：不自動跳窗，收進信箱
            autoOpen: false,
            onQuiet: () => { this.fileQuietOfferNote(); },
        });
        await popup.mount();
        this.openingOfferPopup = popup;
        const check = (): void => {
            // 戰後首次回大廳靜默閘：紅顏來信收進信箱，玩家自己點「去看看」才開
            if (isReturnFromBattle()) { this.fileQuietOfferNote(); return; }
            if (popup.host && popup.tryOpen()) this.ctx.bringNodeToFront(popup.host.node);
        };
        this.ctx.addSessionUnsubscriber(services().event.on(GAME_SESSION_EVENTS.BattleSettled, check));
        this.ctx.addSessionUnsubscriber(services().event.on(GAME_SESSION_EVENTS.Loaded, check));
        check();
    }
}
