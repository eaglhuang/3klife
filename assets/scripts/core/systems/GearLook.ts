/**
 * GearLook — 「裝備的兵器看得見」開關（純邏輯，不依賴 cc）。預覽版加 ?gearLook=1 才開，預設關。
 *
 * - 身上那件兵器是什麼樣子，只由這裡決定：戰場（圖、攻擊演出、音效）與武將寶頁都查它。
 * - 開著時掉落池不放沒有圖的武器，也不放目前穿不上的名馬、古書、秘寶。
 * - 不改存檔、不改戰鬥數值。
 *
 * Unity 對照：一個查「目前手上武器 Prefab」的 Resolver，加一個掉落表過濾器。
 */
import { gearDefinitionOf, type GearDefinition } from './GearDefinitions';
import { deriveGeneralBackpack, gearIdOfUid } from './GeneralBackpackView';
import type { InventoryRecord } from './InventoryProjection';
import { previewSearch } from './PreviewUrl';

export function gearLookOn(search: string = previewSearch()): boolean {
    return /[?&]gearLook=1(&|$)/.test(search);
}

export interface WeaponLook {
    gearId: string;
    /** resources 路徑；沒有圖為 null */
    icon: string | null;
    /** 攻擊演出的武器模板鍵；占位品項為 null（沿用原本的兵器） */
    weapon: string | null;
}

/** 一件武器裝備的樣子；不是武器或查不到定義回 null */
export function weaponLookOfGear(gearId: string | null | undefined): WeaponLook | null {
    const def = gearDefinitionOf(gearId);
    if (!def || def.slot !== 'WEAPON') return null;
    return { gearId: def.id, icon: def.artKey ? `sprites/items/${def.artKey}` : null, weapon: def.weaponKind ?? null };
}

/** 武將現在該顯示身上哪件兵器；回 null 就是用原本的兵器（開關關著一律 null） */
export function shownWeaponOf(records: readonly InventoryRecord[], generalId: string, on: boolean = gearLookOn()): WeaponLook | null {
    if (!on) return null;
    const uid = deriveGeneralBackpack(records, generalId).equipped.WEAPON;
    return uid ? weaponLookOfGear(gearIdOfUid(records, uid)) : null;
}

const UNWEARABLE_SLOTS: ReadonlySet<string> = new Set(['MOUNT', 'TOME', 'TREASURE']);

/** 開關開著時，這件能不能進掉落池 */
export function gearLookAllowsDrop(def: Readonly<GearDefinition>): boolean {
    if (UNWEARABLE_SLOTS.has(def.slot)) return false;
    return def.slot !== 'WEAPON' || !!def.artKey;
}
