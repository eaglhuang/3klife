/**
 * ItemIconArt.ts — 道具圖與裝備圖路徑（純邏輯）。商城、背包、倉庫、武將寶頁共用。
 * 圖在 assets/resources/sprites/items/（Codex PR #4705 八張＋PR #4758 十二張，256x256）；
 * 沒有圖的回 null；背包與倉庫在圖的位置改寫名字，寶頁維持原本的字。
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

/**
 * 裝備定義 id → 圖檔（GearDefinitions 的 24 件）。
 * 還沒有圖：青龍偃月刀、赤兔馬、孟德新書、傳國玉璽。
 */
const GEAR_ART: Readonly<Record<string, string>> = Object.freeze({
    GEAR_WEAPON_RING_POMMEL_SABER: 'gear_ring_saber',
    GEAR_WEAPON_STEEL_SPEAR: 'gear_refined_steel_spear',
    GEAR_WEAPON_TWIN_SWORDS: 'gear_male_female_swords',
    GEAR_ARMOR_LEATHER_ARMOR: 'gear_leather_armor',
    GEAR_ARMOR_IRON_LAMELLAR: 'gear_iron_lamellar',
    GEAR_ARMOR_BRIGHT_PLATE: 'gear_mingguang_armor',
    GEAR_ARMOR_BEAST_FACE_MAIL: 'gear_beast_mask_linked_armor',
    GEAR_ACCESSORY_WOODEN_HAIRPIN: 'gear_wood_hairpin',
    GEAR_ACCESSORY_JADE_PENDANT: 'gear_jade_pendant',
    GEAR_ACCESSORY_GOLD_SEAL_RIBBON: 'gear_gold_seal_purple_ribbon',
    GEAR_ACCESSORY_EAST_SEA_PEARL: 'gear_east_sea_pearl',
    GEAR_MOUNT_PACK_HORSE: 'gear_dapple_horse',
    GEAR_MOUNT_XILIANG_WARHORSE: 'gear_xiliang_horse',
    GEAR_MOUNT_SHADOWLESS: 'gear_jueying_black_horse',
    GEAR_TOME_THOUSAND_CHARACTER: 'gear_thousand_character_bamboo_slip',
    GEAR_TOME_SUNZI_FRAGMENT: 'gear_sunzi_fragment',
    'GEAR_TOME_SIX_SECRET_TEACHINGS': 'gear_six_secret_teachings',
    GEAR_TREASURE_PEACE_TALISMAN: 'gear_peace_charm',
    GEAR_TREASURE_JADE_RUYI: 'gear_jade_ruyi',
    GEAR_TREASURE_HE_JADE_DISC: 'gear_heshi_bi',
});

/** 裝備圖的 resources 路徑；沒有圖或沒有 id 回 null */
export function gearIconPath(gearId: string | null | undefined): string | null {
    const name = gearId ? GEAR_ART[gearId] : undefined;
    return name ? `sprites/items/${name}` : null;
}
