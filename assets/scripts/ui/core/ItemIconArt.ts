/**
 * ItemIconArt.ts — 道具圖路徑（純邏輯）。商城、背包、倉庫共用。
 * 圖在 assets/resources/sprites/items/（Codex PR #4705，256x256）；沒有圖的道具回 null，
 * 畫面端就不顯示圖（刷新券等補修後再加進對照表）。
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
});

/** resources 路徑（不含副檔名、不含 /spriteFrame）；沒有圖回 null */
export function itemIconPath(itemId: string): string | null {
    const name = ART[itemId];
    return name ? `sprites/items/${name}` : null;
}
