// @spec-source → 武將人物介面規格書.md（寶頁 §寶：一般裝備／傳家寶／道具三段）；WBS TSK-08（PROG-2-1394，PM 2026-10-28）
/**
 * EquipBindPathPolicy — 寶頁三段的節點名稱（TSK-08，純常數，不依賴 cc）。
 *
 * - gear：六格 EquipSlot_<槽>，在 character-ds3-equip-content.json 的版型內。
 * - heirloom：HeirloomCard，由 CharacterDs3EquipChild 於執行期建立（不在版型內，見 TSK-04）。
 * - items：EquipItemSummary，在版型內，由 CharacterDs3EquipChild 寫入道具摘要文字。
 *
 * Unity 對照：像 Prefab 的 child 名稱表，Presenter 用名稱找節點；名稱表與 Prefab 不一致時，測試直接報錯。
 */
import { EQUIP_SLOTS } from '../../../core/systems/GeneralBackpack';
import { GEAR_SLOT_NAMES, type GearSlotView } from '../../../core/systems/GearPageSlots';
import { gearIconPath } from '../../core/ItemIconArt';
import { weaponLookOfGear } from '../../../core/systems/GearLook';

export const EQUIP_GEAR_NODE_PREFIX = 'EquipSlot_';
export const EQUIP_HEIRLOOM_NODE = 'HeirloomCard';
export const EQUIP_ITEM_SUMMARY_NODE = 'EquipItemSummary';

export const EQUIP_SEGMENT_NODES = {
    gear: EQUIP_SLOTS.map((slot) => `${EQUIP_GEAR_NODE_PREFIX}${slot}`),
    heirloom: [EQUIP_HEIRLOOM_NODE],
    items: [EQUIP_ITEM_SUMMARY_NODE],
} as const;

/** 寶分頁片段的裝備卡數（PROG-2-1694） */
export const DS3_EQUIP_CARD_COUNT = 6;

export interface Ds3EquipCard {
    glyph: string;
    name: string;
    /** 已裝備且有圖時的 resources 路徑；null 就照舊顯示 glyph */
    icon: string | null;
}

/** 依格位順序（武器、防具、飾品、名馬、古書、秘寶）產生六張卡的圖示字與名稱。 */
/** 未解鎖格在名字欄顯示的文字；裝備皮據此判斷不放圖示 */
export const LOCKED_GEAR_NAME = '未解鎖';

export function buildDs3EquipCards(slots: readonly GearSlotView[] | null | undefined): Ds3EquipCard[] {
    return (slots ?? []).slice(0, DS3_EQUIP_CARD_COUNT).map((view) => {
        const slotName = GEAR_SLOT_NAMES[view.slot] ?? '';
        const name = view.state === 'LOCKED' ? LOCKED_GEAR_NAME
            : view.state === 'EMPTY' ? '空'
                : view.equippedName ?? '已裝備';
        // 武器格和戰場走同一個來源（GearLook.weaponLookOfGear）
        const icon = view.slot === 'WEAPON' ? weaponLookOfGear(view.equippedGearId)?.icon ?? null : gearIconPath(view.equippedGearId);
        return { glyph: [...slotName][0] ?? '', name, icon: view.state === 'EQUIPPED' ? icon : null };
    });
}

/** 格內圖示的唯一邊長；直拿、橫拿、首次開、切回、換人都用這一個 */
export const EQUIP_ICON = { size: 56 } as const;

/**
 * 圖示相對於圖示字節點中心的 y：下緣貼著裝備名的「字」上緣（名字框放大後上下有留白，字是置中的）。
 * 版面是垂直排列：字高 28、間距 4、名字框 nameHeight。
 */
export function equipIconY(nameHeight: number): number {
    return EQUIP_ICON.size / 2 - (14 + 4) - Math.max(0, (nameHeight - 24) / 2);
}

/** 這格要畫什麼：有裝備圖畫真圖，沒有圖畫通用齒輪；未解鎖格什麼都不畫 */
export function equipCellIconOf(card: Pick<Ds3EquipCard, 'name' | 'icon'>, fallback: string): { path: string | null; glyph: boolean } {
    if (card.name === LOCKED_GEAR_NAME) return { path: null, glyph: false };
    return { path: card.icon ?? fallback, glyph: true };
}
