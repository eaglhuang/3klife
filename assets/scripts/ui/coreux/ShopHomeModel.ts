// @spec-source → 商城首頁新版型（PROG-2-12464）
/**
 * ShopHomeModel — 商城首頁四個大入口（商店、倉庫、背包、通行證）的資料（純 TS，不依賴 cc）。
 * id 與大廳城市選單（LobbyCityHubController）的 shop／warehouse／itemBag／seasonPass 一致，宿主照 id 開對應畫面。
 * 圖示用遊戲現有素材，換圖只改 SHOP_HOME_ICONS 一處；沒有圖時畫名字第一個字的色塊。
 */
import type { ShopHomeT } from './ShopHomeText';
import { SEASON_PASS_OPEN } from '../../core/systems/SeasonPass';

export type ShopHomeId = 'shop' | 'warehouse' | 'itemBag' | 'seasonPass';

/** 現有素材：商店＝擺攤、倉庫＝貨物與秤、背包＝出入令牌（遊戲裡沒有專用背包圖）、通行證＝試煉通行證 */
export const SHOP_HOME_ICONS: Readonly<Record<ShopHomeId, string>> = {
    shop: 'life/skill-art/popups/street_stall',
    warehouse: 'life/skill-art/popups/trading',
    itemBag: 'sprites/items/item_admission_token',
    seasonPass: 'sprites/items/item_trial_pass',
};

const ORDER: ReadonlyArray<{ id: ShopHomeId; key: 'ui.shopHome.shop' | 'ui.shopHome.warehouse' | 'ui.shopHome.bag' | 'ui.shopHome.pass' }> = [
    { id: 'shop', key: 'ui.shopHome.shop' },
    { id: 'warehouse', key: 'ui.shopHome.warehouse' },
    { id: 'itemBag', key: 'ui.shopHome.bag' },
    { id: 'seasonPass', key: 'ui.shopHome.pass' },
];

export interface ShopHomeInput {
    /** 哪些入口現在不能進（例如通行證還沒開）；沒給就全可進。不在這裡的 id 不顯示（缺的不編） */
    hidden?: readonly ShopHomeId[];
    disabled?: readonly ShopHomeId[];
    /** 換圖用；沒給走 SHOP_HOME_ICONS，給空字串就用色塊 */
    icons?: Partial<Record<ShopHomeId, string>>;
}

export interface ShopHomeEntry { id: ShopHomeId; label: string; icon: string | null; glyph: string; enabled: boolean }
export interface ShopHomeView { title: string; entries: ShopHomeEntry[] }

export function shopHomeView(input: ShopHomeInput, t: ShopHomeT): ShopHomeView {
    const entries = ORDER.filter((o) => !(o.id === 'seasonPass' && !SEASON_PASS_OPEN) && !input.hidden?.includes(o.id)).map((o) => {
        const label = t(o.key);
        const icon = input.icons?.[o.id] ?? SHOP_HOME_ICONS[o.id];
        return { id: o.id, label, icon: icon || null, glyph: [...label][0] ?? '', enabled: !input.disabled?.includes(o.id) };
    });
    return { title: t('ui.shopHome.title'), entries };
}
