// @spec-source → 學府缺口稽核 A3；學府培育機制拆解_賽馬娘對照.md §3.1、§7；使用者裁定 12/09（學識點買戰法與升學堂共用）；A12 奧義守門；戰法格滿照 #3899 回傳 pendingReplace
/**
 * AcademyKnowledgeShop — 學識點花用（買戰法、升學堂）與花用明細（純邏輯，不依賴 cc，不接畫面）。
 *
 * - buyTactic：先擋奧義與已學會（tacticBlockReason），再核對點數與單季上限；戰法格滿時不寫入，
 *   回傳 pendingReplace（候選＋目前已學戰法）交給玩家決定替換或放棄（照 #3899）。
 * - upgradeHall：學堂升一級，價格來自 assets/resources/data/academy-knowledge-shop.json。
 * - spendingDetails：從統一帳本的明細取出花用紀錄（依發生順序）。
 *
 * 所有函式都不修改傳入物件；回傳新狀態。帳本扣點一律走 AcademyKnowledgeLedger 的 spendKnowledge，
 * 不另立第二本帳。
 */
import shopJson from '../../../../resources/data/academy-knowledge-shop.json';
import {
    purchaseTacticWithKnowledge,
    spendKnowledge,
    type AcademyKnowledgeLedger,
    type KnowledgeEntry,
} from './AcademyKnowledgeLedger';
import { FACILITY_MAX_LEVEL } from './AcademyFacilityLevel';
import {
    quoteTacticPrice,
    tacticBlockReason,
    withinSeasonCap,
    type AcademySkillTier,
} from './AcademySkillPointLedger';
import { ACADEMY_TACTIC_SLOTS } from './AcademyTypes';
import { createQuickLearnTrait, quickLearnDiscountPct, recordSkillLearned, type AcademyQuickLearnTraitState } from './AcademyQuickLearnTrait';

/** 學識點商店價格檔（academy-knowledge-shop.json）的型別。 */
export interface AcademyKnowledgeShopConfig {
    schemaVersion: number;
    tacticSlotFullBehavior: 'pendingReplace';
    facilityUpgradeCost: Record<string, number>;
}

export const ACADEMY_KNOWLEDGE_SHOP_CONFIG = shopJson as unknown as AcademyKnowledgeShopConfig;

/** 商店狀態：帳本、已學戰法、學堂等級，以及本季購買統計（計價與單季上限用）。 */
export interface KnowledgeShopState {
    readonly ledger: AcademyKnowledgeLedger;
    readonly learnedTactics: readonly string[];
    readonly facilityLevel: number;
    readonly purchasesThisSeason: number;
    readonly spentThisSeason: number;
    /** 速學／敏學特質（選填；缺值＝初始）：買戰法時依等級折學費，並以提示級數記點 */
    readonly quickLearn?: AcademyQuickLearnTraitState;
}

/** 戰法格滿時的待決定候選（形狀同 #3899 的 AcademyOpportunityPendingReplace）。 */
export interface KnowledgeShopPendingReplace {
    readonly candidateId: string;
    readonly currentTactics: string[];
}

export type KnowledgeShopBuyReason = 'secret' | 'learned' | 'insufficient' | 'season-cap' | 'invalid-amount' | 'slot-full';

/** 花用收據（買戰法或升學堂成功時回傳）。 */
export interface KnowledgeShopReceipt {
    readonly kind: 'tactic' | 'facility';
    readonly id: string;
    readonly price: number;
    readonly balanceAfter: number;
    readonly turn?: number;
    /** 學堂升級後等級（戰法收據無）。 */
    readonly level?: number;
}

/** 花用明細一列（由帳本的 spend 明細整理）。 */
export interface KnowledgeSpendRow {
    readonly category: 'tactic' | 'facility';
    readonly amount: number;
    readonly refId?: string;
    readonly turn?: number;
    readonly balanceAfter: number;
}

export type KnowledgeShopBuyResult =
    | { ok: true; state: KnowledgeShopState; price: number; receipt: KnowledgeShopReceipt }
    | { ok: false; state: KnowledgeShopState; price: number; reason: KnowledgeShopBuyReason; pendingReplace: KnowledgeShopPendingReplace | null };

export type KnowledgeShopUpgradeResult =
    | { ok: true; state: KnowledgeShopState; price: number; receipt: KnowledgeShopReceipt }
    | { ok: false; state: KnowledgeShopState; price: number; reason: 'invalid-level' | 'max-level' | 'insufficient' };

/** 建立商店初始狀態（學堂 0 級、無已學戰法、本季統計為 0）。 */
export function createKnowledgeShopState(ledger: AcademyKnowledgeLedger, facilityLevel = 0): KnowledgeShopState {
    return { ledger, learnedTactics: [], facilityLevel, purchasesThisSeason: 0, spentThisSeason: 0 };
}

export interface BuyTacticOptions {
    readonly tacticId: string;
    readonly tier: AcademySkillTier;
    readonly hintLevel?: number;
    readonly seasonDiscountPct?: number;
    readonly secretIds?: readonly string[];
    readonly turn?: number;
    /** 戰法格上限，預設 ACADEMY_TACTIC_SLOTS。 */
    readonly slotCap?: number;
}

/**
 * 買戰法。順序：奧義／已學會（tacticBlockReason）→ 計價與點數、單季上限 → 戰法格滿則回 slot-full＋pendingReplace
 * （不扣點、不寫入）→ 否則扣點並加入已學清單。
 */
export function buyTactic(state: KnowledgeShopState, options: BuyTacticOptions): KnowledgeShopBuyResult {
    const blocked = tacticBlockReason(options.tacticId, {
        learnedIds: state.learnedTactics,
        secretIds: options.secretIds,
    });
    if (blocked) {
        return { ok: false, state, price: 0, reason: blocked, pendingReplace: null };
    }
    const quickLearnPct = quickLearnDiscountPct(state.quickLearn?.tier);
    const price = quoteTacticPrice(options.tier, {
        purchasesThisSeason: state.purchasesThisSeason,
        hintLevel: options.hintLevel,
        seasonDiscountPct: options.seasonDiscountPct,
        quickLearnPct,
    });
    if (state.ledger.balance < price) {
        return { ok: false, state, price, reason: 'insufficient', pendingReplace: null };
    }
    if (!withinSeasonCap(state.spentThisSeason, price)) {
        return { ok: false, state, price, reason: 'season-cap', pendingReplace: null };
    }
    const cap = options.slotCap ?? ACADEMY_TACTIC_SLOTS;
    if (state.learnedTactics.length >= cap) {
        return {
            ok: false,
            state,
            price,
            reason: 'slot-full',
            pendingReplace: { candidateId: options.tacticId, currentTactics: [...state.learnedTactics] },
        };
    }
    const bought = purchaseTacticWithKnowledge(state.ledger, options.tacticId, options.tier, {
        purchasesThisSeason: state.purchasesThisSeason,
        spentThisSeason: state.spentThisSeason,
        hintLevel: options.hintLevel,
        seasonDiscountPct: options.seasonDiscountPct,
        quickLearnPct,
        turn: options.turn,
        learnedIds: state.learnedTactics,
        secretIds: options.secretIds,
    });
    if (!bought.ok) {
        return { ok: false, state, price, reason: bought.reason === 'season-cap' ? 'season-cap' : bought.reason === 'insufficient' ? 'insufficient' : 'invalid-amount', pendingReplace: null };
    }
    const nextState: KnowledgeShopState = {
        ...state,
        ledger: bought.ledger,
        learnedTactics: [...state.learnedTactics, options.tacticId],
        purchasesThisSeason: state.purchasesThisSeason + 1,
        spentThisSeason: state.spentThisSeason + bought.price,
        // 以提示折扣學會（提示級數達門檻）記一點速學點數；沒提示不計
        quickLearn: recordSkillLearned(state.quickLearn ?? createQuickLearnTrait(), { hintLevel: options.hintLevel ?? 0 }),
    };
    return {
        ok: true,
        state: nextState,
        price: bought.price,
        receipt: { kind: 'tactic', id: options.tacticId, price: bought.price, balanceAfter: nextState.ledger.balance, turn: options.turn },
    };
}

/** 學堂升到第 level 級所需學識點（讀 academy-knowledge-shop.json）。 */
export function facilityUpgradeCostOf(level: number): number {
    return ACADEMY_KNOWLEDGE_SHOP_CONFIG.facilityUpgradeCost[String(level)];
}

/**
 * 升學堂一級。已滿級、等級不合法或點數不足時不扣點。
 */
export function upgradeHall(state: KnowledgeShopState, options: { turn?: number; facilityId?: string } = {}): KnowledgeShopUpgradeResult {
    const current = state.facilityLevel;
    if (!Number.isInteger(current) || current < 0 || current > FACILITY_MAX_LEVEL) {
        return { ok: false, state, price: 0, reason: 'invalid-level' };
    }
    if (current >= FACILITY_MAX_LEVEL) {
        return { ok: false, state, price: 0, reason: 'max-level' };
    }
    const nextLevel = current + 1;
    const price = facilityUpgradeCostOf(nextLevel);
    const facilityId = options.facilityId ?? 'academy-hall';
    const spent = spendKnowledge(state.ledger, 'facility', price, { refId: facilityId, turn: options.turn });
    if (!spent.ok) {
        return { ok: false, state, price, reason: 'insufficient' };
    }
    const nextState: KnowledgeShopState = { ...state, ledger: spent.ledger, facilityLevel: nextLevel };
    return {
        ok: true,
        state: nextState,
        price,
        receipt: { kind: 'facility', id: facilityId, price, balanceAfter: spent.ledger.balance, turn: options.turn, level: nextLevel },
    };
}

/** 花用明細：只取 spend 紀錄，依發生順序排列。 */
export function spendingDetails(ledger: AcademyKnowledgeLedger): KnowledgeSpendRow[] {
    return ledger.entries
        .filter((e: KnowledgeEntry) => e.kind === 'spend' && (e.category === 'tactic' || e.category === 'facility'))
        .map((e) => ({
            category: e.category as 'tactic' | 'facility',
            amount: e.amount,
            refId: e.refId,
            turn: e.turn,
            balanceAfter: e.balanceAfter,
        }));
}
