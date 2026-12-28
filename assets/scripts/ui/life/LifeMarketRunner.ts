/**
 * LifeMarketRunner — 生活圈場景與市場買賣、街頭稱讚純邏輯之間的薄接線（不依賴 cc）。
 *
 * 場景只呼叫兩個函式：
 *   - runLifeMarketSlot：每個時段推進時，讓在市場（mkt_*）的武將依決策買賣；回傳要顯示的稱讚台詞或 null。
 *   - runLifeSkillUpPraise：練習後技能升階時，路人可能稱讚一句；回傳台詞或 null。
 * 規則與數值全在 core/economy、core/dialogue 與 resources/data，本檔只組裝輸入。
 */
import { isAbducted } from '../../core/systems/OpeningStory';
import { cityTributeFlagged } from '../../core/systems/CityTribute';
import { CONSIGN_SOLD_ZH } from './cocos/LifeSilverZh';
import { services } from '../../core/managers/ServiceLoader';
import { cityProfileOrFirst, parseCityProfileFile } from '../../core/city/CityProfile';
import type { CityProfile } from '../../core/city/CityProfile';
import { createSeededRng, parseTradeDecisionParams } from '../../core/economy/GeneralTradeDecision';
import type { TradeGeneral, TradeGoodRef, TradeCityProfile, TradeDecisionParams } from '../../core/economy/GeneralTradeDecision';
import { parseEconomyWalletParams } from '../../core/economy/EconomyWalletModel';
import { runMarketTradeSlot } from '../../core/economy/MarketTradeTick';
import { PLAYER_SELLER_ID, playerSaleSilver } from '../../core/economy/PlayerMarketListing';
import { parseNpcMarketBuyParams, playerUnitsLeft } from '../../core/economy/NpcMarketBuyer';
import { parseSeasonalPriceConfig } from '../../core/economy/SeasonalPriceDrift';
import { createStreetPraiseState } from '../../core/dialogue/StreetPraise';
import type { StreetPraiseData, StreetPraiseGender, StreetPraiseState } from '../../core/dialogue/StreetPraise';
import { planStreetPraise, resolvePraiseText } from '../../core/dialogue/StreetPraiseTrigger';
import type { StreetPraiseEvent, StreetPraisePasserby } from '../../core/dialogue/StreetPraiseTrigger';
import rawTradeParams from '../../../resources/data/general-trade-decision.provisional.json';
import rawWallet from '../../../resources/data/economy-wallet.provisional.json';
import rawCities from '../../../resources/data/city-profiles.provisional.json';
import rawGoods from '../../../resources/data/market-goods-provisional.json';
import rawPraise from '../../../resources/data/street-praise-lines.json';
import rawDrift from '../../../resources/data/seasonal-price-drift.provisional.json';
import rawNpcBuy from '../../../resources/data/npc-market-buyer.provisional.json';

const TRADE_PARAMS: TradeDecisionParams = parseTradeDecisionParams(rawTradeParams);
const WALLET = parseEconomyWalletParams(rawWallet);
const DRIFT = parseSeasonalPriceConfig(rawDrift);
const NPC_BUY = parseNpcMarketBuyParams(rawNpcBuy);
const CITY_PROFILES: CityProfile[] = (() => {
    const parsed = parseCityProfileFile(rawCities);
    return parsed.ok ? parsed.cities : [];
})();

/** 生活圈所在城市的交易資料：依玩家目前所在城市 id 取；未給或找不到時退回第一座。 */
function tradeCityOf(cityId?: string): TradeCityProfile | null {
    const c = cityProfileOrFirst(CITY_PROFILES, cityId);
    if (!c) return null;
    return { cityId: c.cityId, specialties: [...c.specialties], priceOffset: { ...c.priceOffset } };
}
const GOODS: TradeGoodRef[] = (rawGoods.goods as { id: string; category: string; basePrice: number }[])
    .map((g) => ({ itemId: g.id, category: g.category, basePrice: g.basePrice }));
const PRAISE_DATA = rawPraise as unknown as StreetPraiseData;
const TRADE_PERSONALITIES = ['Loyal', 'Brave', 'Wise', 'Playful'] as const;

/** 街頭稱讚冷卻狀態（場景存活期間有效）。 */
let praiseState: StreetPraiseState = createStreetPraiseState(0);

function personalityOf(raw: string | undefined): TradeGeneral['personality'] {
    return (TRADE_PERSONALITIES as readonly string[]).includes(raw ?? '') ? raw as TradeGeneral['personality'] : 'Loyal';
}

function genderOf(raw: string | undefined): StreetPraiseGender {
    return raw === 'f' || raw === 'female' ? 'female' : 'male';
}

function passersby(): StreetPraisePasserby[] {
    return services().session.roster.filter((g) => !isAbducted(g.id)).map((g) => ({
        generalId: g.id,
        personality: personalityOf(g.personality?.type),
        gender: genderOf(g.gender),
    }));
}

/** 路人開口的文字：應景層（換季／節慶當天）優先，與 AvatarTalk 同順序；沒有才用台詞 i18n。 */
function speechFor(speakerId: string, textKey: string): string {
    const i18n = services().i18n;
    const festive = services().dialogue.festiveLineSource(() => i18n.currentLocale);
    void festive.ensureCurrent();
    return resolvePraiseText(textKey, festive.pick(speakerId, null), (key) => i18n.t(key));
}

function praiseFor(event: StreetPraiseEvent, season: number): string | null {
    const plan = planStreetPraise(event, passersby(), praiseState, PRAISE_DATA, season, Date.now(), Math.random);
    if (!plan) return null;
    praiseState = plan.nextState;
    return speechFor(plan.speakerId, plan.textKey);
}

/**
 * 推進一個市場時段。actors 為場景內每位生活層武將（realId 為正式名冊 id，sceneId 為所在場景）。
 * cityId 為玩家目前所在城市（未給則退回第一座）。府庫尚未建立（null）或市場沒有武將時不動作。
 * 回傳本時段要顯示的稱讚台詞或 null。
 */
export function runLifeMarketSlot(input: {
    season: number;
    slotSeq: number;
    actors: readonly { realId: string; sceneId: string }[];
    cityId?: string;
}): string | null {
    const city = tradeCityOf(input.cityId);
    if (!WALLET || !city) return null;
    const session = services().session;
    const economy = session.economySlice;
    if (!economy) return null;

    const seen = new Set<string>();
    const generals: TradeGeneral[] = [];
    for (const a of input.actors) {
        if (!a.sceneId.startsWith('mkt_') || seen.has(a.realId)) continue;
        seen.add(a.realId);
        const cfg = session.roster.find((g) => g.id === a.realId);
        generals.push({
            generalId: a.realId,
            personality: personalityOf(cfg?.personality?.type),
            personalGold: economy.personalGold[a.realId] ?? 0,
            products: [],
        });
    }
    if (generals.length === 0) return null;

    // 玩家掛單只以看板（session.marketListings）為準；經濟分區只放市場時段自己的單，不留看板的副本。
    session.splitBoardPlayerLots();
    const board = session.marketListings;
    const boardIds = new Set(board.map((l) => l.id));
    const playerListings = board.filter((l) => l.sellerId === PLAYER_SELLER_ID);
    const slotListings = (economy.marketListings ?? []).filter((l) => !boardIds.has(l.id) && l.sellerId !== PLAYER_SELLER_ID);

    const out = runMarketTradeSlot({
        season: input.season,
        timestamp: Date.now(),
        economy,
        listings: [...slotListings, ...playerListings],
        records: economy.marketRecords ?? [],
        generals,
        city,
        goods: GOODS,
        treasuryGrain: economy.treasury.grain,
        params: TRADE_PARAMS,
        treasuryShare: WALLET.saleTreasuryShare,
        taxRate: WALLET.marketTaxRate,
        priceDrift: { config: DRIFT, cityId: city.cityId },
        playerUnitsLeft: playerUnitsLeft(board, input.season, NPC_BUY),
        rng: createSeededRng(`market|${input.season}|${input.slotSeq}`),
    });
    if (out.report.bought + out.report.listed > 0) {
        session.commitEconomySlice({ ...out.economy, marketListings: out.listings.filter((l) => l.sellerId !== PLAYER_SELLER_ID) });
        session.settleBoardListings(out.newRecords);
        // 城市經驗（只在 ?cityTribute=1）：每筆完成的成交記一次買賣，歸玩家根據地
        if (cityTributeFlagged()) for (const r of out.newRecords) session.recordCityActivity(null, 'merchant', 'trading', r.buyerId, r.buyerId === session.leadGeneralId);
    }

    // 玩家寄售在這個時段賣掉：稅後全額換成家族銀兩入帳，並講清楚得多少（優先於街頭稱讚）
    const sale = playerSaleSilver(out.newRecords.filter((r) => r.sellerId === PLAYER_SELLER_ID), WALLET.marketTaxRate ?? 0);
    if (sale.silver > 0) {
        services().wallet.credit('silver', sale.silver);
        return services().i18n.tr('life.market.consign_sold_silver', CONSIGN_SOLD_ZH, String(sale.silver));
    }

    let text: string | null = null;
    for (const w of out.soldWorks) {
        text = praiseFor({ ownerId: w.sellerId, skillId: w.skillId, work: { workId: w.workId, rarity: w.rarity } }, input.season);
        if (text) break;
    }
    return text;
}

/** 練習後技能升階：路人可能稱讚一句；回傳台詞或 null。 */
export function runLifeSkillUpPraise(ownerId: string, skillId: string, level: number, season: number): string | null {
    return praiseFor({ ownerId, skillId, skillLevel: level }, season);
}
