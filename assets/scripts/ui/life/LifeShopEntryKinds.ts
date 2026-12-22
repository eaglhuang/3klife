/**
 * LifeShopEntryKinds — 店門入口清單與「店門頁直接顯示／舊對話框」的判斷（純函式，不依賴 cc）
 *
 * 規則讀的是同一批設定檔（與 LifeProtoScene 的規則函式同源）。順序與舊對話框相同：
 * 玩一次 → 出售、看市集 → 店內選單（吃東西、做菜、說書、打工、買賣、錢莊）→ 馬市、馬廄 → 練習點 → 進店看看。
 * 店門頁直接模式：入口 3 顆以上（extra）維持舊對話框；沒有任何入口、且沒有美術的店也維持舊流程。
 */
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

/** 店門頁直接模式的「額外入口」上限（3 顆以上維持舊對話框） */
export const SHOP_ROSTER_EXTRA_MAX = 2;

export interface ShopEntryInput {
    venueId: string;
    /** 店裡有沒有武將（有人才有「打工、吃東西、聽書」） */
    hasPerson: boolean;
    /** 有沒有店景美術（有才有「進店看看」） */
    hasArt: boolean;
    /** 本店的練習點數（已排除 tofu）；只有雜貨鋪的選單會列出 */
    practiceSpots: number;
}

type GameRow = { game: string } | undefined;
const SHOP_GAMES = (shopGamesJson as unknown as { shops: Record<string, GameRow> }).shops;
const CONSUME = (lifeShopConsumeJson as { shops: Record<string, unknown> }).shops;
const STORY = (lifeStorytellerJson as { venues: Record<string, unknown> }).venues;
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
        story: !!STORY[venueId],
        work: WORK.enabled && !!WORK.venues[venueId],
        trade: TRADE.enabled && !!TRADE.venues[venueId],
        bank: BANK.enabled && !!BANK.venues[venueId],
    };
}

/**
 * 入口清單（不含關閉）。回傳 null＝這家店不走入口分支（只有美術或什麼都沒有，見 shopRosterRoute）。
 * id 與 LifeProtoScene.shopEntryButtons 的按鈕一一對應，順序相同。
 */
export function shopEntryItems(input: ShopEntryInput): ShopEntryItem[] | null {
    const f = shopEntryFlags(input.venueId);
    if (!(f.game || f.sellHere || f.stableHere || f.story || f.work || f.trade || f.bank)) return null;
    const out: ShopEntryItem[] = [];
    if (f.game) out.push({ id: 'play', kind: 'play' });
    if (f.sellHere) {
        out.push({ id: 'market_sell', kind: 'extra' });
        out.push({ id: 'listing_board', kind: 'extra' });
    }
    if (f.sellHere || f.consume || f.story || f.work || f.trade || f.bank) {
        if (f.consume && input.hasPerson) out.push({ id: 'consume', kind: 'extra' });
        if (f.cooking) out.push({ id: 'cooking', kind: 'extra' });
        if (f.story) {
            if (input.hasPerson) out.push({ id: 'story_listen', kind: 'extra' });
            out.push({ id: 'story_enter', kind: 'extra' });
        }
        if (f.work) {
            if (input.hasPerson) out.push({ id: 'work_labor', kind: 'extra' });
            out.push({ id: 'work_play', kind: 'extra' });
        }
        if (f.trade) {
            out.push({ id: 'trade_shop', kind: 'extra' });
            out.push({ id: 'trade_talk', kind: 'extra' });
        }
        if (f.bank) {
            out.push({ id: 'bank_exchange', kind: 'extra' });
            out.push({ id: 'bank_talk', kind: 'extra' });
        }
    }
    if (f.stableHere) {
        out.push({ id: 'horse_market', kind: 'extra' });
        out.push({ id: 'stable', kind: 'extra' });
    }
    if (f.sellHere) for (let i = 0; i < input.practiceSpots; i++) out.push({ id: `spot:${i}`, kind: 'extra' });
    if (input.hasArt) out.push({ id: 'look', kind: 'look' });
    return out;
}

export type ShopRosterRoute = 'direct' | 'legacy';

/**
 * 店門頁走哪一條：
 * - 有入口清單：額外入口 ≥3 顆 → legacy；否則有任何 play／look／extra 就 direct。
 * - 沒有入口清單：有美術 → direct（只剩進店看看）；沒有 → legacy。
 */
export function shopRosterRoute(items: readonly ShopEntryItem[] | null, hasArt: boolean): ShopRosterRoute {
    if (items === null) return hasArt ? 'direct' : 'legacy';
    const extras = items.filter((i) => i.kind === 'extra').length;
    if (extras > SHOP_ROSTER_EXTRA_MAX) return 'legacy';
    return items.length > 0 ? 'direct' : 'legacy';
}
