// @spec-source → 武將裝備道具系統.md §「寶 / GEAR」一般裝備六槽；武將人物介面規格書 §寶頁 2x3（PM 2026-10-27 裁定保留六槽 ID，UI 只排 2x3）；GDUI-11；PROG-2-1034
/**
 * GearPageSlots — 寶頁一般裝備 2x3 格位的檢視模型（純邏輯，不依賴 cc）。
 *
 * - 格位順序固定為 2 列 × 3 欄：上列基礎欄、下列進階欄，對應 GeneralBackpack 的六槽 ID。
 * - 每格只有三種狀態：LOCKED（未解鎖）、EMPTY（已解鎖但空）、EQUIPPED（已放入裝備）。
 * - 只排版，不改資料：槽 ID 與存檔欄位維持 GeneralBackpack 的定義，不做命名映射。
 * - 傳家寶欄與英靈卡、虎符不在這裡，由各自的頁面負責。
 *
 * Unity 對照：像把 Inventory 的六個 EquipSlot 固定排進 GridLayoutGroup（2 列 3 欄），
 * 每個 Cell 只讀 Model 的狀態，不回寫 Model。
 */
import { BASIC_EQUIP_SLOTS, ADVANCED_EQUIP_SLOTS, EquipSlot, GeneralBackpack } from './GeneralBackpack';

export const GEAR_PAGE_GRID: ReadonlyArray<ReadonlyArray<EquipSlot>> = Object.freeze([
    Object.freeze([...BASIC_EQUIP_SLOTS]),
    Object.freeze([...ADVANCED_EQUIP_SLOTS]),
]);

export type GearSlotState = 'LOCKED' | 'EMPTY' | 'EQUIPPED';

export interface GearSlotView {
    slot: EquipSlot;
    row: number;
    col: number;
    state: GearSlotState;
    /** 只有 EQUIPPED 時才有值 */
    equippedUid?: string;
    /** 已裝備時的裝備名稱（查不到定義時不設值） */
    equippedName?: string;
    /** 已裝備時的裝備定義 id，畫面用來查圖（查不到時不設值） */
    equippedGearId?: string;
}

/** 槽位的顯示名稱，對應《武將裝備道具系統》一般裝備六類 */
export const GEAR_SLOT_NAMES: Readonly<Record<EquipSlot, string>> = Object.freeze({
    WEAPON: '武器',
    ARMOR: '防具',
    ACCESSORY: '飾品',
    MOUNT: '名馬',
    TOME: '古書',
    TREASURE: '秘寶',
});

/** 單格的顯示文字：槽名加狀態；已裝備只顯示「已裝備」，不在這裡組裝裝備名。 */
export function gearSlotText(view: Readonly<GearSlotView>): string {
    const name = GEAR_SLOT_NAMES[view.slot];
    if (view.state === 'LOCKED') return `${name}：未解鎖`;
    if (view.state === 'EMPTY') return `${name}：空`;
    return `${name}：${view.equippedName ?? '已裝備'}`;
}

/** 依 2x3 格位排序，回傳六個格位的檢視模型。 */
export function buildGearPageSlots(
    backpack: Readonly<GeneralBackpack>,
    nameOfUid: (uid: string) => string | undefined = () => undefined,
    gearIdOf: (uid: string) => string | undefined = () => undefined,
): GearSlotView[] {
    const unlocked = new Set<EquipSlot>(backpack.unlocked);
    const views: GearSlotView[] = [];
    GEAR_PAGE_GRID.forEach((rowSlots, row) => {
        rowSlots.forEach((slot, col) => {
            const equippedUid = backpack.equipped[slot];
            if (!unlocked.has(slot)) {
                views.push({ slot, row, col, state: 'LOCKED' });
            } else if (equippedUid) {
                const equippedName = nameOfUid(equippedUid);
                const equippedGearId = gearIdOf(equippedUid);
                views.push({ slot, row, col, state: 'EQUIPPED', equippedUid, ...(equippedName ? { equippedName } : {}), ...(equippedGearId ? { equippedGearId } : {}) });
            } else {
                views.push({ slot, row, col, state: 'EMPTY' });
            }
        });
    });
    return views;
}
