// @spec-source → 武將背包（倉庫）系統.md §倉庫；倉庫新畫面（設計圖 橫式／直式 08～10）
/**
 * WarehouseFlow — 倉庫的流程（純 TS）：選排序、點一格、鎖起來／解鎖、擴大倉庫（先問一次）。
 * 取代舊的「上一件／下一件」：整頁格子直接點。擴容價 50、100、之後每次 200，倉庫放滿時一進來就先問要不要擴。
 * Unity 對照：Presenter，WarehousePage 是 View。
 */
import type { InventoryRecord } from '../../core/systems/InventoryProjection';
import { warehouseCapacity, warehouseExpandGemCost, canExpandWarehouse } from '../../core/systems/WarehouseCapacity';
import { nextWarehouseSortKey, sortWarehouseRecords, WAREHOUSE_SORT_KEYS, type WarehouseSortKey } from '../../core/systems/WarehouseSort';
import { warehouseConfirm, warehouseDetail, warehouseExpandView, warehouseSorts, warehouseTile, type WarehouseView } from './WarehouseModel';
import { warehouseScreen, warehousePerPage, type UxScreen } from './WarehouseLayout';
import { warehouseText, type WarehouseT } from './WarehouseText';
import type { UxInsets } from './UxDraw';
import type { UxLookup } from './UxText';

export interface WarehouseFlowHost {
    /** 倉庫裡的物件列（不含已裝在武將身上的） */
    records: () => readonly InventoryRecord[];
    expansions: () => number;
    /** 已用格數；沒給就用 records 的件數 */
    used?: () => number;
    /** 目前靈玉數 */
    gems: () => number;
    /** 擴容一次：host 負責扣靈玉與存檔；錢不夠回 false */
    expand: () => boolean;
    setLocked: (inventoryId: string, locked: boolean) => boolean;
    lookup?: UxLookup;
}

export type WarehouseNext = { kind: 'render' } | { kind: 'close' } | { kind: 'none' };

export class WarehouseFlow {
    private readonly _t: WarehouseT;
    private _sort: WarehouseSortKey = 'quality';
    private _selected: string | null = null;
    private _notice = '';
    private _confirming: boolean;
    private _perPage = 10;

    constructor(private readonly _host: WarehouseFlowHost) {
        this._t = warehouseText(_host.lookup);
        this._selected = this._rows()[0]?.Inventory_ID ?? null;
        // 放滿了一進來就先問要不要擴大
        this._confirming = this._full() && canExpandWarehouse(_host.expansions());
    }

    private _rows(): InventoryRecord[] { return sortWarehouseRecords(this._host.records(), this._sort); }
    private _used(): number { return this._host.used?.() ?? this._host.records().length; }
    private _full(): boolean { return this._used() >= warehouseCapacity(this._host.expansions()); }

    public get modal(): 'confirm' | null { return this._confirming ? 'confirm' : null; }
    public get selectedId(): string | null { return this._selected; }
    public get sort(): WarehouseSortKey { return this._sort; }

    public view(perPage: number): WarehouseView {
        const t = this._t;
        this._perPage = perPage;
        const rows = this._rows();
        if (!rows.some((r) => r.Inventory_ID === this._selected)) this._selected = rows[0]?.Inventory_ID ?? null;
        const index = Math.max(0, rows.findIndex((r) => r.Inventory_ID === this._selected));
        const pages = Math.max(1, Math.ceil(rows.length / perPage));
        const page = Math.min(pages - 1, Math.floor(index / perPage));
        const row = rows.find((r) => r.Inventory_ID === this._selected) ?? null;
        const expansions = this._host.expansions();
        const used = this._used();
        return {
            title: t('ui.warehouse.title'), sub: t('ui.warehouse.sub', String(used), String(warehouseCapacity(expansions))),
            gems: { label: t('UI_SHOP_TAB_GEM'), value: String(this._host.gems()) },
            sortLabel: t('ui.warehouse.sortLabel'), sorts: warehouseSorts(t, this._sort),
            expand: warehouseExpandView(expansions, t),
            tiles: rows.slice(page * perPage, (page + 1) * perPage).map((r) => warehouseTile(r, r.Inventory_ID === this._selected, t)),
            page, pages,
            empty: rows.length === 0 ? { title: t('ui.warehouse.empty.title'), sub: t('ui.warehouse.empty.sub') } : null,
            detail: row ? warehouseDetail(row, this._notice, t) : null,
            confirm: this._confirming ? warehouseConfirm(used, expansions, t) : null,
        };
    }

    public draw(width: number, height: number, insets?: UxInsets): UxScreen {
        return warehouseScreen(width, height, this.view(warehousePerPage(width, height, insets)), this._t, insets);
    }

    public act(action: string): WarehouseNext {
        const [verb, arg] = action.split(':');
        if (this._confirming) return this._actConfirm(verb);
        switch (verb) {
            case 'back': return { kind: 'close' };
            case 'sort': {
                const key = WAREHOUSE_SORT_KEYS[Number(arg)] ?? nextWarehouseSortKey(this._sort);
                this._sort = key; this._notice = '';
                break;
            }
            case 'pick': this._selected = arg; this._notice = ''; break;
            case 'page': {
                const rows = this._rows();
                const pages = Math.max(1, Math.ceil(rows.length / this._perPage));
                const now = Math.floor(Math.max(0, rows.findIndex((r) => r.Inventory_ID === this._selected)) / this._perPage);
                const next = Math.max(0, Math.min(pages - 1, now + Number(arg)));
                this._selected = rows[next * this._perPage]?.Inventory_ID ?? this._selected;
                this._notice = '';
                break;
            }
            case 'expand':
                if (!canExpandWarehouse(this._host.expansions())) return { kind: 'none' };
                this._confirming = true; this._notice = '';
                break;
            case 'lock': this._toggleLock(); break;
            default: return { kind: 'none' };
        }
        return { kind: 'render' };
    }

    private _toggleLock(): void {
        const row = this._rows().find((r) => r.Inventory_ID === this._selected);
        if (!row) return;
        const t = this._t;
        const want = !row.isLocked;
        try {
            this._notice = this._host.setLocked(row.Inventory_ID, want) ? t(want ? 'ui.warehouse.res.locked' : 'ui.warehouse.res.unlocked') : t('ui.warehouse.res.error');
        } catch {
            this._notice = t('ui.warehouse.res.error');
        }
    }

    private _actConfirm(verb: string): WarehouseNext {
        if (verb === 'no') { this._confirming = false; return { kind: 'render' }; }
        if (verb !== 'yes') return { kind: 'none' };
        const t = this._t;
        const cost = warehouseExpandGemCost(this._host.expansions());
        this._confirming = false;
        if (this._host.gems() < cost) { this._notice = t('ui.warehouse.res.lackGems', String(cost), String(this._host.gems())); return { kind: 'render' }; }
        try {
            this._notice = this._host.expand() ? t('ui.warehouse.res.expanded', String(warehouseCapacity(this._host.expansions()))) : t('ui.warehouse.res.lackGems', String(cost), String(this._host.gems()));
        } catch {
            this._notice = t('ui.warehouse.res.error');
        }
        return { kind: 'render' };
    }
}
