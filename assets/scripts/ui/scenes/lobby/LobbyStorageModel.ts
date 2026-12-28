// @spec-source → 背包新畫面（PROG-2-12430）、倉庫新畫面（PROG-2-12446）接大廳（PROG-2-12447）
/**
 * LobbyStorageModel — 背包與倉庫新畫面要的大廳資料與動作（純邏輯，不開畫面）；開畫面在 LobbyStorageWire。
 * 規則（道具使用、倉庫容量與擴容價、鎖定）全部沿用既有系統，這裡只取值與轉接。
 * 擴容扣的是大廳錢包的靈玉（與大廳上方數字同一個），成功才發擴容道具。
 */
import type { Node } from 'cc';
import { PREVIEW } from 'cc/env';
import { KEEPSAKE_SHELF_ID } from '../../../shared/collection/KeepsakeShelfData';
import { WAREHOUSE_EXPANSION_ITEM, type GameSession } from '../../../core/managers/GameSession';
import { ITEM_LONGEVITY_PILL } from '../../../core/systems/ItemDef';
import { warehouseExpandGemCost } from '../../../core/systems/WarehouseCapacity';
import { buildGearCodex, buildGoodsCodex } from '../../../core/systems/CodexCollections';
import { keepsakeFactsOf } from '../../coreux/KeepsakeShelf';
import { buildTreasureCodex, treasureCodexEnabled } from '../../../core/systems/TreasureCodex';
import { isWishReady } from '../../../core/systems/WishPool';
import { isAcademyClosedThisYear } from '../../core/FirstYearAcademyGate';
import { ownedLivingGenerals } from '../../core/OwnedRosterSource';
import type { BagFlowHost } from '../../coreux/BagFlow';
import type { WarehouseFlowHost } from '../../coreux/WarehouseFlow';
import type { UxLookup } from '../../coreux/UxText';

export interface LobbyStorageContext {
    readonly node: Node;
    session(): GameSession;
    lookup: UxLookup;
    bringToFront(node: Node): void;
    /** 大廳實際扣款的那個錢包（靈玉） */
    gems(): number;
    spendGems(amount: number): boolean;
    grantItem(itemId: string, quantity: number, source: 'SHOP'): unknown;
    now(): number;
    /** 延壽丹等：對選中的武將使用，回傳提示文字 */
    useLongevityPill(target: { id: string; name: string }): Promise<string>;
    openWish(): void;
    openShop(): void;
    /** 頁面關掉後：刷新上方資源 */
    refresh(): void;
}

/** 許願祭壇有幾個已經可以領 */
export function wishReadyCount(session: Pick<GameSession, 'wishPool'>, nowMs: number): number {
    return session.wishPool.activeWishes.filter((wish) => isWishReady(wish, nowMs)).length;
}

/** BagPageHost 的形狀（不直接引 BagPage，免得純邏輯測試被拉進 cc 畫面碼） */
export interface LobbyBagHost extends BagFlowHost {
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
    onUsed?: () => void;
    onError?: (error: unknown) => void;
}

/** WarehousePageHost 的形狀 */
export interface LobbyWarehouseHost extends WarehouseFlowHost {
    bringToFront?: (node: Node) => void;
    onClosed?: () => void;
    onChanged?: () => void;
}

export function bagHostOf(ctx: LobbyStorageContext): LobbyBagHost {
    return {
        inventory: () => ctx.session().inventory,
        useItem: (itemId, nowMs) => ctx.session().useItem(itemId, nowMs),
        now: () => ctx.now(),
        generals: () => ownedLivingGenerals(ctx.session().roster)
            .map((g) => ({ id: g.id, name: g.name, age: g.age ?? 0 })),
        useOnGeneral: { [ITEM_LONGEVITY_PILL]: (target) => ctx.useLongevityPill(target) },
        wishReady: () => wishReadyCount(ctx.session(), ctx.now()),
        openWish: () => ctx.openWish(),
        openShop: () => ctx.openShop(),
        ...(treasureCodexEnabled(PREVIEW, (globalThis as { location?: { search?: string } }).location?.search)
            ? {
                treasureCodex: () => buildTreasureCodex(ctx.session().itemAcquisitionLog, ctx.session().inventory),
                codexExtras: () => ({
                    keepsake: keepsakeFactsOf(ctx.session()),
                    collected: ctx.session().collectionAuthority().state().unlocked[KEEPSAKE_SHELF_ID] ?? [],
                    gear: buildGearCodex(ctx.session().inventoryRecords),
                    goods: buildGoodsCodex(ctx.session().itemAcquisitionLog, ctx.session().inventory),
                }),
            }
            : {}),
        academyNextYear: () => isAcademyClosedThisYear(ctx.session()),
        lookup: ctx.lookup,
        bringToFront: (node) => ctx.bringToFront(node),
        onUsed: () => { void ctx.session().save().catch(() => undefined); ctx.refresh(); },
        onClosed: () => ctx.refresh(),
    };
}

export function warehouseHostOf(ctx: LobbyStorageContext): LobbyWarehouseHost {
    return {
        records: () => ctx.session().inventoryRecords.filter((record) => !record.equippedBy),
        expansions: () => ctx.session().warehouseExpansions,
        used: () => ctx.session().warehouseUsedSlots,
        gems: () => ctx.gems(),
        expand: () => {
            const cost = warehouseExpandGemCost(ctx.session().warehouseExpansions);
            if (!ctx.spendGems(cost)) return false;
            void ctx.grantItem(WAREHOUSE_EXPANSION_ITEM, 1, 'SHOP');
            return true;
        },
        setLocked: (inventoryId, locked) => ctx.session().setInventoryLocked(inventoryId, locked),
        lookup: ctx.lookup,
        bringToFront: (node) => ctx.bringToFront(node),
        onChanged: () => { void ctx.session().save().catch(() => undefined); ctx.refresh(); },
        onClosed: () => ctx.refresh(),
    };
}
