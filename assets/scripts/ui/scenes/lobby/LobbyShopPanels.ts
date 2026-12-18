/**
 * LobbyScene split step 4 (Shop group, batch 1): Warehouse and ShopMain panels.
 * Method bodies moved from LobbyScene.ts; scene access goes through LobbyShopContext.
 * LobbyScene keeps one-line delegating methods with the original names.
 */
import type { Node } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { ITEM_SHOP_OFFERS } from '../../../core/systems/ItemShopPricing';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { ShopMainController } from '../../core/ShopMainController';
import { ShopChooseController, SHOP_TILE_SLOTS, type ShopChooseView } from '../../core/ShopChooseController';
import { SHOP_PORTRAIT_ON } from '../../../shared/shop/ShopRules';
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
    /** 直屏新商城（shop-choose-screen）；旗標 SHOP_PORTRAIT_ON 關閉時全部不建立 */
    shopChooseHost: UIScreenPreviewHost | null = null;
    private _shopChoose: ShopChooseController | null = null;

    constructor(private readonly ctx: LobbyShopContext) {}

    /** 大廳「商城」入口是否改走直屏新商城（SHOP_PORTRAIT_ON；關時為 false，走舊畫面） */
    usesShopChoose(): boolean {
        return SHOP_PORTRAIT_ON;
    }

    async openShopChoose(): Promise<void> {
        if (!SHOP_PORTRAIT_ON) return;
        if (!this.shopChooseHost) await this.mountShopChoose();
        this._shopChoose?.open();
        if (this.shopChooseHost) this.shopChooseHost.node.active = true;
        this.refreshShopChoose();
    }

    private async mountShopChoose(): Promise<void> {
        if (!SHOP_PORTRAIT_ON) return;
        this._shopChoose = new ShopChooseController({
            gems: () => this.ctx.gems(),
            owned: (itemId) => services().session.itemCount(itemId),
            spendGems: (amount) => this.ctx.spendGems(amount),
            grant: (itemId, quantity) => this.ctx.grantItem(itemId, quantity, 'SHOP'),
            translate: (key, fallback) => { const text = services().i18n.t(key); return text && text !== key ? text : fallback; },
        });
        const tiles: ScreenButtonBinding[] = [];
        for (let i = 0; i < SHOP_TILE_SLOTS; i++) {
            tiles.push({ buttonId: `btnShopTile${i}`, handler: () => { this._shopChoose?.select(i); this.refreshShopChoose(); } });
        }
        this.shopChooseHost = await this.ctx.mountPreviewScreenHost('ShopChooseHost', 'shop-choose-screen', [
            { buttonId: 'btnShopBack', handler: () => { this.closeShopChoose(); } },
            ...tiles,
            { buttonId: 'btnShopBuy', handler: () => { this._shopChoose?.askBuy(); this.refreshShopChoose(); } },
            { buttonId: 'btnShopNo', handler: () => { this._shopChoose?.cancel(); this.refreshShopChoose(); } },
            { buttonId: 'btnShopYes', handler: () => { void this.onConfirmShopChoose(); } },
        ]);
        this.shopChooseHost.node.active = false;
    }

    private async onConfirmShopChoose(): Promise<void> {
        await this._shopChoose?.confirmBuy();
        this.ctx.refreshWalletPreviewState();
        this.refreshShopChoose();
    }

    private closeShopChoose(): void {
        this._shopChoose?.cancel();
        if (this.shopChooseHost) this.shopChooseHost.node.active = false;
        this.ctx.returnToLobbyHall();
    }

    refreshShopChoose(): void {
        const binder = this.shopChooseHost?.binder;
        if (binder && this._shopChoose) applyFlowView(binder, this._shopChoose.getView() as ShopChooseView);
    }

    async mountShopMain(): Promise<void> {
        this._shopMain = new ShopMainController({
            gems: () => this.ctx.gems(),
            owned: (itemId) => services().session.itemCount(itemId),
            spendGems: (amount) => this.ctx.spendGems(amount),
            grant: (itemId, quantity) => this.ctx.grantItem(itemId, quantity, 'SHOP'),
        });
        this.shopMainHost = await this.ctx.mountPreviewScreenHost('ShopMainHost', 'shop-main-screen', [
            { buttonId: 'btnClose', handler: () => { this.ctx.returnToLobbyHall(); } },
            ...ITEM_SHOP_OFFERS.map((_, i) => ({ buttonId: `shopRow${i}`, handler: () => { void this.onTapShopOffer(i); } })),
        ]);
    }

    private async onTapShopOffer(index: number): Promise<void> {
        await this._shopMain?.tapOffer(index);
        this.ctx.refreshWalletPreviewState();
        this.refreshShopMain();
    }

    openShopMain(): void {
        this._shopMain?.open();
    }

    refreshShopMain(): void {
        const binder = this.shopMainHost?.binder;
        if (binder && this._shopMain) applyFlowView(binder, this._shopMain.getView());
    }
}
