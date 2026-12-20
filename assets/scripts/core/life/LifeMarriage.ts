// @spec-source → 出城逛逛 UX「婚事-交情變深／提親／喜酒」；公式沿用 BondingSuccessService
/**
 * LifeMarriage — 街上說話頁的提親流程（純邏輯）
 *
 * 這裡不算新公式：門檻用 family-config、機率與被拒扣交情用 bonding-config。
 */
import blockedJson from '../../../resources/data/life-marriage.json';
import { BondingJealousyRuntime } from '../systems/BondingJealousyRuntime';
import { BondingSuccessService, type BondingProposalState } from '../systems/BondingSuccessService';

export function isMarriageBlocked(generalId: string): boolean {
    return (blockedJson.blockedIds as readonly string[]).indexOf(generalId) >= 0;
}

export type CourtshipStatus = 'none' | 'building' | 'ready' | 'married';

export interface CourtshipInput {
    /** 能不能走結緣這條路（女性、在名冊或他國仕官、不在暫停名單） */
    eligible: boolean;
    married: boolean;
    bond: number;
    threshold: number;
}

export function courtshipStatus(i: CourtshipInput): { status: CourtshipStatus; missing: number } {
    if (i.married) return { status: 'married', missing: 0 };
    if (!i.eligible) return { status: 'none', missing: 0 };
    const missing = Math.max(0, Math.ceil(i.threshold - i.bond));
    return { status: missing > 0 ? 'building' : 'ready', missing };
}

/** 畫面上寫的答應機會（含每檔一次的紅娘保底） */
export function proposalChance(state: BondingProposalState, when: { year: number; season: number }, compatibilityK: number, matchmakerBonus: number): number {
    const probe = BondingSuccessService.attemptBondingProposal(state, { ...when, compatibilityK, matchmakerBonus, rollPercent: 100 });
    return Math.round(probe.rateUsed);
}

const runtimes = new WeakMap<object, BondingJealousyRuntime>();

/** 同一份遊戲進度共用一份被拒次數與紅娘保底紀錄 */
export function bondingRuntimeFor(owner: object): BondingJealousyRuntime {
    let r = runtimes.get(owner);
    if (!r) { r = new BondingJealousyRuntime(); runtimes.set(owner, r); }
    return r;
}
