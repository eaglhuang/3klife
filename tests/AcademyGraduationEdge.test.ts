/**
 * AcademyGraduationEdge.test.ts — 學府結業與家學的邊界情況
 *
 * 涵蓋：連續結業的家學冪等、舊存檔缺家學欄位、家學已達上限後再結業、
 * 結業評級門檻的等於值與差 1 分（門檻從 academy-growth-rules.json 讀，不寫死）。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import type { AcademyStateSnapshot, AcademyStatKey } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { applyAcademyGraduation, academyRatingScore } from '../assets/scripts/core/systems/nurture/AcademyGraduation';
import { ACADEMY_HOUSE_LEARNING_CONFIG } from '../assets/scripts/core/systems/nurture/AcademyHouseLearning';
import rulesJson from '../assets/resources/data/academy-growth-rules.json';

const STAT_KEYS: AcademyStatKey[] = ['str', 'lea', 'int', 'pol', 'cha'];
const THRESHOLDS: { S: number; A: number; B: number } = (rulesJson as unknown as {
    rating: { thresholds: { S: number; A: number; B: number } };
}).rating.thresholds;

const CHILD = { id: 'child-edge', name: '少主', str: 30, lea: 30, int: 30, pol: 30, cha: 30 } as unknown as GeneralConfig;

function snap(stats: Record<AcademyStatKey, number>, extra: Record<string, unknown> = {}): AcademyStateSnapshot {
    return {
        graduated: true, childId: 'child-edge', academyId: 'ACAD_YINGCHUAN',
        stats, learnedTactics: [], learnedTraits: [],
        ...extra,
    } as unknown as AcademyStateSnapshot;
}

/** 造一組五維數值，使 academyRatingScore 剛好等於 target（每維 0～100 分用 v=2c，超過的部分走溢出斜率） */
function statsForScore(target: number): Record<AcademyStatKey, number> {
    const out = {} as Record<AcademyStatKey, number>;
    let rem = target;
    STAT_KEYS.forEach((key, i) => {
        const c = i === STAT_KEYS.length - 1 ? rem : Math.min(rem, 100);
        rem -= c;
        out[key] = c <= 100 ? 2 * c : 200 + 4 * (c - 100);
    });
    if (academyRatingScore(out) !== target) throw new Error(`statsForScore 校驗失敗：${target}`);
    return out;
}

export function createAcademyGraduationEdgeSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationEdge (結業與家學邊界)');
    const eight = { str: 200, lea: 200, int: 200, pol: 200, cha: 200 } as Record<AcademyStatKey, number>;

    // ---------- 連續結業：家學冪等 ----------
    suite.test('同一位武將連續結業兩次（同一屆種子）：家學點數只累積一次', () => {
        const s = snap(eight, { inheritSeedHex: 'c'.repeat(64) });
        const first = applyAcademyGraduation(CHILD, s);
        const second = applyAcademyGraduation(first.general, s);
        assert.equals(first.general.houseLearning!.points, second.general.houseLearning!.points, '點數不變');
        assert.equals(1, second.general.houseLearning!.graduations, '結業次數不增');
        assert.equals(1, second.general.academyGraduateHistory!.length, '歷史不重複寫');
        assert.equals(null, second.houseLearning, '重入不回報家學變化');
    });

    suite.test('同一位武將連續結業兩次（舊快照無種子）：家學點數只累積一次', () => {
        const s = snap(eight);
        const first = applyAcademyGraduation(CHILD, s);
        const second = applyAcademyGraduation(first.general, s);
        assert.equals(first.general.houseLearning!.points, second.general.houseLearning!.points, '點數不變');
        assert.equals(null, second.houseLearning, '重入不回報家學變化');
    });

    // ---------- 舊存檔：缺家學欄位 ----------
    suite.test('舊存檔武將沒有 houseLearning／academyGraduateHistory 欄位：結業不崩潰並從零累積', () => {
        const old = { ...CHILD } as GeneralConfig;
        assert.isTrue(!('houseLearning' in (old as object)), '前提：沒有家學欄位');
        const r = applyAcademyGraduation(old, snap(eight, { inheritSeedHex: 'd'.repeat(64) }));
        assert.equals(0, r.houseLearning!.levelBefore, '舊檔視為零級');
        assert.isTrue(r.general.houseLearning!.points > 0, '點數寫回');
    });

    // ---------- 家學已達上限 ----------
    suite.test('家學點數已達上限再結業：點數停在上限、層級不超過最高級、次數照加、歷史仍有上限', () => {
        const cap = ACADEMY_HOUSE_LEARNING_CONFIG.house.pointsCap;
        const maxLevel = Math.max(...ACADEMY_HOUSE_LEARNING_CONFIG.house.levels.map((l) => l.level));
        const maxHistory = ACADEMY_HOUSE_LEARNING_CONFIG.maxHistory;
        let general = { ...CHILD, houseLearning: { points: cap, graduations: 9 } } as unknown as GeneralConfig;
        let last = null as ReturnType<typeof applyAcademyGraduation> | null;
        for (let i = 0; i < maxHistory + 2; i++) {
            last = applyAcademyGraduation(general, snap(eight, { inheritSeedHex: String(i).padStart(64, 'e') }));
            general = last.general;
        }
        assert.equals(cap, general.houseLearning!.points, '點數不超過上限');
        assert.equals(0, last!.houseLearning!.gain, '到頂後本次得分為 0');
        assert.equals(maxLevel, last!.houseLearning!.levelAfter, '層級停在最高級');
        assert.isTrue(general.academyGraduateHistory!.length <= maxHistory, '歷史只留最近幾屆');
    });

    // ---------- 評級門檻邊界（從 JSON 讀門檻） ----------
    const gradeCases: Array<{ grade: 'S' | 'A' | 'B'; min: number; below: 'A' | 'B' | 'C' }> = [
        { grade: 'S', min: THRESHOLDS.S, below: 'A' },
        { grade: 'A', min: THRESHOLDS.A, below: 'B' },
        { grade: 'B', min: THRESHOLDS.B, below: 'C' },
    ];
    for (const c of gradeCases) {
        suite.test(`評級 ${c.grade}：分數剛好等於門檻 ${c.min} 得 ${c.grade}`, () => {
            const r = applyAcademyGraduation(CHILD, snap(statsForScore(c.min)));
            assert.equals(c.grade, r.grade);
        });
        suite.test(`評級 ${c.grade}：分數差 1 分（門檻 ${c.min} − 1）掉到 ${c.below}`, () => {
            const r = applyAcademyGraduation(CHILD, snap(statsForScore(c.min - 1)));
            assert.equals(c.below, r.grade);
        });
    }

    return suite;
}
