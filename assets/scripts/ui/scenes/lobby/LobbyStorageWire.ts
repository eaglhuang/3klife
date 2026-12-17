// @spec-source → 背包新畫面（PROG-2-12430）、倉庫新畫面（PROG-2-12446）接大廳（PROG-2-12447）
/** LobbyStorageWire — 開背包與倉庫新頁；取代舊 item-bag-screen 與 warehouse-panel-screen。 */
import { BagPage } from '../../coreux/BagPage';
import { WarehousePage } from '../../coreux/WarehousePage';
import { bagHostOf, warehouseHostOf, type LobbyStorageContext } from './LobbyStorageModel';

export class LobbyStorageWire {
    private _bag: BagPage | null = null;
    private _warehouse: WarehousePage | null = null;

    constructor(private readonly _ctx: LobbyStorageContext) {}

    public openBag(): void {
        if (!this._bag?.node.isValid) this._bag = new BagPage(this._ctx.node, bagHostOf(this._ctx));
        this._bag.open();
    }

    public openWarehouse(): void {
        if (!this._warehouse?.node.isValid) this._warehouse = new WarehousePage(this._ctx.node, warehouseHostOf(this._ctx));
        this._warehouse.open();
    }

    public isOpen(): boolean { return !!(this._bag?.isOpen || this._warehouse?.isOpen); }
    public closeAll(): void { this._bag?.close(); this._warehouse?.close(); }
}
