/**
 * LobbyScene split step 4 (Shop group, batch 1): Warehouse and ShopMain panels.
 * Method bodies moved from LobbyScene.ts; scene access goes through LobbyShopContext.
 * LobbyScene keeps one-line delegating methods with the original names.
 */
import type { Node } from 'cc';
import { WAREHOUSE_EXPANSION_ITEM } from '../../../core/managers/GameSession';
import { services } from '../../../core/managers/ServiceLoader';
import { warehouseExpandGemCost } from '../../../core/systems/WarehouseCapacity';
import { ITEM_SHOP_OFFERS } from '../../../core/systems/ItemShopPricing';
import type { UIScreenPreviewHost } from '../../components/UIScreenPreviewHost';
import { applyFlowView } from '../../core/NurtureFlowViewApplier';
import { ShopMainController } from '../../core/ShopMainController';
import { WarehousePanelController } from '../../core/WarehousePanelController';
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
    warehouseHost: UIScreenPreviewHost | null = null;
    shopMainHost: UIScreenPreviewHost | null = null;
    private _warehouse: WarehousePanelController | null = null;
    private _shopMain: ShopMainController | null = null;

    constructor(private readonly ctx: LobbyShopContext) {}

    async mountWarehouse(): Promise<void> {
        const warehouse = new WarehousePanelController({
            usedSlots: () => services().session.warehouseUsedSlots,
            expansions: () => services().session.warehouseExpansions,
            storedRecords: () => services().session.inventoryRecords.filter((record) => !record.equippedBy),
            setLocked: (inventoryId, locked) => services().session.setInventoryLocked(inventoryId, locked),
            expand: () => {
                const cost = warehouseExpandGemCost(services().session.warehouseExpansions);
                if (!this.ctx.spendGems(cost)) {
                    services().event.emit('SHOW_TOAST', { message: `玉璧不足：擴容需要 ${cost} 玉璧`, duration: 2 });
                    return false;
                }
                void this.ctx.grantItem(WAREHOUSE_EXPANSION_ITEM, 1, 'SHOP');
                return true;
            },
        });
        this._warehouse = warehouse;
        this.warehouseHost = await this.ctx.mountPreviewScreenHost('WarehouseHost', 'warehouse-panel-screen', [
            { buttonId: 'btnClose', handler: () => { if (this.warehouseHost) this.warehouseHost.node.active = false; } },
            { buttonId: 'btnWarehouseExpand', handler: () => { warehouse.expandSelected(); this.refreshWarehouse(); } },
            { buttonId: 'btnWarehouseSort', handler: () => { warehouse.cycleSort(); this.refreshWarehouse(); } },
            { buttonId: 'btnWarehousePrev', handler: () => { warehouse.moveSelection(-1); this.refreshWarehouse(); } },
            { buttonId: 'btnWarehouseNext', handler: () => { warehouse.moveSelection(1); this.refreshWarehouse(); } },
            { buttonId: 'btnWarehouseLock', handler: () => { warehouse.toggleLockSelected(); this.refreshWarehouse(); } },
        ]);
        this.warehouseHost.node.active = false;
    }

    openWarehouse(): void {
        const host = this.warehouseHost;
        if (!host) {
            this.ctx.showNotOpenYet();
            return;
        }
        host.node.active = true;
        this.ctx.bringNodeToFront(host.node);
        this.refreshWarehouse();
    }

    refreshWarehouse(): void {
        const binder = this.warehouseHost?.binder;
        if (!binder || !this._warehouse || !this.warehouseHost?.node.active) {
            return;
        }
        applyFlowView(binder, this._warehouse.getFlowView());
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
