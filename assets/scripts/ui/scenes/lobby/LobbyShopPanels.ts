/**
 * LobbyScene split step 4 (Shop group, batch 1): Warehouse and ShopMain panels.
 * Method bodies moved from LobbyScene.ts; scene access goes through LobbyShopContext.
 * LobbyScene keeps one-line delegating methods with the original names.
 */
import { tapGuard } from '../../../core/systems/TapGuardCore';
import { rebuildOnRotate } from '../../core/OrientationSceneReload';
import type { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { ITEM_SHOP_OFFERS } from '../../../core/systems/ItemShopPricing';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { dressShopChoosePage } from '../../core/PremiumPageSkin';
import { ShopMainController } from '../../core/ShopMainController';
import { dressShopMainContent } from '../../core/LobbyMaterialSkin';
import { ShopChooseController, shopChooseTranslator, SHOP_TABS, SHOP_TILE_SLOTS, type ShopChooseView } from '../../core/ShopChooseController';
import { peekOrientation } from '../../core/OrientationManager';
import type { ScreenButtonBinding } from './LobbyConstants';

/** What the Shop panels need from the scene (implemented by LobbyScene). */
export interface LobbyShopContext {
    mountPreviewScreenHost(hostName: string, screenId: string, bindings?: ScreenButtonBinding[], retain?: boolean): Promise<UIScreenPreviewHost>;
    bringNodeToFront(node: Node): void;
    showNotOpenYet(): void;
    returnToLobbyHall(): void;
    refreshWalletPreviewState(): void;
    /** Gem balance and spend stay in LobbyScene (api-bypass ratchet: regulated currency/inventory calls are not moved). */
    gems(): number;
    spendGems(amount: number): boolean;
    grantItem(itemId: string, quantity: number, source: 'SHOP'): unknown;
}

export class LobbyShopPanels {
    shopMainHost: UIScreenPreviewHost | null = null;
    private _shopMain: ShopMainController | null = null;
    /** 直式才用的新商城（shop-choose-screen，掛在同一個 ShopMainHost 上）；橫式維持舊 shop-main-screen */
    private _shopChoose: ShopChooseController | null = null;
    /** ShopMain 這個 UI 要顯示的畫面 id；直式為 shop-choose-screen */
    shopScreenId = 'shop-main-screen';

    constructor(private readonly ctx: LobbyShopContext) {}

    async mountShopMain(): Promise<void> {
        if (peekOrientation() === 'portrait') { await this._mountShopChoose(); return; }
        this._shopMain = new ShopMainController({
            gems: () => this.ctx.gems(),
            owned: (itemId) => services().session.itemCount(itemId),
            spendGems: (amount) => this.ctx.spendGems(amount),
            grant: (itemId, quantity) => this.ctx.grantItem(itemId, quantity, 'SHOP'),
            translate: shopChooseTranslator(services().i18n),
        });
        this.shopMainHost = await this.ctx.mountPreviewScreenHost('ShopMainHost', 'shop-main-screen', [
            { buttonId: 'btnClose', handler: () => { this.ctx.returnToLobbyHall(); } },
            ...ITEM_SHOP_OFFERS.map((_, i) => ({ buttonId: `shopRow${i}`, handler: () => { void this.onTapShopOffer(i); } })),
        ]);
        // 內容區掛大廳白瓷底板（重掛安全）；直屏 shop-choose 不掛
        const binder = this.shopMainHost.binder;
        if (binder) dressShopMainContent((name) => binder.getNode(name));
    }

    private async _mountShopChoose(): Promise<void> {
        const choose = new ShopChooseController({
            gems: () => this.ctx.gems(),
            owned: (itemId) => services().session.itemCount(itemId),
            spendGems: (amount) => this.ctx.spendGems(amount),
            grant: (itemId, quantity) => this.ctx.grantItem(itemId, quantity, 'SHOP'),
            translate: shopChooseTranslator(services().i18n),
        });
        this._shopChoose = choose;
        this.shopScreenId = 'shop-choose-screen';
        const after = (): void => { this.refreshShopMain(); };
        const bindings: ScreenButtonBinding[] = [
            { buttonId: 'btnShopBack', handler: () => { choose.cancel(); this.ctx.returnToLobbyHall(); } },
            { buttonId: 'btnShopBuy', handler: () => { choose.askBuy(); after(); } },
            { buttonId: 'btnShopNo', handler: () => { choose.cancel(); after(); } },
            { buttonId: 'btnShopYes', handler: () => { void tapGuard.runExclusive(() => choose.confirmBuy().then(() => { this.ctx.refreshWalletPreviewState(); after(); })); } },
        ];
        for (let i = 0; i < SHOP_TILE_SLOTS; i++) bindings.push({ buttonId: `btnShopTile${i}`, handler: () => { choose.select(i); after(); } });
        SHOP_TABS.forEach((tab, i) => bindings.push({ buttonId: `btnShopTab${i}`, handler: () => { choose.selectTab(tab); after(); } }));
        this.shopMainHost = await this.ctx.mountPreviewScreenHost('ShopMainHost', 'shop-choose-screen', bindings);
        rebuildOnRotate(this.shopMainHost, after);
    }

    private async onTapShopOffer(index: number): Promise<void> {
        await this._shopMain?.tapOffer(index);
        this.ctx.refreshWalletPreviewState();
        this.refreshShopMain();
    }

    openShopMain(): void {
        this._shopMain?.open();
        this._shopChoose?.open();
    }

    refreshShopMain(): void {
        const binder = this.shopMainHost?.binder;
        if (!binder) return;
        if (this._shopChoose) {
            const view: ShopChooseView = this._shopChoose.getView();
            applyFlowView(binder, view);
            void dressShopChoosePage((name) => binder.getNode(name), (id) => !!view.enabled[id], SHOP_TABS.length, SHOP_TILE_SLOTS);
        }
        else if (this._shopMain) applyFlowView(binder, this._shopMain.getView());
    }
}
