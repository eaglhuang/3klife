/**
 * LifeMarketRunner — 生活圈場景與市場買賣、街頭稱讚純邏輯之間的薄接線（不依賴 cc）。
 *
 * 場景只呼叫兩個函式：
 *   - runLifeMarketSlot：每個時段推進時，讓在市場（mkt_*）的武將依決策買賣；回傳要顯示的稱讚台詞或 null。
 *   - runLifeSkillUpPraise：練習後技能升階時，路人可能稱讚一句；回傳台詞或 null。
 * 規則與數值全在 core/economy、core/dialogue 與 resources/data，本檔只組裝輸入。
 */
import { services } from '../../core/managers/ServiceLoader';
import { parseCityProfileFile } from '../../core/city/CityProfile';
import { createSeededRng, parseTradeDecisionParams } from '../../core/economy/GeneralTradeDecision';
import type { TradeGeneral, TradeGoodRef, TradeCityProfile, TradeDecisionParams } from '../../core/economy/GeneralTradeDecision';
import { parseEconomyWalletParams } from '../../core/economy/EconomyWalletModel';
import { runMarketTradeSlot } from '../../core/economy/MarketTradeTick';
import { createStreetPraiseState } from '../../core/dialogue/StreetPraise';
import type { StreetPraiseData, StreetPraiseGender, StreetPraiseState } from '../../core/dialogue/StreetPraise';
import { planStreetPraise } from '../../core/dialogue/StreetPraiseTrigger';
import type { StreetPraiseEvent, StreetPraisePasserby } from '../../core/dialogue/StreetPraiseTrigger';
import rawTradeParams from '../../../resources/data/general-trade-decision.provisional.json';
import rawWallet from '../../../resources/data/economy-wallet.provisional.json';
import rawCities from '../../../resources/data/city-profiles.provisional.json';
import rawGoods from '../../../resources/data/market-goods-provisional.json';
import rawPraise from '../../../resources/data/street-praise-lines.json';

const TRADE_PARAMS: TradeDecisionParams = parseTradeDecisionParams(rawTradeParams);
const WALLET = parseEconomyWalletParams(rawWallet);
/** 生活圈目前所在城市：先取城市資料的第一座（之後由場景所在城市注入）。 */
const CITY: TradeCityProfile | null = (() => {
    const parsed = parseCityProfileFile(rawCities);
    if (!parsed.ok || parsed.cities.length === 0) return null;
    const c = parsed.cities[0];
    return { cityId: c.cityId, specialties: [...c.specialties], priceOffset: { ...c.priceOffset } };
})();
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
    return services().session.roster.map((g) => ({
        generalId: g.id,
        personality: personalityOf(g.personality?.type),
        gender: genderOf(g.gender),
    }));
}

function praiseFor(event: StreetPraiseEvent, season: number): string | null {
    const plan = planStreetPraise(event, passersby(), praiseState, PRAISE_DATA, season, Date.now(), Math.random);
    if (!plan) return null;
    praiseState = plan.nextState;
    return plan.text;
}

/**
 * 推進一個市場時段。actors 為場景內每位生活層武將（realId 為正式名冊 id，sceneId 為所在場景）。
 * 府庫尚未建立（null）或市場沒有武將時不動作。回傳本時段要顯示的稱讚台詞或 null。
 */
export function runLifeMarketSlot(input: {
    season: number;
    slotSeq: number;
    actors: readonly { realId: string; sceneId: string }[];
}): string | null {
    if (!WALLET || !CITY) return null;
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

    const out = runMarketTradeSlot({
        season: input.season,
        timestamp: Date.now(),
        economy,
        listings: economy.marketListings ?? [],
        records: economy.marketRecords ?? [],
        generals,
        city: CITY,
        goods: GOODS,
        treasuryGrain: economy.treasury.grain,
        params: TRADE_PARAMS,
        treasuryShare: WALLET.saleTreasuryShare,
        rng: createSeededRng(`market|${input.season}|${input.slotSeq}`),
    });
    if (out.report.bought + out.report.listed > 0) session.commitEconomySlice(out.economy);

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
