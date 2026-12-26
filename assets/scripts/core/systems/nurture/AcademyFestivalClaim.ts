/**
 * AcademyFestivalClaim — 風華祭排名賽接上修業快照：組 8 人名單、算結果、發一次獎（純函式，不依賴 cc、不寫存檔）。
 *
 * - 學員五維＝現值 ÷ 單項上限 × 100；心情取存檔值（缺值 60）。
 * - 同團與對手：五維以固定基準（ACADEMY_FESTIVAL_NPC_STAT_BASE）為中心、每人一個固定的實力浮動 ±10%，不跟著學員走；心情以 60 為底 ±10（不跟著學員心情走，心情好壞才有差）。
 * - 種子只用入學根種子與學員 id：重整、重進都是同一場比賽。
 * - 紀錄：開演前寫 {rank, rewardClaimed:false}（名次定案、還沒領），看完才發獎改 true；true 就原樣回傳，不重發。
 * - 漏掉的比賽（已過第 31 回合仍未領）由流程在下次進學府或結業前補演。
 */
import { deriveRngSeed } from '../../../shared/foundation/DeterministicRng';
import { AcademyRng } from './AcademyDeterministicRng';
import { autumnFestivalEndTurn } from './AcademyAutumnFestival';
import { runAcademyFestivalContest, type AcademyFestivalContestant, type AcademyFestivalContestResult } from './AcademyFestivalContest';
import { earnSnapshotKnowledge } from './AcademyKnowledgeLedger';
import { ACADEMY_GROWTH_RULES, clampMood } from './AcademyGrowthRules';
import { ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, type AcademyStateSnapshot, type AcademyStats } from './AcademyTypes';

/** 對手與同團的實力浮動（固定基準的 ±%） */
export const ACADEMY_FESTIVAL_NPC_STAT_SPREAD_PCT = 10;
/** 對手五維基準（0–100）。固定值、不跟著學員走（使用者 1226 選定甲案：練得好就容易贏） */
export const ACADEMY_FESTIVAL_NPC_STAT_BASE = 46;
/** 對手與同團的心情底值與浮動 */
export const ACADEMY_FESTIVAL_NPC_MOOD = 60;
export const ACADEMY_FESTIVAL_NPC_MOOD_SPREAD = 10;
/** 好感上限 */
const BOND_MAX = 100;

export interface AcademyFestivalFieldIds {
    readonly teammates: readonly string[];
    readonly rivals: readonly string[];
}

/** 已過風華祭回合、獎勵還沒領（含舊存檔沒有欄位） */
export function academyFestivalOwed(snapshot: Readonly<AcademyStateSnapshot>): boolean {
    return snapshot.festivalContest?.rewardClaimed !== true && snapshot.currentTurn > autumnFestivalEndTurn();
}

/** 8 人名單：0＝學員，接著同團 3、對手 4 */
export function academyFestivalFieldOf(
    snapshot: Readonly<AcademyStateSnapshot>, cast: AcademyFestivalFieldIds,
): AcademyFestivalContestant[] {
    const stats = {} as AcademyStats;
    for (const key of ACADEMY_STAT_KEYS) stats[key] = (snapshot.stats[key] / ACADEMY_STAT_CAP) * 100;
    const mood = clampMood(snapshot.mood ?? ACADEMY_GROWTH_RULES.mood.initial);
    const rng = new AcademyRng(deriveRngSeed('academy-festival-field', snapshot.prngSeedHex, snapshot.childId));
    const spread = (amount: number, label: string): number => rng.nextInt(2 * amount + 1, label) - amount;
    const npcs = [...cast.teammates, ...cast.rivals].map((id, i): AcademyFestivalContestant => {
        const factor = (100 + spread(ACADEMY_FESTIVAL_NPC_STAT_SPREAD_PCT, `stat-${i}`)) / 100;
        const own = {} as AcademyStats;
        for (const key of ACADEMY_STAT_KEYS) own[key] = Math.min(100, ACADEMY_FESTIVAL_NPC_STAT_BASE * factor);
        return { id, stats: own, mood: clampMood(ACADEMY_FESTIVAL_NPC_MOOD + spread(ACADEMY_FESTIVAL_NPC_MOOD_SPREAD, `mood-${i}`)) };
    });
    return [{ id: snapshot.childId, stats, mood }, ...npcs];
}

export function academyFestivalResultOf(
    snapshot: Readonly<AcademyStateSnapshot>, cast: AcademyFestivalFieldIds,
): AcademyFestivalContestResult {
    const seed = deriveRngSeed('academy-festival-match', snapshot.prngSeedHex, snapshot.childId);
    return runAcademyFestivalContest(seed, academyFestivalFieldOf(snapshot, cast));
}

/** 本次每位對象實際會加到的好感（重複的只算一次；上限 100，已滿為 0）。發獎與畫面數字都用這份 */
export function academyFestivalAffinityGains(
    snapshot: Readonly<AcademyStateSnapshot>, result: Readonly<AcademyFestivalContestResult>, affinityIds: readonly string[],
): { generalId: string; delta: number }[] {
    const bonds = snapshot.schoolMentorBond ?? {};
    return Array.from(new Set(affinityIds), (generalId) => {
        const now = bonds[generalId] ?? 0;
        return { generalId, delta: Math.max(now, Math.min(BOND_MAX, now + result.reward.affinityGain)) - now };
    });
}

/**
 * 發獎：學識點記入帳本（來源 festival），好感給 affinityIds（同團＋本局陪練，重複的只加一次），並記下名次。
 * 已領過回傳傳入的同一個物件。回傳新物件，不改傳入值。
 */
export function claimAcademyFestivalReward(
    snapshot: AcademyStateSnapshot, result: Readonly<AcademyFestivalContestResult>, affinityIds: readonly string[],
): AcademyStateSnapshot {
    if (snapshot.festivalContest?.rewardClaimed === true) return snapshot;
    const bonds = { ...(snapshot.schoolMentorBond ?? {}) };
    for (const { generalId, delta } of academyFestivalAffinityGains(snapshot, result, affinityIds)) {
        bonds[generalId] = (bonds[generalId] ?? 0) + delta;
    }
    return {
        ...snapshot,
        knowledgeLedger: earnSnapshotKnowledge(snapshot, 'festival', result.reward.knowledgePoints, { refId: 'festival', turn: snapshot.currentTurn }),
        academyPointsMigrated: true,
        schoolMentorBond: bonds,
        festivalContest: { rank: result.rank, rewardClaimed: true },
    };
}
