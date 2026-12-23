// @spec-source → 轉蛋系統.md §L；PROG-2-9020 本機轉蛋各池規則
import type { LocalGachaRollOptions, LocalGachaService } from '../services/LocalGachaService';
import { pickGachaCurrency, pickRedFaceCurrency, quoteGachaCost, quoteTenPullRest, type GachaPoolKind } from './GachaCurrency';
import type { GachaPoolPresentationConfig } from '../models/GachaConfig';
import type { GachaPoolRule, GachaSystem } from './GachaSystem';

export interface LocalGachaRuleOptions {
    rollOptions?: LocalGachaRollOptions;
    /** 預覽場景指定的靈玉單價；沒給時依規格單抽 150、十連 1500（銅錢符優先） */
    gemsCostPerPull?: number;
}

/** 名將池：扣靈玉或銅錢符，抽將入名冊；kind=LIMITED 時只收靈玉（限定池，焦點武將由排程帶入） */
export function heroPoolRule(service: LocalGachaService, opts: LocalGachaRuleOptions = {}, kind: GachaPoolKind = 'HERO'): GachaPoolRule {
    return {
        async pull(req) {
            const fixed = opts.gemsCostPerPull;
            const pick = fixed !== undefined
                ? { coin: 'gems' as const, cost: req.drawCount * fixed }
                : pickGachaCurrency(kind, req.drawCount, { gems: service.getCurrencyAmount('gems'), bronze: service.getCurrencyAmount('bronze') });
            if (!pick) throw new Error(`${kind === 'LIMITED' ? '靈玉' : '靈玉或銅錢符'}不足，需要 ${quoteGachaCost(req.drawCount, kind === 'LIMITED' ? 'SPIRIT_JADE' : 'BRONZE_CHARM')}`);
            return service.performLocalGacha(req.poolId, req.drawCount, pick.cost, req.generals, opts.rollOptions ?? {}, pick.coin);
        },
    };
}

/** 紅顏池（12/09 使用者裁定；PM 補充拆分扣款）：有券先扣券（一抽一張），券不足的抽數用靈玉補（單抽 150、十連每抽 135）；抽女性武將入名冊 */
export function beautyPoolRule(service: LocalGachaService): GachaPoolRule {
    return {
        async pull(req) {
            if (req.generals.length === 0) throw new Error('紅顏池目前沒有可抽的武將');
            const payment = pickRedFaceCurrency(req.drawCount, {
                tickets: service.getCurrencyAmount('tickets'),
                gems: service.getCurrencyAmount('gems'),
            });
            if (!payment) {
                const tickets = Math.min(service.getCurrencyAmount('tickets'), req.drawCount);
                const rest = req.drawCount - tickets;
                const gemsNeed = req.drawCount === 10 ? quoteTenPullRest(rest) : quoteGachaCost(rest, 'SPIRIT_JADE');
                const gemsShort = gemsNeed - service.getCurrencyAmount('gems');
                throw new Error(`靈玉不足：本次 ${req.drawCount} 抽有 ${tickets} 張券，剩下抽數需靈玉 ${gemsNeed}，還差 ${gemsShort}`);
            }
            if (payment.gems === 0) return service.performPoolTicketSummon(req.poolId, req.drawCount, req.generals);
            if (payment.tickets === 0) return service.performLocalGacha(req.poolId, req.drawCount, payment.gems, req.generals, {}, 'gems');
            return service.performMixedPoolGacha(req.poolId, req.drawCount, payment, req.generals);
        },
    };
}

/** 支援卡池：扣支援券，只產生教官卡、不入名冊 */
export function mentorPoolRule(service: LocalGachaService): GachaPoolRule {
    return {
        async pull(req) {
            if (req.generals.length === 0) throw new Error('支援卡池目前沒有可抽的教官');
            return service.performSupportCardSummon(req.poolId, req.drawCount, req.generals);
        },
    };
}

/** 不在 gacha-config 的程式池（舊黃金召喚、召喚券）：池 id 與預設呈現 */
export const GOLD_SUMMON_POOL_ID = 'gold-summon';
export const TICKET_SUMMON_POOL_ID = 'ticket-summon';
export const LEGACY_SUMMON_PRESENTATION: Readonly<Record<string, GachaPoolPresentationConfig>> = {
    [GOLD_SUMMON_POOL_ID]: { title: '黃金召喚', currency: 'gold' },
    [TICKET_SUMMON_POOL_ID]: { title: '召喚券', currency: 'tickets' },
};

/** 黃金召喚：扣黃金抽將入名冊 */
export function goldSummonRule(service: LocalGachaService, opts: LocalGachaRuleOptions = {}): GachaPoolRule {
    return { pull: (req) => service.performGoldSummon(req.drawCount, req.generals, opts.rollOptions ?? {}) };
}

/** 召喚券：扣召喚券抽將入名冊 */
export function ticketSummonRule(service: LocalGachaService, opts: LocalGachaRuleOptions = {}): GachaPoolRule {
    return { pull: (req) => service.performTicketSummon(req.drawCount, req.generals, opts.rollOptions ?? {}) };
}

/** 依池類型註冊本機規則；extraHeroPoolIds 給不在設定檔裡的舊池 id（常設池 GENERAL_STANDARD_01） */
export function registerLocalGachaRules(system: GachaSystem, service: LocalGachaService, opts: LocalGachaRuleOptions = {}, extraHeroPoolIds: readonly string[] = []): GachaSystem {
    const hero = heroPoolRule(service, opts);
    system.registerType('hero', hero).registerType('limited', heroPoolRule(service, opts, 'LIMITED')).registerType('heroine', beautyPoolRule(service)).registerType('mentor', mentorPoolRule(service));
    for (const id of extraHeroPoolIds) system.registerPool(id, hero);
    system.registerPool(GOLD_SUMMON_POOL_ID, goldSummonRule(service, opts), LEGACY_SUMMON_PRESENTATION[GOLD_SUMMON_POOL_ID]);
    system.registerPool(TICKET_SUMMON_POOL_ID, ticketSummonRule(service, opts), LEGACY_SUMMON_PRESENTATION[TICKET_SUMMON_POOL_ID]);
    return system;
}
