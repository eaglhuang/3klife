/**
 * AcademyPrayerCreditFix.test.ts — 12/10 學府審查回歸（PROG-2-11492）：
 * 祈禱畫面各維與合計等於實際入帳、總量夾限不讓任何維度低於祈禱前、舊檔補值保留學年中途累計。
 */
import { assert, TestSuite } from './TestRunner';
import { normalizeAcademySnapshotP2 } from '../assets/scripts/core/services/GameAcademySaveStore';
import {
    ACADEMY_GODDESS_PRAYER_CONFIG as CFG,
    computeGoddessPrayer,
    prayerCreditedStats,
    type AcademyGoddessPrayerInput,
    type AcademyGoddessPrayerResult,
} from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import { buildAcademyGoddessPrayerView } from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayerView';
import { createAcademySnapshot } from '../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { ACADEMY_STAT_KEYS, ACADEMY_STAT_TOTAL_CAP, AcademyControlMode, AcademyId, type AcademyStateSnapshot, type AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../assets/scripts/core/systems/nurture/YingchuanAcademy';

function input(stats: AcademyStats): AcademyGoddessPrayerInput {
    return {
        year: 1, stats,
        trainCounts: { str: 6, lea: 6, int: 6, pol: 12, cha: 12 },
        ringCounts: { str: 0, lea: 0, int: 0, pol: 2, cha: 3 },
        mood: 70, mentors: [], flawlessYear: false,
    };
}

function must(r: AcademyGoddessPrayerResult | null): AcademyGoddessPrayerResult {
    if (r === null) throw new Error('expected a prayer result');
    return r;
}

const TIGHT: AcademyStats = { str: 500, lea: 500, int: 500, pol: 400, cha: 100 };

function legacyMidYear(turn: number, season?: Partial<AcademyStats>): AcademyStateSnapshot {
    const base = createAcademySnapshot({
        worldSeed: 'pcf', clanUuid: 'clan-a', childId: 'child-a', academyId: AcademyId.YINGCHUAN, admissionTurn: 60,
        initialStats: { str: 20, lea: 40, int: 60, pol: 55, cha: 40 }, controlMode: AcademyControlMode.MANUAL,
    }, YINGCHUAN_GIMMICK);
    const legacy = { ...base, currentTurn: turn } as Record<string, unknown>;
    delete legacy.yearTrainByStat;
    delete legacy.yearRingByStat;
    if (season) legacy.seasonTrainByStat = season;
    return legacy as unknown as AcademyStateSnapshot;
}

export function createAcademyPrayerCreditFixSuite(): TestSuite {
    const suite = new TestSuite('AcademyPrayerCreditFix (12/10 審查回歸)');

    suite.test('夾限保護：總量爆 2000 時任何維度都不低於祈禱前', () => {
        const r = must(computeGoddessPrayer(input(TIGHT)));
        const rawTotal = ACADEMY_STAT_KEYS.reduce((s, k) => s + r.statsAfter[k], 0);
        assert.isTrue(rawTotal > ACADEMY_STAT_TOTAL_CAP, `前提：原始總量 ${rawTotal} 應超過 2000`);
        const c = prayerCreditedStats(r, CFG);
        for (const k of ACADEMY_STAT_KEYS) assert.isTrue(c[k] >= TIGHT[k], `${k} 入帳 ${c[k]} 不可低於祈禱前 ${TIGHT[k]}`);
        assert.isTrue(ACADEMY_STAT_KEYS.reduce((s, k) => s + c[k], 0) <= ACADEMY_STAT_TOTAL_CAP, '總量仍 ≤ 2000');
    });

    suite.test('夾限保護：先縮增量最大的維度', () => {
        const r = must(computeGoddessPrayer(input(TIGHT)));
        const before = ACADEMY_STAT_KEYS.map((k) => r.statsAfter[k] - TIGHT[k]);
        const c = prayerCreditedStats(r, CFG);
        const maxGainIdx = before.indexOf(Math.max(...before));
        const k = ACADEMY_STAT_KEYS[maxGainIdx];
        assert.isTrue(c[k] < r.statsAfter[k], `${k} 增量最大，應被縮減`);
    });

    suite.test('祈禱畫面：各維「後」與合計等於實際入帳，並列出被夾掉的量', () => {
        const r = must(computeGoddessPrayer(input(TIGHT)));
        const c = prayerCreditedStats(r, CFG);
        const v = buildAcademyGoddessPrayerView(r, { cfg: CFG });
        for (const row of v.settleRows) {
            assert.equals(c[row.statKey], row.after, `${row.statKey} 畫面後值等於入帳值`);
            assert.equals(row.after - row.before, row.gain, `${row.statKey} 增量=後-前`);
        }
        const total = ACADEMY_STAT_KEYS.reduce((s, k) => s + c[k], 0);
        assert.equals(total, v.totalAfter, '合計等於入帳合計');
        assert.equals(v.totalBefore + v.totalGain, v.totalAfter);
        const bonus = r.achievements.reduce((s, a) => s + (a.reward.allStatBonus ?? 0), 0);
        const rawTotal = ACADEMY_STAT_KEYS.reduce((s, k) => s + Math.min(CFG.statCap, r.statsAfter[k] + bonus), 0);
        assert.equals(rawTotal - total, v.clippedTotal, '被夾掉的合計');
        assert.isTrue(v.clippedTotal > 0);
        assert.equals(v.clippedTotal, v.settleRows.reduce((s, x) => s + x.clipped, 0), '各維被夾掉量加總');
    });

    suite.test('祈禱畫面：未夾限時被夾掉的量為 0', () => {
        const r = must(computeGoddessPrayer(input({ str: 100, lea: 100, int: 100, pol: 100, cha: 100 })));
        const v = buildAcademyGoddessPrayerView(r, { cfg: CFG });
        assert.equals(0, v.clippedTotal);
        assert.isTrue(v.settleRows.every((x) => x.clipped === 0));
    });

    suite.test('舊檔補值：學年中途以本季訓練紀錄回補，不歸零', () => {
        const n = normalizeAcademySnapshotP2(legacyMidYear(14, { str: 2, int: 1 }) as never) as unknown as AcademyStateSnapshot;
        assert.equals(2, n.yearTrainByStat!.str, '本季力量訓練保留');
        assert.equals(1, n.yearTrainByStat!.int);
        assert.isTrue(n.yearRingByStat !== undefined, '彩圈累計仍補空物件');
    });

    suite.test('舊檔補值：沒有本季紀錄時補空，不憑空造值；學年交界（第 18 回合）有紀錄則回補', () => {
        const a = normalizeAcademySnapshotP2(legacyMidYear(18, { str: 3 }) as never) as unknown as AcademyStateSnapshot;
        assert.equals(3, a.yearTrainByStat!.str, '第 18 回合訓練前存檔也以本季紀錄當下限（PROG-2-11568）');
        const b = normalizeAcademySnapshotP2(legacyMidYear(14) as never) as unknown as AcademyStateSnapshot;
        assert.equals(0, Object.keys(b.yearTrainByStat!).length);
    });

suite.test('兩學年制舊檔補值：第 12 回合已是學年中途（保留本季紀錄），第 18、36 回合（學年交界、當回合訓練前存檔）同樣以本季紀錄當下限', () => {        const mid = normalizeAcademySnapshotP2(legacyMidYear(12, { str: 2 }) as never) as unknown as AcademyStateSnapshot;        assert.equals(2, mid.yearTrainByStat!.str, '第 12 回合不再是學年交界');        for (const turn of [18, 36]) {            const edge = normalizeAcademySnapshotP2(legacyMidYear(turn, { str: 3 }) as never) as unknown as AcademyStateSnapshot;            assert.equals(3, edge.yearTrainByStat!.str, `第 ${turn} 回合也用本季紀錄當下限，不補空`);        }    });
    suite.test('新檔已有累計時不被覆蓋', () => {
        const s = { ...legacyMidYear(14, { str: 2 }), yearTrainByStat: { lea: 5 } } as unknown as AcademyStateSnapshot;
        const n = normalizeAcademySnapshotP2(s as never) as unknown as AcademyStateSnapshot;
        assert.equals(5, n.yearTrainByStat!.lea);
        assert.isTrue(n.yearTrainByStat!.str === undefined);
    });

    return suite;
}
