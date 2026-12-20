// @spec-source → 武將背包（倉庫）系統.md §倉庫；倉庫新畫面（設計圖 橫式／直式 08～10）
/**
 * WarehouseModel — 倉庫要畫的內容（純 TS）：排序頁籤、格子、右邊說明、擴大倉庫確認。
 * 容量、擴容價、排序沿用 WarehouseCapacity／WarehouseSort，這裡不重算。
 * Unity 對照：ViewModel，Layout 只負責排版。
 */
import { gearDefinitionOf } from '../../core/systems/GearDefinitions';
import type { InventoryRecord } from '../../core/systems/InventoryProjection';
import { WAREHOUSE_EXPAND_STEP, warehouseCapacity, warehouseExpandGemCost, canExpandWarehouse } from '../../core/systems/WarehouseCapacity';
import { WAREHOUSE_SORT_KEYS, type WarehouseSortKey } from '../../core/systems/WarehouseSort';
import { gearIconPath } from '../core/ItemIconArt';
import type { WarehouseT, WarehouseTextKey } from './WarehouseText';

export interface WarehouseTile { id: string; name: string; icon: string | null; count: number; locked: boolean; quality: string; on: boolean }
export interface WarehouseDetail {
    id: string; name: string; icon: string | null; kind: string; stats: string; note: string; notice: string; locked: boolean;
    lock: { label: string; gold: boolean };
}
export interface WarehouseConfirmView { title: string; lines: readonly string[]; no: string; yes: string }
export interface WarehouseView {
    title: string; sub: string; gems: { label: string; value: string };
    sortLabel: string; sorts: readonly { label: string; on: boolean }[];
    expand: { label: string; disabled: boolean };
    tiles: readonly WarehouseTile[]; page: number; pages: number;
    empty: { title: string; sub: string } | null;
    detail: WarehouseDetail | null;
    confirm: WarehouseConfirmView | null;
}

/** 品質 → 格子框色樣式：R 藍、SR 紫、SSR／UR 金，其他用一般框 */
export function qualityStyle(quality: string): 'row' | 'rowR' | 'rowSR' | 'rowSSR' {
    if (quality === 'R') return 'rowR';
    if (quality === 'SR') return 'rowSR';
    if (quality === 'SSR' || quality === 'UR') return 'rowSSR';
    return 'row';
}

export function warehouseName(record: Readonly<InventoryRecord>, t: WarehouseT): string {
    return gearDefinitionOf(record.Gear_ID)?.name ?? t(`ui.warehouse.type.${record.Item_Type}` as WarehouseTextKey);
}

const STAT_ORDER = ['str', 'int', 'lea', 'pol', 'cha', 'hp'] as const;

export function warehouseStats(record: Readonly<InventoryRecord>, t: WarehouseT): string {
    const stats = gearDefinitionOf(record.Gear_ID)?.stats ?? {};
    const parts = STAT_ORDER.filter((k) => typeof stats[k] === 'number' && stats[k] !== 0).map((k) => `${t(`ui.warehouse.stat.${k}` as WarehouseTextKey)} +${stats[k]}`);
    return parts.length > 0 ? parts.join('  ') : t('ui.warehouse.noStats');
}

export function warehouseKind(record: Readonly<InventoryRecord>, t: WarehouseT): string {
    const slot = gearDefinitionOf(record.Gear_ID)?.slot;
    const type = slot ? t(`ui.warehouse.slot.${slot}` as WarehouseTextKey) : t(`ui.warehouse.type.${record.Item_Type}` as WarehouseTextKey);
    return record.Quality ? `${type}　${record.Quality}` : type;
}

export function warehouseTile(record: Readonly<InventoryRecord>, on: boolean, t: WarehouseT): WarehouseTile {
    const name = warehouseName(record, t);
    return { id: record.Inventory_ID, name, icon: gearIconPath(record.Gear_ID), count: record.Quantity, locked: !!record.isLocked, quality: record.Quality, on };
}

export function warehouseDetail(record: Readonly<InventoryRecord>, notice: string, t: WarehouseT): WarehouseDetail {
    const name = warehouseName(record, t);
    const locked = !!record.isLocked;
    return {
        id: record.Inventory_ID, name, icon: gearIconPath(record.Gear_ID), kind: warehouseKind(record, t), stats: warehouseStats(record, t),
        note: t(locked ? 'ui.warehouse.noteLocked' : 'ui.warehouse.noteOpen'), notice, locked,
        // 鎖起來是主要動作用金鈕；解鎖用一般顏色（設計圖 09）
        lock: { label: t(locked ? 'ui.warehouse.unlock' : 'ui.warehouse.lock'), gold: !locked },
    };
}

export function warehouseSorts(t: WarehouseT, key: WarehouseSortKey): { label: string; on: boolean }[] {
    return WAREHOUSE_SORT_KEYS.map((k) => ({ label: t(`ui.warehouse.sort.${k}` as WarehouseTextKey), on: k === key }));
}

export function warehouseExpandView(expansions: number, t: WarehouseT): { label: string; disabled: boolean } {
    return canExpandWarehouse(expansions) ? { label: t('ui.warehouse.expand', String(WAREHOUSE_EXPAND_STEP)), disabled: false } : { label: t('ui.warehouse.expandMax'), disabled: true };
}

export function warehouseConfirm(used: number, expansions: number, t: WarehouseT): WarehouseConfirmView {
    const cap = warehouseCapacity(expansions);
    return {
        title: t('ui.warehouse.confirm.title', String(WAREHOUSE_EXPAND_STEP)),
        lines: [
            t(used >= cap ? 'ui.warehouse.confirm.now' : 'ui.warehouse.confirm.nowRoom', String(used), String(cap)),
            t('ui.warehouse.confirm.cost', String(warehouseExpandGemCost(expansions)), String(warehouseCapacity(expansions + 1))),
        ],
        no: t('ui.warehouse.confirm.no'), yes: t('ui.warehouse.confirm.yes'),
    };
}
