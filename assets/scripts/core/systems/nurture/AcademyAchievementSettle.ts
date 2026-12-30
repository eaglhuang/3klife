// @spec-source → 學府成就（PROG-2-11775 純函式）接線：結業時判定並寫進共用收藏框架（COL）；PROG-2-11817
/**
 * AcademyAchievementSettle — 結業時的學府成就判定（純邏輯，不依賴 cc）。
 *
 * 學修紀錄在結業後會被清掉，跨局累計與已解鎖成就改存到收藏框架的兩個全域分類：
 * - academy.achievements：條目＝成就 id，解鎖＝已拿到。
 * - academy.progress：累計用條目 grad.<學府>（結業過）、s.<學府>（拿過 S）、count.<N>（累計結業到第 N 次）。
 * 讀寫都經 AcademyAchievementStorePort，核心不碰 API。
 */
import { ACADEMY_ACHIEVEMENT_CONFIG, findNewlyUnlockedAcademyAchievements, type AcademyAchievementRecord } from './AcademyAchievements';
import { getAcademyEventChains } from './AcademyEventChain';
import type { AcademyGrade } from './AcademyGraduation';
import { AcademyId, chronicleKindOf, type AcademyStateSnapshot } from './AcademyTypes';
import type { CollectionDefV1 } from '../../../shared/collection/CollectionRules';

export const ACADEMY_ACHIEVEMENT_COLLECTION_ID = 'academy.achievements';
export const ACADEMY_PROGRESS_COLLECTION_ID = 'academy.progress';
/** 累計結業次數條目的上限（count.1～count.N） */
export const ACADEMY_PROGRESS_MAX_COUNT = 50;

export interface AcademyAchievementStorePort {
    /** 目前已解鎖的條目 id */
    unlocked(collectionId: string): Promise<readonly string[]>;
    /** 解鎖一個條目（重複解鎖由收藏框架保證冪等） */
    unlock(collectionId: string, entryId: string): Promise<void>;
}

/** 兩個全域分類的定義，掛到收藏設定上 collection.unlock 才查得到條目 */
export function buildAcademyAchievementCollectionDefs(): CollectionDefV1[] {
    const schools = Object.values(AcademyId) as string[];
    const progress: string[] = [];
    for (const id of schools) progress.push(`grad.${id}`, `s.${id}`);
    for (let n = 1; n <= ACADEMY_PROGRESS_MAX_COUNT; n++) progress.push(`count.${n}`);
    return [
        { collectionId: ACADEMY_ACHIEVEMENT_COLLECTION_ID, scope: 'global', entries: ACADEMY_ACHIEVEMENT_CONFIG.achievements.map((a) => ({ entryId: a.id, rarity: 'common' as const })), tiers: [] },
        { collectionId: ACADEMY_PROGRESS_COLLECTION_ID, scope: 'global', entries: progress.map((entryId) => ({ entryId, rarity: 'common' as const })), tiers: [] },
    ];
}

/** 這次結業的快照 → 成就判定用的單次欄位（累計欄位另算） */
export function academyAchievementFacts(snapshot: Readonly<AcademyStateSnapshot>): Pick<AcademyAchievementRecord, 'academyId' | 'midtermPerfect' | 'flawlessYear' | 'colorCircleLinks' | 'mentorBondMax'> {
    const bonds = Object.values(snapshot.courseResidentBonds ?? {}).filter((v) => typeof v === 'number' && Number.isFinite(v));
    return {
        academyId: snapshot.academyId,
        midtermPerfect: snapshot.midtermMissed !== true,
        flawlessYear: !snapshot.chronicles.some((c) => chronicleKindOf(c) === 'TRAIN_FAILED'),
        colorCircleLinks: snapshot.rainbowTotalCount ?? 0,
        mentorBondMax: bonds.length > 0 ? Math.max(...bonds) : 0,
    };
}

/**
 * 本局執行期計數：從結業快照取得目前存檔裡有的部分。
 * - chainCompletedCount：整條季事件連鎖的鏈段全數觸發才算 1 條（讀 eventChainTriggered）。
 * - 勁敵勝場、食堂季數：由流程在對應動作時寫進快照（rivalWinTurns、canteenSeasonsEaten）。
 * - 頓悟、賭一把大勝、校訓：快照已有欄位（缺值＝0，舊存檔相容），功能接線時由功能累加。
 * - 家學層級：houseLevel 參數（結業後武將身上的層級）；詞條：affixIdsSeen（詞條功能接線時寫入）。
 * - 彩圈（colorCircleLinks）不是 runCounter，由 academyAchievementFacts 讀 rainbowTotalCount 另行傳入。
 */
export function academyRunCountersOf(
    snapshot: Readonly<AcademyStateSnapshot>,
    /** 家學層級在武將身上、不在快照：結業時由呼叫端算好傳入（缺省 0） */
    houseLevel = 0,
): NonNullable<AcademyAchievementRecord['runCounters']> {
    const done = new Set((snapshot.eventChainTriggered ?? []).map((t) => t.segmentId));
    const chainCompletedCount = getAcademyEventChains()
        .filter((chain) => chain.segments.length > 0 && chain.segments.every((seg) => done.has(seg.id))).length;
    const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);
    const listLen = (v: unknown): number => (Array.isArray(v) ? new Set(v).size : 0);
    return {
        chainCompletedCount,
        rivalWinCount: listLen(snapshot.rivalWinTurns),
        rivalMeetCount: Object.values(snapshot.rivalRecords ?? {}).reduce((sum, r) => sum + count(r?.meetCount), 0),
        canteenSeasonCount: listLen(snapshot.canteenSeasonsEaten),
        breakthroughCount: count(snapshot.breakthroughCount),
        gambleBigWinCount: count(snapshot.gambleBigWinCount),
        termThemeCount: listLen(snapshot.termThemeIds),
        houseLearningLevel: count(houseLevel),
        affixCollectCount: listLen(snapshot.affixIdsSeen),
    };
}

/**
 * 結業判定：先把這次結業記進累計，再判定新解鎖的成就並寫入，回傳新解鎖的成就 id（依設定檔順序）。
 * 任何一步寫入失敗就丟錯由呼叫端接住（成就不拖垮結業流程）；已寫入的條目下次結業會重算，不會遺失。
 * @param runCounters 本局執行期計數（頓悟、賭一把、校訓、食堂、勁敵、連鎖）；缺省視為全 0，
 *   呼叫端在結業前從各判定函式的輸出累加後傳入，否則只有 runCounter 型成就會永遠拿不到。
 */
export async function settleAcademyAchievements(
    snapshot: Readonly<AcademyStateSnapshot>,
    grade: AcademyGrade,
    port: AcademyAchievementStorePort,
    runCounters?: AcademyAchievementRecord['runCounters'],
): Promise<string[]> {
    const facts = academyAchievementFacts(snapshot);
    const progress = [...await port.unlocked(ACADEMY_PROGRESS_COLLECTION_ID)];
    const add = async (entryId: string): Promise<void> => {
        if (progress.indexOf(entryId) >= 0) return;
        await port.unlock(ACADEMY_PROGRESS_COLLECTION_ID, entryId);
        progress.push(entryId);
    };
    const count = progress.filter((e) => e.startsWith('count.')).length + 1;
    await add(`grad.${facts.academyId}`);
    if (grade === 'S') await add(`s.${facts.academyId}`);
    if (count <= ACADEMY_PROGRESS_MAX_COUNT) await add(`count.${count}`);
    const record: AcademyAchievementRecord = {
        ...facts,
        grade,
        graduatedSchoolIds: progress.filter((e) => e.startsWith('grad.')).map((e) => e.slice(5)),
        sGradeSchoolIds: progress.filter((e) => e.startsWith('s.')).map((e) => e.slice(2)),
        totalGraduations: progress.filter((e) => e.startsWith('count.')).length,
        ...(runCounters ? { runCounters } : {}),
    };
    const have = await port.unlocked(ACADEMY_ACHIEVEMENT_COLLECTION_ID);
    const fresh = findNewlyUnlockedAcademyAchievements(record, have);
    for (const id of fresh) await port.unlock(ACADEMY_ACHIEVEMENT_COLLECTION_ID, id);
    return fresh;
}

/** 成就名稱：zh-TW／zh-CN／ja 有字，其他語系退回 zh-TW */
export function academyAchievementName(id: string, locale: string): string {
    const entry = ACADEMY_ACHIEVEMENT_CONFIG.achievements.find((a) => a.id === id);
    if (!entry) return id;
    const lang = locale === 'zh-CN' || locale === 'ja' ? locale : 'zh-TW';
    return entry.name[lang] ?? entry.name['zh-TW'];
}
