/**
 * AcademyPrayerBoundary.test.ts — 女神祈禱邊界測試（#4147）：
 * 祈禱先於評級、同一學年不重複、跨學年各一次、舊存檔缺欄位相容、
 * 祈禱與小成就／師恩／主祈願的疊加順序與上限、門檻數值的邊界。
 * 規格：docs/遊戲規格文件/系統規格書/學府女神祈禱年度過渡爆發規格書.md（doc_spec_1607）第 2、3、6 節。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_GODDESS_PRAYER_CONFIG as CFG,
    applyGoddessPrayerToSnapshot,
    computeGoddessPrayer,
    hasGoddessPrayerFor,
    mentorBlessing,
    readGoddessPrayerResults,
    type AcademyGoddessPrayerInput,
    type AcademyGoddessPrayerResult,
} from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { academyRatingScore } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { settleYearEndPrayer } from '../assets/scripts/core/systems/nurture/AcademyYearTally';
import { readSnapshotKnowledgeLedger, toSkillPointLedger } from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';
import {
    ACADEMY_STAT_KEYS,
    ACADEMY_STAT_TOTAL_CAP,
    AcademyControlMode,
    AcademyId,
    type AcademyStateSnapshot,
    type AcademyStatKey,
} from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';

function must(r: AcademyGoddessPrayerResult | null): AcademyGoddessPrayerResult {
    if (!r) throw new Error('預期有祈禱結果卻是 null');
    return r;
}

function blankInput(over: Partial<AcademyGoddessPrayerInput> = {}): AcademyGoddessPrayerInput {
    return {
        year: 1,
        stats: { str: 100, lea: 100, int: 100, pol: 100, cha: 100 },
        trainCounts: {}, ringCounts: {}, mood: 40, mentors: [], ...over,
    };
}

function snapshot(): AcademyStateSnapshot {
    return createAcademySnapshot({
        worldSeed: 'prayer-boundary', clanUuid: 'c', childId: 'k', academyId: AcademyId.YINGCHUAN,
        admissionTurn: 1, initialStats: { str: 50, lea: 50, int: 50, pol: 50, cha: 50 }, controlMode: AcademyControlMode.MANUAL,
    });
}

/** 整年累計有值的學年末快照（第一學年末，訓練集中在武力） */
function yearEndSnapshot(stats: AcademyStateSnapshot['stats']): AcademyStateSnapshot {
    return {
        ...snapshot(),
        stats,
        yearTrainByStat: { str: 6, lea: 2, int: 1, pol: 0, cha: 0 },
        yearRingByStat: { str: 2 },
    } as AcademyStateSnapshot;
}

function totalOf(stats: Readonly<Record<AcademyStatKey, number>>): number {
    return ACADEMY_STAT_KEYS.reduce((s, k) => s + stats[k], 0);
}

export function createAcademyPrayerBoundarySuite(): TestSuite {
    const suite = new TestSuite('AcademyPrayerBoundary (女神祈禱邊界)');

    // ---- 一、祈禱先於評級 ----

    suite.test('先祈禱再評級：評級分用祈禱後五維，且比祈禱前的評級分高（祈禱有實際加成）', () => {
        const snap = yearEndSnapshot({ str: 150, lea: 140, int: 130, pol: 120, cha: 110 });
        const before = academyRatingScore(snap.stats, 0);
        const out = settleYearEndPrayer(snap, { year: 1, isFinalYear: false, mentors: [], flawlessYear: false });
        assert.isTrue(out.prayer !== null, '第一學年末應演祈禱');
        assert.isTrue(out.snapshot.stats.str > snap.stats.str, '祈禱應讓武力上升');
        assert.equals(academyRatingScore(out.snapshot.stats, 0), out.ratingScore, '評級分必須吃祈禱後的五維');
        assert.isTrue(out.ratingScore > before, `祈禱後評級分 ${out.ratingScore} 應高於祈禱前 ${before}`);
    });

    suite.test('先祈禱再評級：結業年（isFinalYear）同樣先祈禱，評級吃祈禱後五維', () => {
        const snap = yearEndSnapshot({ str: 200, lea: 200, int: 200, pol: 200, cha: 200 });
        const out = settleYearEndPrayer(snap, { year: 2, isFinalYear: true, mentors: [], flawlessYear: false });
        assert.isTrue(out.prayer !== null, '結業年也要演祈禱');
        assert.equals(academyRatingScore(out.snapshot.stats, 0), out.ratingScore, '結業年評級也用祈禱後五維');
    });

    // ---- 二、同一年不重複 ----

    suite.test('同一學年重結算：第二次不重領，五維與紀錄筆數都不變，回傳第一次的結果', () => {
        const snap = yearEndSnapshot({ str: 120, lea: 120, int: 120, pol: 120, cha: 120 });
        const first = settleYearEndPrayer(snap, { year: 1, isFinalYear: false, mentors: [], flawlessYear: false });
        const second = settleYearEndPrayer(first.snapshot, { year: 1, isFinalYear: false, mentors: [], flawlessYear: false });
        assert.equals(JSON.stringify(first.snapshot.stats), JSON.stringify(second.snapshot.stats), '重結算不應再次加五維');
        assert.equals(1, readGoddessPrayerResults(second.snapshot).length, '同學年紀錄只能有一筆');
        assert.equals(JSON.stringify(first.prayer), JSON.stringify(second.prayer), '重結算應回傳第一次的結果');
        assert.equals(first.ratingScore, second.ratingScore, '重結算的評級分不變');
    });

    suite.test('同一學年重複套用：applyGoddessPrayerToSnapshot 原樣回傳快照，溢出學識點不重複入帳', () => {
        const r = must(computeGoddessPrayer(blankInput({
            stats: { str: 498, lea: 100, int: 100, pol: 100, cha: 100 }, trainCounts: { str: 20 }, ringCounts: { str: 10 },
            mentors: [{ bond: 100, specialty: 'str' }],
        })));
        assert.isTrue(r.overflowPoints > 0, '前提：此案例需有溢出學識點');
        const once = applyGoddessPrayerToSnapshot(snapshot(), r);
        const twice = applyGoddessPrayerToSnapshot(once, r);
        assert.isTrue(twice === once, '同學年再套用應回傳同一份快照');
        assert.equals(
            toSkillPointLedger(readSnapshotKnowledgeLedger(once)).balance,
            toSkillPointLedger(readSnapshotKnowledgeLedger(twice)).balance,
            '學識點不應重複入帳',
        );
    });

    suite.test('跨學年各演一次：第一學年與第二學年各一筆，第三學年尚未有紀錄', () => {
        let snap: AcademyStateSnapshot = yearEndSnapshot({ str: 100, lea: 100, int: 100, pol: 100, cha: 100 });
        snap = settleYearEndPrayer(snap, { year: 1, isFinalYear: false, mentors: [], flawlessYear: false }).snapshot;
        snap = { ...snap, yearTrainByStat: { str: 3 }, yearRingByStat: {} } as AcademyStateSnapshot;
        snap = settleYearEndPrayer(snap, { year: 2, isFinalYear: true, mentors: [], flawlessYear: false }).snapshot;
        assert.equals(2, readGoddessPrayerResults(snap).length, '兩個學年各一筆');
        assert.isTrue(hasGoddessPrayerFor(snap, 1), '第一學年有紀錄');
        assert.isTrue(hasGoddessPrayerFor(snap, 2), '第二學年有紀錄');
        assert.isFalse(hasGoddessPrayerFor(snap, 3), '第三學年不該有紀錄');
    });

    // ---- 三、舊存檔相容 ----

    suite.test('舊存檔沒有 goddessPrayer 與整年累計欄位：讀取不報錯、視為零紀錄', () => {
        const legacy = { ...snapshot() } as Record<string, unknown>;
        delete legacy.goddessPrayer;
        delete legacy.yearTrainByStat;
        delete legacy.yearRingByStat;
        const snap = legacy as unknown as AcademyStateSnapshot;
        assert.equals(0, readGoddessPrayerResults(snap).length, '沒有欄位應讀為空陣列');
        assert.isFalse(hasGoddessPrayerFor(snap, 1), '沒有欄位不該視為已祈禱');
        assert.equals(0, readGoddessPrayerResults({ goddessPrayer: null as unknown as undefined }).length, 'goddessPrayer 為 null 也視為空');
    });

    suite.test('舊存檔缺整年累計時結學年末：不拋錯，仍先祈禱（以零次訓練算）再評級', () => {
        const legacy = { ...snapshot(), stats: { str: 100, lea: 100, int: 100, pol: 100, cha: 100 } } as Record<string, unknown>;
        delete legacy.goddessPrayer;
        delete legacy.yearTrainByStat;
        delete legacy.yearRingByStat;
        const snap = legacy as unknown as AcademyStateSnapshot;
        const out = settleYearEndPrayer(snap, { year: 1, isFinalYear: false, mentors: [], flawlessYear: false });
        assert.isTrue(out.prayer !== null, '舊存檔學年末仍應演祈禱');
        assert.equals(1, readGoddessPrayerResults(out.snapshot).length, '舊存檔寫回一筆紀錄');
        assert.equals(academyRatingScore(out.snapshot.stats, 0), out.ratingScore, '舊存檔評級同樣吃祈禱後五維');
    });

    // ---- 四、疊加規則 ----

    suite.test('師恩先加進第二波，再乘主祈願 ×1.5 與壓縮，不乘心情：數值逐步對照', () => {
        // 武力主祈願、零訓練、普通心情 ×1.0、現值 100（壓縮 ×1.0）、羈絆 100 專長武力 → 師恩 6
        // 第一波 = round(3 × 1 × 1) = 3；第二波 = 3 + 6 = 9；第三波 = round(9 × 1.5 × 1.0) = round(13.5) = 14
        const r = must(computeGoddessPrayer(blankInput({
            stats: { str: 100, lea: 100, int: 100, pol: 100, cha: 100 },
            mood: 40,
            mentors: [{ bond: 100, specialty: 'str' }],
            overrideMainStat: 'str',
        })));
        const row = r.perStat.str;
        assert.equals(3, row.wave1, '第一波');
        assert.equals(6, row.mentor, '師恩');
        assert.equals(9, row.wave2, '第二波');
        assert.equals(14, row.burst, '第三波（主祈願）');
        assert.equals(true, r.overrideUsed, '信物改祈生效');
    });

    suite.test('小成就全維 +1 與 500 上限疊加：單維已滿者不再加，溢出學識點不計入小成就加成', () => {
        const base = must(computeGoddessPrayer(blankInput({ stats: { str: 499, lea: 100, int: 100, pol: 100, cha: 100 } })));
        const withBonus: AcademyGoddessPrayerResult = { ...base, achievements: [{ id: 'FIVE_STAR_CHAIN', reward: { allStatBonus: 1 } }] };
        const next = applyGoddessPrayerToSnapshot(snapshot(), withBonus);
        assert.isTrue(next.stats.str <= CFG.statCap, `str ${next.stats.str} 不可超過 ${CFG.statCap}`);
        assert.equals(base.statsAfter.lea + 1, next.stats.lea, '未滿的維度照常 +1');
        const ledgerGain = toSkillPointLedger(readSnapshotKnowledgeLedger(next)).balance - toSkillPointLedger(readSnapshotKnowledgeLedger(snapshot())).balance;
        assert.equals(base.overflowPoints, ledgerGain, '學識點只來自祈禱溢出，不來自小成就加成');
    });

    suite.test('小成就全維 +1 疊在總量 2000 夾限之後仍守上限，且每維不低於祈禱前', () => {
        const pre = { str: 400, lea: 400, int: 400, pol: 400, cha: 400 };
        const base = must(computeGoddessPrayer(blankInput({
            stats: pre,
            trainCounts: { str: 5, lea: 5, int: 5, pol: 5, cha: 5 },
        })));
        const withBonus: AcademyGoddessPrayerResult = { ...base, achievements: [{ id: 'FIVE_STAR_CHAIN', reward: { allStatBonus: 1 } }] };
        const next = applyGoddessPrayerToSnapshot(snapshot(), withBonus);
        assert.isTrue(totalOf(next.stats) <= ACADEMY_STAT_TOTAL_CAP, `總量 ${totalOf(next.stats)} 應 ≤ ${ACADEMY_STAT_TOTAL_CAP}`);
        for (const k of ACADEMY_STAT_KEYS) {
            assert.isTrue(next.stats[k] <= CFG.statCap, `${k} 應 ≤ ${CFG.statCap}`);
            assert.isTrue(next.stats[k] >= pre[k], `${k} 祈禱後不可低於祈禱前 ${pre[k]}`);
        }
    });

    suite.test('師恩門檻：羈絆正好 30 計入、29 不計；每維上限 20', () => {
        assert.equals(2, mentorBlessing([{ bond: 30, specialty: 'str' }], 'str'), '30 × 6 / 100 = 1.8 → 2');
        assert.equals(0, mentorBlessing([{ bond: 29, specialty: 'str' }], 'str'), '29 不計');
        const many = Array.from({ length: 10 }, () => ({ bond: 100, specialty: 'str' as AcademyStatKey }));
        assert.equals(CFG.mentor.capPerStat, mentorBlessing(many, 'str'), '師恩套每維上限');
    });

    // ---- 五、數值門檻邊界 ----

    suite.test('心情門檻：正好 80 為絕好調 ×1.2、79 為好調 ×1.1、0 為絕不調 ×0.8', () => {
        const at = (mood: number) => must(computeGoddessPrayer(blankInput({ mood })));
        assert.equals('BEST', at(80).moodTierId, '80 應為絕好調');
        assert.equals('GOOD', at(79).moodTierId, '79 應為好調');
        assert.equals('WORST', at(0).moodTierId, '0 應為絕不調');
        assert.equals(1.2, at(80).perStat.str.moodMul, '絕好調倍率');
    });

    suite.test('心情缺值用設定初始值（60 → 好調）', () => {
        const r = must(computeGoddessPrayer(blankInput({ mood: undefined })));
        assert.equals(CFG.moodInitial, 60, '前提：初始心情為 60');
        assert.equals('GOOD', r.moodTierId, '缺值應為好調');
    });

    suite.test('壓縮門檻：現值正好 450 ×0.8、449 ×0.9、400 ×0.9、399 ×1.0', () => {
        const comp = (str: number) => must(computeGoddessPrayer(blankInput({ stats: { str, lea: 100, int: 100, pol: 100, cha: 100 } }))).perStat.str.compressionMul;
        assert.equals(0.8, comp(450), '450');
        assert.equals(0.9, comp(449), '449');
        assert.equals(0.9, comp(400), '400');
        assert.equals(1.0, comp(399), '399');
    });

    suite.test('祈禱後五維跨過 200／300／400 才記越關，未跨過不記', () => {
        const r = must(computeGoddessPrayer(blankInput({ stats: { str: 199, lea: 100, int: 100, pol: 100, cha: 100 }, trainCounts: { str: 10 }, overrideMainStat: 'str' })));
        const crossed = r.achievements.filter((a) => a.id === 'CROSS_PASS' && a.stat === 'str');
        assert.isTrue(r.perStat.str.after >= 200, `前提：武力應越過 200，實際 ${r.perStat.str.after}`);
        assert.isTrue(crossed.some((a) => a.threshold === 200), '應記越過 200');
        assert.isFalse(crossed.some((a) => a.threshold === 300), '未越過 300 不記');
    });

    return suite;
}
