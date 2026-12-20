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

    constructor(private readonly ctx: LobbyShopContext) {}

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
