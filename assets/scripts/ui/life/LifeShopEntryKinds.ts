/**
 * LifeShopEntryKinds — 店門入口清單、分頁與「店門頁走哪一種版面」的判斷（純函式，不依賴 cc）
 *
 * 規則讀的是同一批設定檔（與 LifeProtoScene 的規則函式同源）。順序與店內選單相同：
 * 玩一次 → 出售、看市集 → 店內選單（吃東西、做菜、說書、打工、買賣、錢莊）→ 馬市、馬廄 → 練習點 → 進店看看。
 * 店門頁：
 *  - 有任何入口的店一律直接在店門頁放按鈕（不再跳舊對話框）；
 *  - 額外入口 ≤2 顆：原本的大按鈕版面；≥3 顆：分頁附圖大按鈕（一頁最多 4 顆，「更多」換頁）；
 *  - 沒有入口：有美術只剩「進去看看」，沒有美術才走舊對話框。
 */
import { LIFE_GRANARY_ENABLED } from './LifeGranaryModel';
import shopGamesJson from '../../../resources/data/life-shop-games.json';
import lifeShopConsumeJson from '../../../resources/data/life-shop-consume.json';
import lifeStorytellerJson from '../../../resources/data/life-storyteller-listen.json';
import lifeWorkshopJson from '../../../resources/data/life-workshop-labor.json';
import lifeMarketTradeJson from '../../../resources/data/life-market-trade.json';
import lifeBankExchangeJson from '../../../resources/data/life-bank-exchange.json';
import cookingShopJson from '../../../resources/data/life-cooking-shop.json';
import { cookingShopOf, type CookingShopFile } from '../../core/life/cooking/CookingShopBridge';

export type ShopEntryKind = 'play' | 'look' | 'extra';
export interface ShopEntryItem { readonly id: string; readonly kind: ShopEntryKind }

/** 額外入口超過這個數量，店門頁改用分頁附圖版面 */
export const SHOP_ROSTER_EXTRA_MAX = 2;
/** 分頁版面：一頁最多幾顆（「更多」不算在內） */
export const SHOP_ROSTER_PAGE_SIZE = 4;

/** 入口附圖（既有素材）；play 用店的玩法圖示、look 用店景，不在這張表裡 */
export const SHOP_ENTRY_ICON: Readonly<Record<string, string>> = {
    market_sell: 'life/skill-art/street_stall',
    granary: 'life/skill-art/farming',
    listing_board: 'life/skill-art/calligraphy',
    consume: 'life/skill-art/noodles',
    cooking: 'life/skill-art/cooking_brew',
    story_listen: 'life/skill-art/storytelling',
    story_enter: 'life/skill-art/storytelling',
    work_labor: 'life/skill-art/woodcutting',
    work_play: 'life/skill-art/carpentry',
    trade_shop: 'life/skill-art/trading',
    trade_talk: 'life/skill-art/music_tea',
    bank_talk: 'life/skill-art/music_tea',
    horse_market: 'life/skill-art/horse_care',
    stable: 'life/skill-art/horse_care',
    'spot:trading': 'life/skill-art/trading',
    'spot:snacks': 'life/skill-art/snacks',
    'spot:street_stall': 'life/skill-art/street_stall',
};

export function shopEntryIconOf(id: string): string | null {
    return Object.prototype.hasOwnProperty.call(SHOP_ENTRY_ICON, id) ? SHOP_ENTRY_ICON[id] : null;
}

export interface ShopEntryInput {
    venueId: string;
    /** 店裡有沒有武將（有人才有「打工、吃東西、聽書」） */
    hasPerson: boolean;
    /** 有沒有店景美術（有才有「進店看看」） */
    hasArt: boolean;
    /** 本店的練習點 id（skill id，已排除 tofu）；只有雜貨鋪的選單會列出 */
    practiceSpotIds: readonly string[];
    /** 糧倉鈕是否掛出；不給就看 LIFE_GRANARY_ENABLED（預設關） */
    granary?: boolean;
}

type GameRow = { game: string } | undefined;
const SHOP_GAMES = (shopGamesJson as unknown as { shops: Record<string, GameRow> }).shops;
const CONSUME = (lifeShopConsumeJson as { shops: Record<string, unknown> }).shops;
/** 聽書規則：lecture=false 不掛「進去講書」；firstYearSeason 有填＝只在第一年新流程的那一季開 */
export type StorytellerRule = { skillId: string; exp: number; perSeasonLimit: number; lecture?: boolean; firstYearSeason?: number };
const STORY = (lifeStorytellerJson as { venues: Record<string, StorytellerRule> }).venues;
let firstYearSeason: () => number | null = () => null;
/** 大街啟動時掛上：回第一年新流程目前季節（1～4），其他回 null */
export function setStorytellerSeasonSource(source: () => number | null): void {
    firstYearSeason = source;
}
export function storytellerRuleOf(venueId: string): StorytellerRule | null {
    const rule = STORY[venueId];
    return rule && (rule.firstYearSeason === undefined || rule.firstYearSeason === firstYearSeason()) ? rule : null;
}
const WORK = lifeWorkshopJson as { enabled: boolean; venues: Record<string, unknown> };
const TRADE = lifeMarketTradeJson as { enabled: boolean; venues: Record<string, unknown> };
const BANK = lifeBankExchangeJson as { enabled: boolean; venues: Record<string, unknown> };

/** 這家店的規則旗標（同 LifeProtoScene 的 *RuleOf 函式，讀同一份設定） */
export function shopEntryFlags(venueId: string): {
    game: boolean; sellHere: boolean; stableHere: boolean; consume: boolean; cooking: boolean;
    story: boolean; work: boolean; trade: boolean; bank: boolean;
} {
    return {
        game: !!SHOP_GAMES[venueId],
        sellHere: venueId === 'mkt_grocery',
        stableHere: venueId === 'mkt_horse',
        consume: !!CONSUME[venueId],
        cooking: !!cookingShopOf(cookingShopJson as unknown as CookingShopFile, venueId),
        story: !!storytellerRuleOf(venueId),
        work: WORK.enabled && !!WORK.venues[venueId],
        trade: TRADE.enabled && !!TRADE.venues[venueId],
        bank: BANK.enabled && !!BANK.venues[venueId],
    };
}

/**
 * 入口清單（不含關閉）。回傳 null＝這家店沒有任何店內入口（只有美術或什麼都沒有，見 shopRosterRoute）。
 * id 與 LifeProtoScene.shopEntryButtons 的按鈕一一對應，順序相同。
 */
export function shopEntryItems(input: ShopEntryInput): ShopEntryItem[] | null {
    const f = shopEntryFlags(input.venueId);
    if (!(f.game || f.sellHere || f.stableHere || f.story || f.work || f.trade || f.bank)) return null;
    const out: ShopEntryItem[] = [];
    if (f.game) out.push({ id: 'play', kind: 'play' });
    if (f.sellHere) {
        out.push({ id: 'market_sell', kind: 'extra' });
        if (input.granary ?? LIFE_GRANARY_ENABLED) out.push({ id: 'granary', kind: 'extra' });
        out.push({ id: 'listing_board', kind: 'extra' });
    }
    if (f.sellHere || f.consume || f.story || f.work || f.trade || f.bank) {
        if (f.consume && input.hasPerson) out.push({ id: 'consume', kind: 'extra' });
        if (f.cooking) out.push({ id: 'cooking', kind: 'extra' });
        if (f.story) {
            if (input.hasPerson) out.push({ id: 'story_listen', kind: 'extra' });
            if (storytellerRuleOf(input.venueId)?.lecture !== false) out.push({ id: 'story_enter', kind: 'extra' });
        }
        if (f.work) {
            out.push({ id: 'work_play', kind: 'extra' });
        }
        if (f.trade) {
            out.push({ id: 'trade_shop', kind: 'extra' });
            out.push({ id: 'trade_talk', kind: 'extra' });
        }
        if (f.bank) {
            out.push({ id: 'bank_talk', kind: 'extra' });
        }
    }
    if (f.stableHere) {
        out.push({ id: 'horse_market', kind: 'extra' });
        out.push({ id: 'stable', kind: 'extra' });
    }
    if (f.sellHere) for (const spotId of input.practiceSpotIds) out.push({ id: `spot:${spotId}`, kind: 'extra' });
    if (input.hasArt) out.push({ id: 'look', kind: 'look' });
    return out;
}

/** 分頁用的順序：玩一次、進店看看排最前面，其餘照入口清單順序；回傳的是清單的下標 */
export function shopEntryPageOrder(items: readonly ShopEntryItem[]): number[] {
    const first: number[] = [];
    const rest: number[] = [];
    items.forEach((it, i) => {
        if (it.id === 'play' || it.id === 'look') first.push(i);
        else rest.push(i);
    });
    return first.concat(rest);
}

/** 分頁：每頁最多 SHOP_ROSTER_PAGE_SIZE 顆，回傳每頁的清單下標（「更多」不算在內） */
export function shopEntryPages(items: readonly ShopEntryItem[]): number[][] {
    const order = shopEntryPageOrder(items);
    const pages: number[][] = [];
    for (let i = 0; i < order.length; i += SHOP_ROSTER_PAGE_SIZE) pages.push(order.slice(i, i + SHOP_ROSTER_PAGE_SIZE));
    return pages;
}

/** 店門頁版面：額外入口 ≤2 用原本的大按鈕版面；≥3 用分頁附圖版面 */
export function shopRosterMode(items: readonly ShopEntryItem[]): 'list' | 'paged' {
    return items.filter((i) => i.kind === 'extra').length > SHOP_ROSTER_EXTRA_MAX ? 'paged' : 'list';
}

export type ShopRosterRoute = 'direct' | 'legacy';

/**
 * 店門頁路線：任何有入口的店都走 direct（額外入口多寡只影響版面，見 shopRosterMode）。
 * 沒有入口的店：有美術 → direct（只剩進店看看）；沒有美術 → legacy（舊對話框）。
 */
export function shopRosterRoute(items: readonly ShopEntryItem[] | null, hasArt: boolean): ShopRosterRoute {
    if (items === null) return hasArt ? 'direct' : 'legacy';
    return items.length > 0 ? 'direct' : 'legacy';
}
