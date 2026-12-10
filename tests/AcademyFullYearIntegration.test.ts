/**
 * AcademyFullYearIntegration — 學府「一整年」純邏輯串接測試（yeartest，12/09）
 *
 * 串起：入學 → 36 回合（含出遊、療養、期中打斷點）→ 結業評級（academyRatingScore）
 * → 女神祈禱 computeGoddessPrayer → 夏訓（避暑講學，純邏輯）→ 結業因子寫回 applyAcademyGraduation。
 *
 * 只斷言各步資料互相銜接（快照欄位、評級、五維上限、防重領、舊存檔缺欄位）。
 * 引擎與模組之間接不起來的地方不在這裡修正，列在 PR 描述。
 * 測試側的膠水（例如夏訓收益套回五維）標註「測試膠水」，不代表引擎已接線。
 *
 * 純邏輯，不依賴 cc。Unity 對照：EditMode 測試裡跑一整局狀態機，再依序串接三段結算並檢查不變量。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    applyGoddessPrayerToSnapshot,
    computeGoddessPrayer,
    hasGoddessPrayerFor,
    readGoddessPrayerResults,
    type AcademyGoddessPrayerResult,
    type AcademyPrayerMentor,
} from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import {
    ACADEMY_GRADE_SCORE_MIN,
    academyGradeOf,
    academyRatingScore,
    applyAcademyGraduation,
    midtermMissRatingDeduction,
    type AcademyGrade,
} from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import {
    ACADEMY_SUMMER_CAMP_POLICIES,
    applySummerCampGain,
    canStartSummerCamp,
    isSummerCampComplete,
    readSummerCampState,
    recordSummerCampTurn,
    startSummerCamp,
    summerCampRequiredEnergy,
    summerCampRules,
    type AcademySummerCampPolicy,
    type AcademySummerCampState,
} from '../assets/scripts/core/systems/nurture/AcademySummerCamp';
import { normalizeOutingUsedSeasons, outingBlockReason, recuperateBlockReason } from '../assets/scripts/core/systems/nurture/AcademyOutingRecuperate';
import { ACADEMY_GROWTH_RULES, seasonIndexOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import { ACADEMY_TUNING, academyNegativeStatuses, createAcademySnapshot, resolveAcademyAction } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { stationAcademyCourses } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import { readSnapshotKnowledgeLedger, toSkillPointLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import {
    ACADEMY_STAT_CAP,
    ACADEMY_STAT_KEYS,
    ACADEMY_TOTAL_TURNS,
    AcademyControlMode,
    AcademyId,
    type AcademyActionPayload,
    type AcademyStateSnapshot,
    type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

const YEAR_SEEDS: readonly string[] = ['yeartest-01', 'yeartest-02'];
const YEAR_BOND_ARMS: readonly number[] = [0, 40];
const CHILD_ID = 'child-yeartest';
const CLAN_UUID = 'clan-yeartest';
const MENTOR_IDS: readonly string[] = ['xun-yu', 'guo-jia', 'chen-qun'];
const START_STATS: Readonly<Record<AcademyStatKey, number>> = { str: 120, lea: 110, int: 130, pol: 100, cha: 115 };
/** 能量低於此值且有負面狀態時才療養（測試用策略門檻） */
const RECUPERATE_BELOW_ENERGY = 40;
const MAX_STEPS = 600;
/** 夏訓測試膠水：每回合基礎收益（未接線，僅用來驗證結算與上限） */
const SUMMER_BASE_GAIN_PER_TURN = 5;
const SUMMER_POLICY: AcademySummerCampPolicy = 'BALANCED';

interface YearRun {
    seed: string;
    bond: number;
    /** 第 36 回合結業後的快照（尚未寫回武將） */
    snap: AcademyStateSnapshot;
    midtermSeen: number;
    trains: number;
    rests: number;
    outings: number;
    recuperates: number;
    /** 整年（36 回合）各維訓練次數與彩圈次數，由呼叫端自行計數（快照只存季內次數，見 PR 描述） */
    trainByStat: Record<AcademyStatKey, number>;
    ringByStat: Record<AcademyStatKey, number>;
    /** 結業時站位上的專長教官（供女神祈禱用） */
    mentors: AcademyPrayerMentor[];
}

/** 測試要走「引擎掛接未啟用」的舊路徑：把新入學預設的掛接欄位拿掉 */
function withoutEngineHooks(s: AcademyStateSnapshot): AcademyStateSnapshot {
    const copy = { ...s } as Record<string, unknown>;
    delete copy.injury;
    delete copy.yearTrainByStat;
    delete copy.yearRingByStat;
    return copy as unknown as AcademyStateSnapshot;
}

function enroll(seed: string, bond: number): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: CLAN_UUID, childId: CHILD_ID, academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { ...START_STATS }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = MENTOR_IDS.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: bond }));
    return withoutEngineHooks(assignYingchuanMentors(base, defs));
}

function viewForOuting(s: AcademyStateSnapshot): { outingUsedSeasons: number[]; negativeStatuses: string[] } {
    return { outingUsedSeasons: normalizeOutingUsedSeasons(s.outingUsedSeasons), negativeStatuses: academyNegativeStatuses(s) };
}

/** 專長教官數優先、加成次之（與 sim36 的 specialty 策略相同） */
function bestSpecialtyStat(s: AcademyStateSnapshot): AcademyStatKey {
    const station = stationAcademyCourses(s);
    const score = (k: AcademyStatKey): number => station[k].mentors.filter((m) => m.isSpecialty).length * 1000 + station[k].bonusPct;
    let best: AcademyStatKey = ACADEMY_STAT_KEYS[0];
    for (const key of ACADEMY_STAT_KEYS) {
        if (score(key) > score(best)) best = key;
    }
    return best;
}

function specialtyMentorsOf(s: AcademyStateSnapshot): AcademyPrayerMentor[] {
    const station = stationAcademyCourses(s);
    const seen = new Set<string>();
    const out: AcademyPrayerMentor[] = [];
    for (const key of ACADEMY_STAT_KEYS) {
        for (const m of station[key].mentors) {
            if (!m.isSpecialty || seen.has(m.id)) continue;
            seen.add(m.id);
            out.push({ id: m.id, bond: m.bond, specialty: key });
        }
    }
    return out;
}

/** 從入學跑到結業：開局先處理期中等打斷點，每季第一回合出遊一次，能量低且有負面狀態時療養 */
export function driveYear(seed: string, bond: number): YearRun {
    let s = enroll(seed, bond);
    const need = ACADEMY_GROWTH_RULES.energy.trainCost.max + ACADEMY_TUNING.midtermBalanceExtraEnergy;
    const run: YearRun = {
        seed, bond, snap: s, midtermSeen: 0, trains: 0, rests: 0, outings: 0, recuperates: 0,
        trainByStat: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 },
        ringByStat: { str: 0, lea: 0, int: 0, pol: 0, cha: 0 },
        mentors: [],
    };
    let steps = 0;
    for (; steps < MAX_STEPS && !s.graduated; steps++) {
        if (s.pendingInterrupt) {
            if (s.pendingInterrupt === 'MIDTERM') run.midtermSeen++;
            const option = s.interruptOptions[0];
            s = resolveAcademyAction(s, option === undefined
                ? { actionType: 'RESOLVE_INTERRUPT' }
                : { actionType: 'RESOLVE_INTERRUPT', selectedOptionId: option }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (YINGCHUAN_GIMMICK.blockingInteraction?.(s) && YINGCHUAN_GIMMICK.autoInteraction) {
            s = resolveAcademyAction(s, { actionType: 'GIMMICK_INTERACT', selectedOptionId: YINGCHUAN_GIMMICK.autoInteraction(s) }, YINGCHUAN_GIMMICK);
            continue;
        }
        const turnInSeason = (s.currentTurn - 1) % ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;
        if (s.energy < RECUPERATE_BELOW_ENERGY && recuperateBlockReason(viewForOuting(s)) === null) {
            s = resolveAcademyAction(s, { actionType: 'RECUPERATE' }, YINGCHUAN_GIMMICK);
            run.recuperates++;
            continue;
        }
        if (turnInSeason === 0 && outingBlockReason(viewForOuting(s), seasonIndexOf(s.currentTurn) + 1) === null) {
            s = resolveAcademyAction(s, { actionType: 'OUTING' }, YINGCHUAN_GIMMICK);
            run.outings++;
            continue;
        }
        if (s.energy < need) {
            s = resolveAcademyAction(s, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
            run.rests++;
            continue;
        }
        const target = bestSpecialtyStat(s);
        const action: AcademyActionPayload = { actionType: 'TRAIN', targetStat: target };
        s = resolveAcademyAction(s, action, YINGCHUAN_GIMMICK);
        run.trains++;
        run.trainByStat[target]++;
        if (s.lastTrainFx?.rainbow) run.ringByStat[target]++;
    }
    run.snap = s;
    run.mentors = specialtyMentorsOf(s);
    assert.isTrue(s.graduated, `${seed}/${bond} 未在 ${MAX_STEPS} 步內結業（步數 ${steps}）`);
    return run;
}

const runCache = new Map<string, YearRun>();
function allYearRuns(): YearRun[] {
    const out: YearRun[] = [];
    for (const bond of YEAR_BOND_ARMS) {
        for (const seed of YEAR_SEEDS) {
            const key = `${seed}|${bond}`;
            let run = runCache.get(key);
            if (!run) {
                run = driveYear(seed, bond);
                runCache.set(key, run);
            }
            out.push(run);
        }
    }
    return out;
}

function statsCopy(stats: Readonly<Record<AcademyStatKey, number>>): Record<AcademyStatKey, number> {
    return { str: stats.str, lea: stats.lea, int: stats.int, pol: stats.pol, cha: stats.cha };
}

function gradeFromScore(score: number): AcademyGrade {
    if (score >= ACADEMY_GRADE_SCORE_MIN.S) return 'S';
    if (score >= ACADEMY_GRADE_SCORE_MIN.A) return 'A';
    if (score >= ACADEMY_GRADE_SCORE_MIN.B) return 'B';
    return 'C';
}

/** 女神祈禱（測試膠水：引擎目前不呼叫，這裡直接用結業快照與整年計數） */
function prayerFor(run: YearRun, stats: Readonly<Record<AcademyStatKey, number>>, isFinalYear: boolean): AcademyGoddessPrayerResult | null {
    return computeGoddessPrayer({
        year: 1,
        isFinalYear,
        stats,
        trainCounts: run.trainByStat,
        ringCounts: run.ringByStat,
        mood: run.snap.mood,
        mentors: run.mentors,
        flawlessYear: false,
    });
}

/** 夏訓（測試膠水：引擎未接線）：選方針、連練全程，收益套回五維並夾在上限內 */
function summerCampFor(stats: Readonly<Record<AcademyStatKey, number>>, policy: AcademySummerCampPolicy): { state: AcademySummerCampState; stats: Record<AcademyStatKey, number> } {
    let state = startSummerCamp(policy);
    const next = statsCopy(stats);
    for (let guard = 0; guard < 50 && !isSummerCampComplete(state); guard++) {
        state = recordSummerCampTurn(state);
        for (const k of ACADEMY_STAT_KEYS) {
            next[k] = Math.min(ACADEMY_STAT_CAP, next[k] + applySummerCampGain(SUMMER_BASE_GAIN_PER_TURN, policy, k));
        }
    }
    return { state, stats: next };
}

/** 夏訓後快照（測試膠水）：五維與夏訓狀態寫入快照 */
function withSummer(snap: AcademyStateSnapshot, stats: Record<AcademyStatKey, number>, state: AcademySummerCampState): AcademyStateSnapshot {
    return { ...snap, stats: { ...stats }, summerCamp: state };
}

export function createAcademyFullYearIntegrationSuite(): TestSuite {
    const suite = new TestSuite('AcademyFullYearIntegration (學府一整年串接 yeartest)');

    suite.test('整年跑完：36 回合內結業，期中打斷點有處理，出遊與療養有發生', () => {
        const runs = allYearRuns();
        for (const r of runs) {
            assert.isTrue(r.snap.graduated, `${r.seed}/${r.bond} 未結業`);
            assert.equals(ACADEMY_TOTAL_TURNS, r.snap.currentTurn, `${r.seed}/${r.bond} 結業回合不是第 ${ACADEMY_TOTAL_TURNS} 回合`);
            assert.isTrue(r.midtermSeen >= 1, `${r.seed}/${r.bond} 沒有遇到期中打斷點`);
            assert.isTrue(r.trains > 0, `${r.seed}/${r.bond} 整年沒有任何訓練`);
        }
        const outings = runs.reduce((a, r) => a + r.outings, 0);
        assert.isTrue(outings >= 1, '整年所有局都沒有出遊');
    });

    suite.test('快照欄位銜接：結業快照的五維與訓練計數可直接餵給女神祈禱', () => {
        for (const r of allYearRuns()) {
            for (const k of ACADEMY_STAT_KEYS) {
                const v = r.snap.stats[k];
                assert.isTrue(typeof v === 'number' && v >= 0 && v <= ACADEMY_STAT_CAP, `${r.seed}/${r.bond} ${k}=${v} 不在 0～${ACADEMY_STAT_CAP}`);
            }
            const trainSum = ACADEMY_STAT_KEYS.reduce((a, k) => a + r.trainByStat[k], 0);
            assert.equals(r.trains, trainSum, `${r.seed}/${r.bond} 訓練計數加總與訓練次數不符`);
            const ringSum = ACADEMY_STAT_KEYS.reduce((a, k) => a + r.ringByStat[k], 0);
            assert.isTrue(ringSum <= r.trains, `${r.seed}/${r.bond} 彩圈次數多於訓練次數`);
            for (const m of r.mentors) {
                assert.isTrue(m.bond >= 0 && m.bond <= 100, `${r.seed}/${r.bond} 教官 ${m.id} 好感 ${m.bond} 超出 0～100`);
            }
        }
    });

    suite.test('結業評級用 academyRatingScore：評級與分數門檻一致，分數在滿分內', () => {
        assert.isTrue(ACADEMY_GRADE_SCORE_MIN.S > ACADEMY_GRADE_SCORE_MIN.A && ACADEMY_GRADE_SCORE_MIN.A > ACADEMY_GRADE_SCORE_MIN.B, '評級門檻順序錯誤');
        for (const r of allYearRuns()) {
            const score = academyRatingScore(r.snap.stats);
            assert.isTrue(score >= 0 && score <= 875, `${r.seed}/${r.bond} 評級分數 ${score} 超出 0～875`);
            assert.equals(gradeFromScore(score), academyGradeOf(r.snap.stats), `${r.seed}/${r.bond} 評級與 academyRatingScore 門檻不一致`);
        }
    });

    suite.test('女神祈禱接在結業後：五維不超過 500、只增不減、同學年不重領、最後一學年也演（12/09 使用者裁定）', () => {
        for (const r of allYearRuns()) {
            const prayer = prayerFor(r, r.snap.stats, false);
            assert.isTrue(prayer !== null, `${r.seed}/${r.bond} 非最後一學年卻沒有祈禱結果`);
            const p = prayer!;
            assert.isTrue(ACADEMY_STAT_KEYS.includes(p.mainStat), `${r.seed}/${r.bond} 主祈願維度不合法`);
            for (const k of ACADEMY_STAT_KEYS) {
                const row = p.perStat[k];
                assert.isTrue(row.after <= ACADEMY_STAT_CAP, `${r.seed}/${r.bond} ${k} 祈禱後 ${row.after} 超過上限`);
                assert.isTrue(row.after >= row.before, `${r.seed}/${r.bond} ${k} 祈禱後下降`);
            }
            const after = applyGoddessPrayerToSnapshot(r.snap, p);
            for (const k of ACADEMY_STAT_KEYS) {
                assert.isTrue(after.stats[k] <= ACADEMY_STAT_CAP, `${r.seed}/${r.bond} 寫回後 ${k} 超過上限`);
                assert.isTrue(after.stats[k] >= r.snap.stats[k], `${r.seed}/${r.bond} 寫回後 ${k} 低於結業值`);
            }
            assert.isTrue(hasGoddessPrayerFor(after, 1), `${r.seed}/${r.bond} 寫回後找不到本學年祈禱紀錄`);
            assert.equals(1, readGoddessPrayerResults(after).length, `${r.seed}/${r.bond} 祈禱紀錄筆數不對`);
            const again = applyGoddessPrayerToSnapshot(after, p);
            assert.isTrue(again === after, `${r.seed}/${r.bond} 同學年重領沒有被擋下`);
            const before = toSkillPointLedger(readSnapshotKnowledgeLedger(r.snap)).balance;
            const gained = toSkillPointLedger(readSnapshotKnowledgeLedger(after)).balance - before;
            assert.equals(p.overflowPoints > 0 ? p.overflowPoints : 0, gained, `${r.seed}/${r.bond} 溢出學識點入帳與結算不符`);
            assert.isTrue(prayerFor(r, r.snap.stats, true) !== null, `${r.seed}/${r.bond} 最後一學年沒有演祈禱`);
        }
    });

    suite.test('夏訓接在祈禱後：連練回合數走完、收益夾在上限內、狀態可讀回', () => {
        const policy: AcademySummerCampPolicy = SUMMER_POLICY;
        assert.isTrue(ACADEMY_SUMMER_CAMP_POLICIES.indexOf(policy) >= 0, `方針 ${policy} 不在清單內`);
        for (const r of allYearRuns()) {
            const p = prayerFor(r, r.snap.stats, false)!;
            const afterPrayer = applyGoddessPrayerToSnapshot(r.snap, p);
            const energyCheck = canStartSummerCamp(afterPrayer.energy);
            assert.equals(summerCampRequiredEnergy(), energyCheck.requiredEnergy, '夏訓所需精力與規則不符');
            assert.equals(afterPrayer.energy >= energyCheck.requiredEnergy, energyCheck.ok, `${r.seed}/${r.bond} 夏訓精力判定不一致`);
            const summer = summerCampFor(afterPrayer.stats, policy);
            assert.equals(summerCampRules().turns, summer.state.turnsDone, `${r.seed}/${r.bond} 夏訓回合數未走完`);
            assert.isTrue(isSummerCampComplete(summer.state), `${r.seed}/${r.bond} 夏訓未完成`);
            for (const k of ACADEMY_STAT_KEYS) {
                assert.isTrue(summer.stats[k] <= ACADEMY_STAT_CAP, `${r.seed}/${r.bond} 夏訓後 ${k} 超過上限`);
                assert.isTrue(summer.stats[k] >= afterPrayer.stats[k], `${r.seed}/${r.bond} 夏訓後 ${k} 下降`);
            }
            const readBack = readSummerCampState(JSON.parse(JSON.stringify(summer.state)));
            assert.equals(JSON.stringify(summer.state), JSON.stringify(readBack), `${r.seed}/${r.bond} 夏訓狀態讀回不一致`);
        }
    });

    suite.test('結業因子寫回：武將五維等於寫回前快照，評級與寫回時五維一致', () => {
        for (const r of allYearRuns()) {
            const p = prayerFor(r, r.snap.stats, false)!;
            const afterPrayer = applyGoddessPrayerToSnapshot(r.snap, p);
            const summer = summerCampFor(afterPrayer.stats, SUMMER_POLICY);
            const finalSnap = withSummer(afterPrayer, summer.stats, summer.state);
            const general = { id: CHILD_ID, name: '少主', str: 0, lea: 0, int: 0, pol: 0, cha: 0 } as unknown as GeneralConfig;
            const result = applyAcademyGraduation(general, finalSnap);
            for (const k of ACADEMY_STAT_KEYS) {
                assert.equals(finalSnap.stats[k], (result.general as unknown as Record<AcademyStatKey, number>)[k], `${r.seed}/${r.bond} 寫回武將 ${k} 與快照不符`);
            }
            assert.equals(academyGradeOf(finalSnap.stats, midtermMissRatingDeduction(finalSnap.midtermMissed)), result.grade, `${r.seed}/${r.bond} 寫回評級與寫回時五維（含期中扣分）不一致`);
            assert.isTrue(Array.isArray(result.graduationFactors), `${r.seed}/${r.bond} 結業因子不是陣列`);
        }
    });

    suite.test('舊存檔缺新欄位不報錯：無祈禱、無夏訓、無學識點帳本、無因子的快照仍可走完三段', () => {
        for (const r of allYearRuns()) {
            const legacy = { ...r.snap } as Record<string, unknown>;
            for (const field of ['goddessPrayer', 'summerCamp', 'academyPoints', 'graduatedFactors', 'mood', 'outingUsedSeasons', 'negativeStatuses', 'lastOutingEvent', 'academyFatigue', 'seasonTrainByStat']) {
                delete legacy[field];
            }
            const old = legacy as unknown as AcademyStateSnapshot;
            assert.equals(0, readGoddessPrayerResults(old).length, `${r.seed}/${r.bond} 舊存檔祈禱紀錄應為空`);
            assert.isTrue(readSummerCampState(old.summerCamp) === null, `${r.seed}/${r.bond} 舊存檔夏訓應視為沒有`);
            // 舊存檔沒有 mood，祈禱改用設定表初始心情
            const p = computeGoddessPrayer({ year: 1, isFinalYear: false, stats: old.stats, trainCounts: r.trainByStat, ringCounts: r.ringByStat, mentors: r.mentors });
            assert.isTrue(p !== null, `${r.seed}/${r.bond} 舊存檔祈禱結算失敗`);
            const prayed = applyGoddessPrayerToSnapshot(old, p!);
            assert.equals(1, readGoddessPrayerResults(prayed).length, `${r.seed}/${r.bond} 舊存檔寫回祈禱紀錄失敗`);
            const general = { id: CHILD_ID, name: '少主' } as unknown as GeneralConfig;
            const result = applyAcademyGraduation(general, prayed);
            assert.isTrue(result.grade === 'S' || result.grade === 'A' || result.grade === 'B' || result.grade === 'C', `${r.seed}/${r.bond} 舊存檔評級異常`);
            assert.isTrue(Array.isArray(result.graduationFactors), `${r.seed}/${r.bond} 舊存檔因子結果異常`);
        }
    });

    return suite;
}
