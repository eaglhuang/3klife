/**
 * AcademyFullYearIntegration3 — 學府「一整年」串接測試第三批（yeartest3，12/10）
 *
 * 接在 yeartest／yeartest2 之後，改用 origin/master 最新的引擎掛接（#3744）與結業結算入口（#3741）：
 * 建快照（帶 yearTrainByStat、injury）→ 引擎跑 36 回合（學年末先祈禱、再重置累計）
 * → settleAcademyGraduation（祈禱 → 評級 → 師恩 → 因子）→ 結業快照 graduated。
 *
 * 只斷言各步資料互相銜接；接不起來的地方不在這裡修，列在 PR 描述。
 * 純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { ACADEMY_GROWTH_RULES, seasonIndexOf } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import {
    ACADEMY_SETTLE_ORDER, settleAcademyGraduation, type AcademyGraduationSettleInput, type AcademyGraduationSettleResult,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationSettle';
import { academyGradeOf, academyRatingScore, midtermMissRatingDeduction } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { hasGoddessPrayerFor, readGoddessPrayerResults, type AcademyPrayerMentor } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { computeMentorGratitude, readMentorGratitude } from '../assets/scripts/core/systems/nurture/AcademyMentorGratitude';
import { createInjury, isInjured, readAcademyInjury } from '../assets/scripts/core/systems/nurture/AcademyInjury';
import { DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyFactorInheritance';
import { normalizeOutingUsedSeasons, outingBlockReason, recuperateBlockReason } from '../assets/scripts/core/systems/nurture/AcademyOutingRecuperate';
import { stationAcademyCourses } from '../assets/scripts/core/systems/nurture/AcademyCourseStation';
import {
    ACADEMY_TUNING, academyNegativeStatuses, createAcademySnapshot, resolveAcademyAction,
} from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { YINGCHUAN_GIMMICK, YINGCHUAN_MENTOR_CATALOG, assignYingchuanMentors } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';
import {
    ACADEMY_STAT_CAP, ACADEMY_STAT_KEYS, ACADEMY_TOTAL_TURNS, ACADEMY_YEARS, AcademyControlMode, AcademyId,
    type AcademyActionPayload, type AcademyStateSnapshot, type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';

const SEED = 'yeartest3-01';
const CHILD_ID = 'child-yeartest3';
const CLAN_UUID = 'clan-yeartest3';
const MENTOR_IDS: readonly string[] = ['xun-yu', 'guo-jia', 'chen-qun'];
const START_STATS: Readonly<Record<AcademyStatKey, number>> = { str: 120, lea: 110, int: 130, pol: 100, cha: 115 };
const RECUPERATE_BELOW_ENERGY = 40;
const MAX_STEPS = 600;
const BOND = 40;
const MIDTERM_DEDUCTION = 20;
const LEGACY_FIELDS: readonly string[] = ['yearTrainByStat', 'yearRingByStat', 'injury', 'mentorGratitude', 'midtermMissed', 'goddessPrayer'];

interface EngineRun {
    snap: AcademyStateSnapshot;
    trains: number;
    outings: number;
    mentors: AcademyPrayerMentor[];
}

function zeroCounts(): Record<AcademyStatKey, number> {
    return { str: 0, lea: 0, int: 0, pol: 0, cha: 0 };
}

function enroll(seed: string, bond: number, withYearFields: boolean): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: seed, clanUuid: CLAN_UUID, childId: CHILD_ID, academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { ...START_STATS }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const defs = MENTOR_IDS.map((id) => ({ ...YINGCHUAN_MENTOR_CATALOG.find((m) => m.generalId === id)!, initialBond: bond }));
    const assigned = assignYingchuanMentors(base, defs);
    if (!withYearFields) {
        // 新快照（#3757）已預設帶 injury／yearTrainByStat／yearRingByStat；這裡刻意還原成舊存檔缺欄形狀
        const legacy = { ...assigned } as unknown as Record<string, unknown>;
        delete legacy.yearTrainByStat;
        delete legacy.yearRingByStat;
        delete legacy.injury;
        return legacy as unknown as AcademyStateSnapshot;
    }
    return { ...assigned, yearTrainByStat: zeroCounts(), yearRingByStat: zeroCounts(), injury: createInjury() };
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

function bestSpecialtyStat(s: AcademyStateSnapshot): AcademyStatKey {
    const station = stationAcademyCourses(s);
    const score = (k: AcademyStatKey): number => station[k].mentors.filter((m) => m.isSpecialty).length * 1000 + station[k].bonusPct;
    let best: AcademyStatKey = ACADEMY_STAT_KEYS[0];
    for (const key of ACADEMY_STAT_KEYS) {
        if (score(key) > score(best)) best = key;
    }
    return best;
}

/** 測試膠水：只用引擎公開的 resolveAcademyAction 跑完 36 回合；策略同 yeartest（期中打斷點選第一項、低精力療養、每季第一回合出遊） */
function driveEngine(seed: string, bond: number, withYearFields: boolean): EngineRun {
    let s = enroll(seed, bond, withYearFields);
    const need = ACADEMY_GROWTH_RULES.energy.trainCost.max + ACADEMY_TUNING.midtermBalanceExtraEnergy;
    const mentors = specialtyMentorsOf(s);
    let trains = 0;
    let outings = 0;
    for (let steps = 0; steps < MAX_STEPS && !s.graduated; steps++) {
        if (s.pendingInterrupt) {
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
        const view = { outingUsedSeasons: normalizeOutingUsedSeasons(s.outingUsedSeasons), negativeStatuses: academyNegativeStatuses(s) };
        const turnInSeason = (s.currentTurn - 1) % ACADEMY_GROWTH_RULES.seasonEvent.turnsPerSeason;
        if (s.energy < RECUPERATE_BELOW_ENERGY && recuperateBlockReason(view) === null) {
            s = resolveAcademyAction(s, { actionType: 'RECUPERATE' }, YINGCHUAN_GIMMICK);
            continue;
        }
        if (turnInSeason === 0 && outingBlockReason(view, seasonIndexOf(s.currentTurn) + 1) === null) {
            s = resolveAcademyAction(s, { actionType: 'OUTING' }, YINGCHUAN_GIMMICK);
            outings++;
            continue;
        }
        if (s.energy < need) {
            s = resolveAcademyAction(s, { actionType: 'REST' }, YINGCHUAN_GIMMICK);
            continue;
        }
        const action: AcademyActionPayload = { actionType: 'TRAIN', targetStat: bestSpecialtyStat(s) };
        s = resolveAcademyAction(s, action, YINGCHUAN_GIMMICK);
        trains++;
    }
    assert.isTrue(s.graduated, `${seed}/${bond}/${withYearFields} 未在 ${MAX_STEPS} 步內結業`);
    return { snap: s, trains, outings, mentors };
}

let cachedTallied: EngineRun | null = null;
let cachedLegacy: EngineRun | null = null;
function talliedRun(): EngineRun {
    if (!cachedTallied) cachedTallied = driveEngine(SEED, BOND, true);
    return cachedTallied;
}
function legacyRun(): EngineRun {
    if (!cachedLegacy) cachedLegacy = driveEngine(SEED, BOND, false);
    return cachedLegacy;
}

function generalFor(snap: AcademyStateSnapshot): GeneralConfig {
    return { id: snap.childId ?? CHILD_ID, name: '少主', str: 0, lea: 0, int: 0, pol: 0, cha: 0 } as unknown as GeneralConfig;
}

function settleInput(run: EngineRun, extra: Partial<AcademyGraduationSettleInput> = {}): AcademyGraduationSettleInput {
    return { year: ACADEMY_YEARS, prayerMentors: run.mentors, isFinalYear: true, ...extra };
}

function settle(run: EngineRun, snap: AcademyStateSnapshot, extra: Partial<AcademyGraduationSettleInput> = {}): AcademyGraduationSettleResult {
    return settleAcademyGraduation(generalFor(snap), snap, settleInput(run, extra));
}

function statsOf(stats: Readonly<Record<AcademyStatKey, number>>): string {
    return JSON.stringify(ACADEMY_STAT_KEYS.map((k) => stats[k]));
}

export function createAcademyFullYearIntegration3Suite(): TestSuite {
    const suite = new TestSuite('AcademyFullYearIntegration3 (學府一整年串接第三批 yeartest3)');

    suite.test('引擎跑完 36 回合：結業、回合數正確、有出遊與訓練，帶 injury 的快照全程保留受傷欄位', () => {
        const run = talliedRun();
        assert.isTrue(run.snap.graduated, '應已結業');
        assert.equals(ACADEMY_TOTAL_TURNS, run.snap.currentTurn, '結業回合應為第 36 回合');
        assert.isTrue(run.trains > 0, '整年應有訓練');
        assert.isTrue(run.outings >= 1, '整年應有出遊');
        assert.isTrue(run.snap.injury !== undefined, '帶 injury 的快照結業後欄位仍在');
        assert.isTrue(typeof readAcademyInjury(run.snap.injury!).turnsLeft === 'number', '受傷欄位可被讀取');
        for (const k of ACADEMY_STAT_KEYS) {
            assert.isTrue(run.snap.stats[k] <= ACADEMY_STAT_CAP, `${k} 超過五維上限`);
        }
    });

    suite.test('引擎學年末祈禱：第 1、2 學年各祈禱一次並寫進快照，末學年後年度累計已重置為零', () => {
        const run = talliedRun();
        for (let year = 1; year <= ACADEMY_YEARS; year++) {
            assert.isTrue(hasGoddessPrayerFor(run.snap, year), `第 ${year} 學年沒有祈禱紀錄（每年都要演）`);
        }
        assert.equals(ACADEMY_YEARS, readGoddessPrayerResults(run.snap).length, '祈禱紀錄應恰為 2 筆（不重領）');
        const prayerLog = run.snap.chronicles.filter((c) => c.kind === 'GODDESS_PRAYER');
        assert.equals(ACADEMY_YEARS, prayerLog.length, '年鑑應記 2 次女神祈禱');
        for (const k of ACADEMY_STAT_KEYS) {
            assert.equals(0, run.snap.yearTrainByStat?.[k] ?? 0, `${k} 結業後年度訓練累計應已重置`);
            assert.equals(0, run.snap.yearRingByStat?.[k] ?? 0, `${k} 結業後年度彩圈累計應已重置`);
        }
    });

    suite.test('結業結算步驟順序為祈禱→評級→師恩→因子，編號 1 到 4，與 ACADEMY_SETTLE_ORDER 一致', () => {
        const run = talliedRun();
        const result = settle(run, run.snap);
        assert.equals(JSON.stringify(['prayer', 'rating', 'mentor', 'factors']), JSON.stringify(ACADEMY_SETTLE_ORDER), '固定順序常數不符');
        assert.equals(JSON.stringify(ACADEMY_SETTLE_ORDER), JSON.stringify(result.steps.map((s) => s.id)), 'steps 順序不符');
        assert.equals(JSON.stringify([1, 2, 3, 4]), JSON.stringify(result.steps.map((s) => s.order)), 'order 編號不是 1～4');
        assert.equals(JSON.stringify(ACADEMY_SETTLE_ORDER), JSON.stringify(result.order), 'result.order 應回傳固定順序');
    });

    suite.test('結業評級用祈禱後五維：引擎已先祈禱，結算不重領、五維不重加，評級吃的是同一組五維', () => {
        const run = talliedRun();
        const result = settle(run, run.snap);
        assert.isFalse(result.prayer.applied, '引擎已在第 36 回合祈禱，結算不應再次套用');
        const rec = result.prayer.result;
        assert.isTrue(rec !== null, '應回傳快照已記錄的祈禱結果');
        assert.equals(rec!.perStat.str.before, result.prayer.statsBefore.str, '結算前五維讀祈禱記錄的祈禱前值（審查中 1）');
        assert.equals(statsOf(run.snap.stats), statsOf(result.prayer.statsAfter), '結算後五維為引擎已入帳的五維，不重領');
        const deduction = midtermMissRatingDeduction(run.snap.midtermMissed);
        assert.equals(academyRatingScore(result.prayer.statsAfter, deduction), result.rating.score, '評分必須用祈禱後五維');
        assert.equals(academyGradeOf(result.prayer.statsAfter, deduction), result.rating.grade, '評級必須用祈禱後五維');
        assert.equals(statsOf(result.prayer.statsAfter), statsOf(result.snapshot.stats), '存檔快照五維應與評級用的五維一致');
    });

    suite.test('期中未達標扣 20：扣分固定為設定值、不低於 0、扣分說明只在有扣時出現、扣分不改五維', () => {
        const run = talliedRun();
        assert.equals(MIDTERM_DEDUCTION, ACADEMY_GROWTH_RULES.rating.midtermMissDeduction, '期中未達標扣分設定應為 20');
        const ok = settle(run, { ...run.snap, midtermMissed: false });
        const miss = settle(run, { ...run.snap, midtermMissed: true });
        assert.equals(0, ok.rating.deduction, '達標不扣');
        assert.equals(MIDTERM_DEDUCTION, miss.rating.deduction, '未達標扣 20');
        assert.isTrue(ok.rating.penaltyNote === null, '沒扣時不應有扣分說明');
        assert.isTrue(miss.rating.penaltyNote !== null && miss.rating.penaltyNote.args[0] === String(MIDTERM_DEDUCTION), '扣分說明應帶 20');
        assert.equals(Math.max(0, ok.rating.score - MIDTERM_DEDUCTION), miss.rating.score, '未達標評分應少 20（不低於 0）');
        assert.equals(statsOf(ok.snapshot.stats), statsOf(miss.snapshot.stats), '扣分只影響評級，不改五維');
        assert.isTrue(miss.rating.score >= 0, '評分不得為負');
    });

    suite.test('同學年重進不重領：結算過的快照再結算一次，不再祈禱、五維與祈禱紀錄筆數不變', () => {
        const run = talliedRun();
        const first = settle(run, run.snap);
        const again = settle(run, first.snapshot);
        assert.isFalse(again.prayer.applied, '重進不應再套用祈禱');
        assert.equals(statsOf(first.snapshot.stats), statsOf(again.snapshot.stats), '重進五維不應再加');
        assert.equals(ACADEMY_YEARS, readGoddessPrayerResults(again.snapshot).length, '重進祈禱紀錄不應重複');
        assert.equals(first.rating.grade, again.rating.grade, '重進評級應一致');
        assert.equals(first.rating.score, again.rating.score, '重進評分應一致');
    });

    suite.test('師恩三種來源：有傳入羈絆為 computed、沿用快照為 kept、都沒有為 none 且 0 級', () => {
        const run = talliedRun();
        const bonds: Record<string, number> = { 'xun-yu': 100, 'guo-jia': 60 };
        const computed = settle(run, run.snap, { mentorBonds: bonds });
        assert.equals('computed', computed.mentor.source, '傳入羈絆應重算');
        assert.equals(JSON.stringify(computeMentorGratitude(bonds)), JSON.stringify(computed.mentor.state), '師恩應與純計算一致');
        const kept = settle(run, { ...run.snap, mentorGratitude: computed.mentor.state });
        assert.equals('kept', kept.mentor.source, '快照已有師恩應沿用');
        assert.equals(computed.mentor.state.level, readMentorGratitude(kept.snapshot.mentorGratitude)!.level, '沿用後等級一致');
        const none = settle(run, { ...run.snap, mentorGratitude: undefined });
        assert.equals('none', none.mentor.source, '都沒有應為 none');
        assert.equals(0, none.mentor.state.level, '沒有資料為 0 級');
    });

    suite.test('舊存檔缺欄位不啟動：引擎不累計、不受傷、不祈禱，結算仍可跑完且不報錯', () => {
        const run = legacyRun();
        for (const f of LEGACY_FIELDS) {
            if (f === 'goddessPrayer' || f === 'mentorGratitude' || f === 'midtermMissed') continue;
            assert.isTrue((run.snap as unknown as Record<string, unknown>)[f] === undefined, `舊存檔不應有 ${f}`);
        }
        assert.isFalse(run.snap.injury !== undefined && isInjured(readAcademyInjury(run.snap.injury)), '舊存檔不應受傷');
        assert.equals(0, run.snap.chronicles.filter((c) => c.kind === 'GODDESS_PRAYER').length, '引擎不應在舊存檔上祈禱');
        assert.isTrue(run.trains > 0, '舊存檔整年仍應有訓練');
        const result = settle(run, run.snap);
        assert.isTrue(result.prayer.applied, '舊存檔沒有祈禱紀錄，結算時應祈禱一次');
        assert.equals(1, readGoddessPrayerResults(result.snapshot).length, '結算後祈禱紀錄為 1 筆');
        assert.equals(midtermMissRatingDeduction(run.snap.midtermMissed), result.rating.deduction, '扣分與快照期中旗標一致');
        assert.isTrue(result.rating.grade === 'S' || result.rating.grade === 'A' || result.rating.grade === 'B' || result.rating.grade === 'C', '評級異常');
    });

    suite.test('結算寫回：存檔快照 graduated=true、五維與結業武將一致、JSON 來回後內容不變', () => {
        const run = talliedRun();
        const result = settle(run, run.snap);
        assert.isTrue(result.snapshot.graduated === true, '結算後快照應為 graduated');
        for (const k of ACADEMY_STAT_KEYS) {
            assert.equals(result.snapshot.stats[k], (result.general as unknown as Record<AcademyStatKey, number>)[k], `${k} 寫回武將應等於快照`);
        }
        const roundTrip = JSON.parse(JSON.stringify(result.snapshot)) as AcademyStateSnapshot;
        assert.equals(JSON.stringify(result.snapshot), JSON.stringify(roundTrip), '存檔 JSON 來回應一致');
        assert.equals(generalFor(run.snap).id, result.general.id, '武將 id 不變');
    });

    suite.test('結算不改輸入：傳入的武將與快照在結算前後 JSON 完全相同', () => {
        const run = talliedRun();
        const general = generalFor(run.snap);
        const before = JSON.stringify(run.snap) + JSON.stringify(general);
        settleAcademyGraduation(general, run.snap, settleInput(run, { mentorBonds: { 'xun-yu': 80 } }));
        assert.equals(before, JSON.stringify(run.snap) + JSON.stringify(general), '輸入不得被改動');
    });

    suite.test('因子傳承可選：給父母來源時回傳傳承結果、格數不超上限、同輸入同結果；未給來源則為 null', () => {
        const run = talliedRun();
        const none = settle(run, run.snap);
        assert.isTrue(none.factors.inherited === null, '沒給 inheritance 應為 null');
        const sources = [{ sourceId: 'parent-a', factors: [] }];
        const a = settle(run, run.snap, { inheritance: { rootSeedHex: 'yeartest3-root', sources } });
        const b = settle(run, run.snap, { inheritance: { rootSeedHex: 'yeartest3-root', sources } });
        assert.isTrue(a.factors.inherited !== null, '給了來源應有傳承結果');
        assert.equals(JSON.stringify(a.factors.inherited), JSON.stringify(b.factors.inherited), '同輸入應同結果');
        assert.isTrue(a.factors.inherited!.granted.length <= DEFAULT_ACADEMY_FACTOR_INHERITANCE_CONFIG.factorSlotCap, '傳承格數超過上限');
    });

    return suite;
}
