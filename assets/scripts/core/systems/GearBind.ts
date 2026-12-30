// @spec-source → 使用者裝備規則（只能穿不能脫、換裝分解舊的、死後可脫落）
/**
 * GearBind — 裝備穿上就卸不下來的規則（純邏輯，不依賴 cc）。預覽版加 ?gearBind=1 才開，預設關。
 */
import tuningJson from '../../../resources/data/gear-bind.json';
import type { EquipSlot } from './GeneralBackpack';
import type { InventoryRecord } from './InventoryProjection';
import { previewSearch } from './PreviewUrl';

export function gearBindOn(search: string = previewSearch()): boolean {
    return /[?&]gearBind=1(&|$)/.test(search);
}

export const GEAR_BIND_TEXT = Object.freeze({
    'ui.gear_bind.no_unequip': '裝備穿上就卸不下來，只能換更好的。',
    'ui.gear_bind.owned_elsewhere': '這件裝備穿在別的武將身上，拿不下來。',
    'ui.gear_bind.equipped_no_decompose': '穿在身上的裝備不能直接分解，換上別件時才會分解。',
    'ui.gear_bind.no_gear': '倉庫裡沒有這一格能用的裝備。穿在別人身上的裝備拿不下來。',
    'ui.gear_bind.old_locked': '身上這件已鎖定，換掉會分解它。要換請先在管理裡解鎖。',
    'ui.gear_bind.confirm_title': '換掉舊裝備？',
    'ui.gear_bind.confirm_body': '換上「{0}」後，「{1}」會當場分解，拿不回來。\n退回：{2}',
    'ui.gear_bind.confirm_yes': '換上並分解',
    'ui.gear_bind.confirm_no': '不換',
    'ui.gear_bind.refund_none': '什麼都不退',
    'ui.gear_bind.refund_material': '竹簡 {0}',
    'ui.gear_bind.refund_both': '竹簡 {0}、銀兩 {1}',
    'ui.gear_bind.slain_got': '取得敗亡敵將的裝備：{0}，已收進倉庫。',
    'ui.gear_bind.slain_full': '取得敗亡敵將的裝備：{0}，倉庫滿了照樣收下。',
    'ui.gear_bind.swapped': '舊的「{0}」已分解，退回：{1}',
    'ui.gear_bind.released_dead': '{0}陣亡，身上的裝備已回倉庫。',
} as const);

export type GearBindTextKey = keyof typeof GEAR_BIND_TEXT;

/** 換裝會當場分解掉的那一件：這位武將這一格現在穿的（不含要換上的那件） */
export function boundGearReplacedBy(
    records: readonly InventoryRecord[], generalUid: string, slotId: EquipSlot, newGearUid: string,
): InventoryRecord | undefined {
    return records.find((r) => r.Item_Type === 'OTHER' && r.equippedBy === generalUid && r.slotId === slotId && r.Inventory_ID !== newGearUid);
}

export interface GearBindRefund {
    /** 竹簡件數（現有材料） */
    material: number;
    /** 銀兩（現有家族銀兩） */
    silver: number;
}

/** 依稀有度查退還；占位或不認得的品質什麼都不退 */
export function gearBindRefundOf(quality: unknown): GearBindRefund {
    const table: Readonly<Record<string, GearBindRefund>> = tuningJson.refund;
    const key = typeof quality === 'string' ? quality : '';
    return Object.prototype.hasOwnProperty.call(table, key) ? { ...table[key] } : { material: 0, silver: 0 };
}

export type TextArgs = (key: GearBindTextKey, ...args: string[]) => string;

export const gearBindPlainText: TextArgs = (key, ...args) =>
    GEAR_BIND_TEXT[key].replace(/\{(\d+)\}/g, (all, i) => args[Number(i)] ?? all);

export function gearRefundText(refund: GearBindRefund, text: TextArgs = gearBindPlainText): string {
    if (refund.silver > 0) return text('ui.gear_bind.refund_both', String(refund.material), String(refund.silver));
    return refund.material > 0 ? text('ui.gear_bind.refund_material', String(refund.material)) : text('ui.gear_bind.refund_none');
}
