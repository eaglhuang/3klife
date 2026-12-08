// @spec-source → 轉蛋系統.md §L；PROG-2-9020 本機轉蛋各池規則
import type { LocalGachaRollOptions, LocalGachaService } from '../services/LocalGachaService';
import { pickGachaCurrency, quoteGachaCost, type GachaPoolKind } from './GachaCurrency';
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
            if (!pick) throw new Error(`${kind === 'LIMITED' ? '靈玉' : '靈玉或銅錢符'}不足，需要 ${quoteGachaCost(req.drawCount)}`);
            return service.performLocalGacha(req.poolId, req.drawCount, pick.cost, req.generals, opts.rollOptions ?? {}, pick.coin);
        },
    };
}

/** 紅顏池：目前 gacha-config 設為召喚券（ticket，每抽 1 張，12/08 裁決不用靈玉）；設為 gem 時才依 singlePullCost 扣靈玉；抽女性武將入名冊 */
export function beautyPoolRule(service: LocalGachaService): GachaPoolRule {
    return {
        async pull(req, pool) {
            if (req.generals.length === 0) throw new Error('紅顏池目前沒有可抽的武將');
            if (pool?.currencyType === 'gem' && (pool.singlePullCost ?? 0) > 0) {
                const cost = (pool.singlePullCost ?? 0) * req.drawCount;
                return service.performLocalGacha(req.poolId, req.drawCount, cost, req.generals, {}, 'gems');
            }
            return service.performPoolTicketSummon(req.poolId, req.drawCount, req.generals);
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
