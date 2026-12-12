// @spec-source → 生活圈送禮：庫房物品 → 對口標籤 → 好感增量與反應台詞（沿用 GiftWorkAffection 的算法與 GiftReactionService 的台詞）
/**
 * LifeGiftModel — 生活圈「送禮」的純邏輯（不依賴 cc，tests 直接跑）。
 *
 * 流程：item.list 的列 → 只留可送的 → 選一件 → 先扣庫房（item.consume）→ 算好感 → 取反應句。
 * 好感增量沿用作品送禮的規則（giftWorkDelta：品質基本值、對口 ×2、厭惡減半），物品以固定品質當基本值。
 * 好感存放在 GameSession.giftFemale（femaleSystem.giftAffection，隨存檔），這裡只透過埠呼叫，不直接碰存檔。
 */
import type { ItemRowView } from '../../shared/api/ApiCommands';
import { giftTasteOf, giftWorkDelta, type GiftWorkLevel } from '../../core/systems/GiftWorkAffection';

export type GiftTranslate = (key: string, ...args: string[]) => string;

/** 可送的庫房物品：itemId → 送禮標籤（對應台詞檔）與等同品質。tag 為 null 表示沒有專屬反應句。 */
export interface GiftItemDef {
    readonly itemId: string;
    readonly tag: string | null;
    readonly quality: string;
}

/** 暫定：商店販售的 5 種材料（精鋼刀、上等絹、點心、善本書、茶葉）；竹籃不是禮物 */
export const LIFE_GIFT_ITEMS: readonly GiftItemDef[] = [
    { itemId: 'ITEM_SHOP_STEEL_BLADE', tag: 'tag_weapon', quality: 'fine' },
    { itemId: 'ITEM_SHOP_SILK_BOLT', tag: null, quality: 'good' },
    { itemId: 'ITEM_SHOP_SNACK_BOX', tag: 'tag_meat', quality: 'good' },
    { itemId: 'ITEM_SHOP_RARE_BOOK', tag: 'tag_book', quality: 'fine' },
    { itemId: 'ITEM_SHOP_TEA_LEAF', tag: 'tag_tea', quality: 'good' },
];

export interface GiftRow {
    readonly itemId: string;
    readonly nameKey: string;
    readonly quantity: number;
}

export function giftItemNameKey(itemId: string): string {
    return `life.shop_game.item.${itemId}`;
}

/** 庫房列 → 可送清單（數量 > 0 且在禮物表內，依表順序） */
export function buildGiftRows(rows: readonly ItemRowView[]): GiftRow[] {
    const out: GiftRow[] = [];
    for (const def of LIFE_GIFT_ITEMS) {
        const row = rows.find((r) => r.itemId === def.itemId);
        if (row && row.quantity > 0) out.push({ itemId: def.itemId, nameKey: giftItemNameKey(def.itemId), quantity: row.quantity });
    }
    return out;
}

export interface GiftOutcome {
    readonly delta: number;
    readonly level: GiftWorkLevel;
    readonly tag: string | null;
}

/** 一件物品送給某位武將的好感增量與喜好等級；不在禮物表回 null */
export function giftOutcome(itemId: string, generalId: string): GiftOutcome | null {
    const def = LIFE_GIFT_ITEMS.find((d) => d.itemId === itemId);
    if (!def) return null;
    const tags = def.tag ? [def.tag] : [];
    const r = giftWorkDelta(def.quality, tags, giftTasteOf(generalId, []));
    return { delta: r.delta, level: r.level, tag: def.tag };
}

export interface GiftPorts {
    /** 扣 1 件；庫房不足或失敗回 false，且不得改任何狀態 */
    consume(itemId: string): Promise<boolean>;
    /** 加好感並回傳更新後的好感（0~100） */
    addAffection(generalId: string, delta: number): number;
    /** 取反應句；沒有台詞回 null */
    reaction(generalId: string, tag: string, level: GiftWorkLevel): Promise<string | null>;
}

export type GiftResult =
    | { readonly ok: true; readonly delta: number; readonly level: GiftWorkLevel; readonly affection: number; readonly line: string | null }
    | { readonly ok: false; readonly reason: 'unknown-item' | 'consume-failed' };

/** 送出一件禮：先扣物品，扣成功才加好感，避免白送好感 */
export async function giveGift(ports: GiftPorts, generalId: string, itemId: string): Promise<GiftResult> {
    const outcome = giftOutcome(itemId, generalId);
    if (!outcome) return { ok: false, reason: 'unknown-item' };
    if (!(await ports.consume(itemId))) return { ok: false, reason: 'consume-failed' };
    const affection = ports.addAffection(generalId, outcome.delta);
    const line = outcome.tag ? await ports.reaction(generalId, outcome.tag, outcome.level) : null;
    return { ok: true, delta: outcome.delta, level: outcome.level, affection, line };
}

/** 結果顯示文字：有反應句顯示反應句，沒有就說好感增量 */
export function giftResultText(result: GiftResult, t: GiftTranslate): string {
    if (!result.ok) return t(result.reason === 'unknown-item' ? 'life.gift.fail.unknown' : 'life.gift.fail.consume');
    const gain = t('life.gift.gain', String(result.delta), String(result.affection));
    return result.line ? `${result.line}\n${gain}` : gain;
}
