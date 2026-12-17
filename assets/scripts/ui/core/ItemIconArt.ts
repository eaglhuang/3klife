/**
 * ItemIconArt.ts — 道具圖路徑（純邏輯）。商城、背包、倉庫共用。
 * 圖在 assets/resources/sprites/items/（Codex PR #4705 八張＋PR #4758 十二張，256x256）；
 * 沒有圖的道具回 null，畫面端改用名字第一個字當圖。
 */
const ART: Readonly<Record<string, string>> = Object.freeze({
    ITEM_ADMISSION_TOKEN: 'item_admission_token',
    ITEM_FERTILITY: 'item_fertility',
    ITEM_JOB_ORDER: 'item_job_change_order',
    ITEM_LONGEVITY_PILL: 'item_longevity_pill',
    ITEM_ORACLE: 'item_oracle_token',
    ITEM_VITALITY_PILL_PREMIUM: 'item_premium_vitality_pill',
    ITEM_VITALITY_PILL: 'item_vitality_pill',
    ITEM_WEAPON_MATERIAL: 'item_weapon_material',
    ITEM_BAMBOO_SLIP: 'item_bamboo_slips',
    ITEM_BATTLE_NOTE: 'item_battle_report',
    ITEM_DIPLOMACY_LETTER: 'item_diplomatic_invitation',
    ITEM_WINE_DUKANG: 'item_dukang_wine',
    ITEM_FATE_RESET_SCROLL: 'item_fate_reset_scroll',
    ITEM_INTEL: 'item_intelligence',
    ITEM_WOOD: 'item_lumber',
    ITEM_QUICK_RESOLVE_WRIT: 'item_quick_resolve_order',
    ITEM_MERGE_TOKEN: 'item_return_clan_edict',
    ITEM_STONE: 'item_stone',
    ITEM_TRIAL_TICKET: 'item_trial_pass',
    ITEM_WISH_SPEED_CARD: 'item_wish_acceleration_card',
});

/** resources 路徑（不含副檔名、不含 /spriteFrame）；沒有圖回 null */
export function itemIconPath(itemId: string): string | null {
    const name = ART[itemId];
    return name ? `sprites/items/${name}` : null;
}

/** 沒有圖時用的字：名字第一個字 */
export function itemIconGlyph(name: string): string {
    return Array.from(name)[0] ?? '?';
}
