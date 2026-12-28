/**
 * DuelSpar.ts — 玩家切磋的結算包裝（PROG-2-10231，?qduel=1 預覽用）
 *
 * 只包既有的 startDuel／checkDuelInvite（判定＝simulateDuel，用武將真實武力／智力），不改 DuelSim。
 * 規則：
 *  - 死鬥（deathmatch）不開放給玩家切磋，直接擋下。
 *  - 邀戰接受率＝對方友誼/100＋checkDuelInvite 修正（輕傷 −20%、演武場 +20%）；拒絕不扣次數、不結算。
 *  - 點到為止（friendly）：DuelSim 一般在血量見 30% 就收手（平手）；本層改為「先把對方打到收手線的一方勝」，
 *    沒有任何命中才平手。DuelSim 本身不改（數據見報告）。
 *  - 主角落敗只演出暈；未成年（isMinorStage：birth／unveiling）或子嗣輸方不受傷。
 *  - 友好受傷：life-duel.json sparFriendlyInjuryChance，預設 0（不傷，待裁示）。
 *  - 認真切磋（serious）：沿用 classifyLoss（輕傷／連輸重傷）。
 *  - 同一 seed＋季只結算一次（連按不重複）；記錄只存在記憶體，不新增存檔欄位。
 */
import duelJson from '../../../../resources/data/life-duel.json';
import { createLifeRng } from '../LifeClock';
import { isMinorStage } from '../../systems/ChildOfficialPosts';
import type { GeneralStage } from '../../systems/GeneralStage';
import type { DuelConfig, DuelFighter, DuelInjuryResult, DuelInjuryLevel, DuelMode, DuelOutcomeTier, DuelResult, DuelSide } from '../../../shared/presentation/duel/DuelTypes';
import { DEFAULT_DUEL_CONFIG, classifyLoss, duelIdempotencyKey } from './DuelSim';
import { checkDuelInvite, startDuel, type DuelBlockReason, type DuelQuotaPort } from './DuelInvite';

/** 友好切磋輕傷機率係數（life-duel.json sparFriendlyInjuryChance，預設 0＝不傷，待裁示）。 */
export const SPAR_FRIENDLY_INJURY_CHANCE: number =
    (duelJson as unknown as { sparFriendlyInjuryChance: number }).sparFriendlyInjuryChance ?? 0;

export interface SparGeneral {
    id: string;
    force: number;
    intellect: number;
    stage?: GeneralStage;
    /** 子嗣（與未成年階段分開記，供「子女免傷」使用） */
    isChild?: boolean;
    isProtagonist?: boolean;
    highRank?: boolean;
    injury?: DuelInjuryLevel;
    lostLastDuel?: boolean;
    severeUpgradedThisQuarter?: boolean;
    /** 當季已被切磋次數（只給對手用） */
    duelsThisQuarter?: number;
    unavailable?: boolean;
    isRival?: boolean;
}

export interface SparSettleInput {
    own: SparGeneral;
    opp: SparGeneral;
    mode: DuelMode;
    seed: number;
    quarter: number;
    atArena: boolean;
    /** 對方對己方的友誼（0～100）；接受率＝友誼/100 */
    affinity: number;
}

export type SparBlockReason = DuelBlockReason | 'modeDisabled' | 'alreadySettled' | 'ownUnavailable' | 'ownSevereInjured' | 'declined';

export interface SparSettleOutcome {
    started: boolean;
    reason?: SparBlockReason;
    /** 勝方 side（a＝己方、b＝對手）；平手為 null */
    winner: DuelSide | null;
    outcomeTier: DuelOutcomeTier;
    /** 寫入傷勢的結果（已套用上面的規則）；沒有就是 null */
    injury: DuelInjuryResult | null;
    /** 因主角／未成年／子嗣而免傷 */
    exempted: boolean;
    result: DuelResult | null;
}

/** 本記憶體內已結算的 seed＋季鍵（連按不重複；不存檔）。 */
const settledKeys = new Set<string>();

/** 測試用：清掉記憶體內的結算鍵。 */
export function resetSparSettlements(): void {
    settledKeys.clear();
}

export function sparFighterOf(g: SparGeneral): DuelFighter {
    return {
        id: g.id,
        force: g.force,
        intellect: g.intellect,
        highRank: g.highRank,
        isProtagonist: g.isProtagonist,
        injury: g.injury,
        lostLastDuel: g.lostLastDuel,
        severeUpgradedThisQuarter: g.severeUpgradedThisQuarter,
    };
}

/** 免傷：主角、未成年階段、子嗣。 */
export function isInjuryExempt(g: SparGeneral): boolean {
    return g.isProtagonist === true || g.isChild === true || (g.stage !== undefined && isMinorStage(g.stage));
}

/**
 * 友好切磋勝方：DuelSim 的 friendly 收手時 winner＝null（一律平手）。本層改為：
 * 最後一次把對方打到收手線的出手方勝；整場沒有任何命中才平手。
 */
export function friendlyWinnerOf(res: DuelResult): DuelSide | null {
    if (res.winner !== null) return res.winner;
    const stopIdx = res.events.findIndex((e) => e.kind === 'stop');
    if (stopIdx < 0) return null;
    for (let i = stopIdx - 1; i >= 0; i--) {
        const e = res.events[i];
        if (e.kind === 'hit' || e.kind === 'crit') return e.attacker;
    }
    return null;
}

/** 邀戰接受率（0～1）：友誼/100＋checkDuelInvite 的修正，夾在 [0,1]；用 seed 擲骰。 */
export function sparAcceptRate(affinity: number, acceptDelta: number): number {
    return Math.min(1, Math.max(0, affinity / 100 + acceptDelta));
}

/** 接受度的粗分級（給畫面用）：願意／看心情／不太想。 */
export function sparAcceptLevel(p: number): 'high' | 'mid' | 'low' {
    return p >= 0.6 ? 'high' : p >= 0.3 ? 'mid' : 'low';
}

export function sparAccepts(seed: number, affinity: number, acceptDelta: number): boolean {
    return createLifeRng((seed ^ 0x51ed27) >>> 0)() < sparAcceptRate(affinity, acceptDelta);
}

/** 家族登記判子嗣：生子、養子女、家臣子嗣，不分成年與否（成年子女也免傷）。 */
export function sparFamilyChild(get: (id: string) => { kind: string } | undefined, id: string): boolean {
    const r = get(id);
    return !!r && (r.kind === 'biological' || r.kind === 'adopted' || r.kind === 'retainerChild');
}

/** 切磋結算：資格與接受 → 扣一次互動（經 quota）→ 既有判定 → 套用玩家規則。 */
export function settleSpar(
    input: SparSettleInput, quota: DuelQuotaPort, cfg: DuelConfig = DEFAULT_DUEL_CONFIG,
): SparSettleOutcome {
    const blocked = (reason: SparBlockReason): SparSettleOutcome => ({
        started: false, reason, winner: null, outcomeTier: 'draw', injury: null, exempted: false, result: null,
    });
    if (input.mode === 'deathmatch') return blocked('modeDisabled');
    if (input.own.unavailable) return blocked('ownUnavailable');
    if (input.own.injury === 'severe') return blocked('ownSevereInjured');
    const key = duelIdempotencyKey(input.seed, input.quarter);
    if (settledKeys.has(key)) return blocked('alreadySettled');

    const target = { id: input.opp.id, unavailable: input.opp.unavailable, injury: input.opp.injury, duelsThisQuarter: input.opp.duelsThisQuarter, isRival: input.opp.isRival };
    const elig = checkDuelInvite(target, input.mode, input.atArena, cfg);
    if (!elig.ok) return blocked(elig.reason ?? 'capReached');
    // 對方拒絕：不扣次數、不結算、不記鍵（同一 seed 之後仍可再邀）
    if (!sparAccepts(input.seed, input.affinity, elig.acceptDelta)) return blocked('declined');

    const check = startDuel(
        { a: sparFighterOf(input.own), b: sparFighterOf(input.opp), mode: input.mode, seed: input.seed },
        target, input.atArena, quota, cfg,
    );
    if (!check.started || !check.result) return blocked(check.reason ?? 'capReached');
    settledKeys.add(key);

    const res = check.result;
    const winner = input.mode === 'friendly' ? friendlyWinnerOf(res) : res.winner;
    if (winner === null) {
        return { started: true, winner: null, outcomeTier: 'draw', injury: null, exempted: false, result: res };
    }
    const loserSide: DuelSide = winner === 'a' ? 'b' : 'a';
    const loser = loserSide === 'a' ? input.own : input.opp;
    if (isInjuryExempt(loser)) {
        return { started: true, winner, outcomeTier: 'draw', injury: null, exempted: true, result: res };
    }
    if (input.mode === 'friendly') {
        // 友好：係數預設 0＝不傷；係數 > 0 才擲骰（同 seed 同結果）
        const roll = createLifeRng((input.seed ^ 0x9e3779b9) >>> 0)();
        if (roll < SPAR_FRIENDLY_INJURY_CHANCE) {
            const injury = { targetId: loser.id, level: 'light' as const };
            return { started: true, winner, outcomeTier: 'lightInjury', injury, exempted: false, result: res };
        }
        return { started: true, winner, outcomeTier: 'draw', injury: null, exempted: false, result: res };
    }
    // 認真切磋：沿用既有分級（輕傷／連輸重傷；切磋永不致死）
    const tiered = classifyLoss(sparFighterOf(loser), input.mode);
    return { started: true, winner, outcomeTier: tiered.tier, injury: tiered.injury, exempted: false, result: res };
}
