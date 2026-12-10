/**
 * AcademyGoddessPrayerView.test.ts — 女神祈禱 9 格檢視模型測試：時間軸、數字階梯與 69b 逐格表一致、
 * 教官虛影分層、小成就、溢出、評級預告、不改傳入物件，以及用到的 i18n key 四語系皆存在。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ACADEMY_STAT_KEYS, clampAcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import {
    ACADEMY_GODDESS_PRAYER_CONFIG as CFG,
    computeGoddessPrayer,
    prayerCreditedStats,
    type AcademyGoddessPrayerInput,
    type AcademyGoddessPrayerResult,
} from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayer';
import {
    ACADEMY_PRAYER_TIMELINE,
    buildAcademyGoddessPrayerView,
    type AcademyGoddessPrayerView,
} from '../assets/scripts/core/systems/nurture/AcademyGoddessPrayerView';
import {
    ACADEMY_GRADE_SCORE_MIN,
    academyGradeOf,
    academyRatingScore,
    midtermMissRatingDeduction,
} from '../assets/scripts/core/systems/nurture/AcademyGraduation';

/** 規則建議 §三 範例：學子第一年末（與祈禱純邏輯測試同一組數字） */
function exampleInput(): AcademyGoddessPrayerInput {
    return {
        year: 1,
        stats: { str: 112, int: 168, lea: 121, pol: 134, cha: 98 },
        trainCounts: { str: 5, int: 11, lea: 6, pol: 8, cha: 2 },
        ringCounts: { str: 1, int: 6, lea: 3, pol: 4, cha: 0 },
        mood: 70,
        mentors: [
            { id: 'xun-yu', bond: 85, specialty: 'int' },
            { id: 'guan-yu', bond: 66, specialty: 'str' },
            { id: 'zhou-yu', bond: 52, specialty: 'pol' },
            { id: 'lu-su', bond: 31, specialty: 'cha' },
        ],
        flawlessYear: false,
    };
}

/** 入帳後五維：statsAfter 加上小成就全維加成，補到上限為止（與 applyGoddessPrayerToSnapshot 相同） */
function credited(r: AcademyGoddessPrayerResult): Record<'str' | 'int' | 'lea' | 'pol' | 'cha', number> {
    const bonus = r.achievements.reduce((sum, a) => sum + (a.reward.allStatBonus ?? 0), 0);
    const out = {} as Record<'str' | 'int' | 'lea' | 'pol' | 'cha', number>;
    for (const k of ['str', 'int', 'lea', 'pol', 'cha'] as const) out[k] = Math.min(CFG.statCap, r.statsAfter[k] + bonus);
    return clampAcademyStats(out);
}

function must(r: AcademyGoddessPrayerResult | null): AcademyGoddessPrayerResult {
    if (r === null) throw new Error('expected a prayer result');
    return r;
}

/** 遞迴收集所有 ui.academy.prayer.* 字串（畫面會用到的 key） */
function collectPrayerKeys(node: unknown, out: Set<string>): void {
    if (typeof node === 'string') {
        if (node.startsWith('ui.academy.prayer.')) out.add(node);
        return;
    }
    if (Array.isArray(node)) {
        for (const v of node) collectPrayerKeys(v, out);
        return;
    }
    if (node !== null && typeof node === 'object') {
        for (const v of Object.values(node as Record<string, unknown>)) collectPrayerKeys(v, out);
    }
}

export function createAcademyGoddessPrayerViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyGoddessPrayerView (女神祈禱 9 格檢視模型)');

    suite.test('時間軸 9 格首尾相接、0～55 秒，與 69b 逐格表相同', () => {
        assert.lengthEquals(9, ACADEMY_PRAYER_TIMELINE);
        assert.equals(0, ACADEMY_PRAYER_TIMELINE[0].startSec);
        assert.equals(55, ACADEMY_PRAYER_TIMELINE[8].endSec);
        for (let i = 1; i < ACADEMY_PRAYER_TIMELINE.length; i++) {
            assert.equals(ACADEMY_PRAYER_TIMELINE[i - 1].endSec, ACADEMY_PRAYER_TIMELINE[i].startSec);
        }
        assert.equals(26, ACADEMY_PRAYER_TIMELINE[3].endSec);
        assert.equals(41, ACADEMY_PRAYER_TIMELINE[5].endSec);
        assert.equals('long-press', ACADEMY_PRAYER_TIMELINE[5].skip);
        assert.equals('none', ACADEMY_PRAYER_TIMELINE[8].skip);
        assert.equals(3, ACADEMY_PRAYER_TIMELINE[8].autoAdvanceSec);
    });

    suite.test('第 4 格數字階梯對齊 69b：武力 112→119→125，智力 168→184→191→203', () => {
        const v = buildAcademyGoddessPrayerView(must(computeGoddessPrayer(exampleInput())));
        const str = v.wave1.find((r) => r.statKey === 'str');
        const int = v.wave1.find((r) => r.statKey === 'int');
        assert.equals(112, str!.steps[0]);
        assert.equals(119, str!.steps[1]);
        assert.equals(125, str!.steps[3]);
        assert.equals(168, int!.steps[0]);
        assert.equals(184, int!.steps[1]);
        assert.equals(191, v.mainBurst.steps[2]);
        assert.equals(203, v.mainBurst.steps[3]);
        assert.equals('int', v.mainStat);
        assert.isTrue(int!.isMain);
    });

    suite.test('第 1 格修業紀錄由結果反推：訓練次數與彩圈圈數還原', () => {
        const v = buildAcademyGoddessPrayerView(must(computeGoddessPrayer(exampleInput())));
        const str = v.ledger.find((r) => r.statKey === 'str');
        const int = v.ledger.find((r) => r.statKey === 'int');
        const cha = v.ledger.find((r) => r.statKey === 'cha');
        assert.equals(5, str!.trains);
        assert.equals(1, str!.circles);
        assert.equals(11, int!.trains);
        assert.equals(6, int!.circles);
        assert.equals(0, cha!.circles);
    });

    suite.test('第 5 格：羈絆分層 85 大放光、66 明亮、52 中、31 微光；未達門檻不加持', () => {
        const v = buildAcademyGoddessPrayerView(must(computeGoddessPrayer(exampleInput())), { mentors: exampleInput().mentors });
        assert.equals('BLAZE', v.mentorCards[0].glow);
        assert.equals('BRIGHT', v.mentorCards[1].glow);
        assert.equals('MID', v.mentorCards[2].glow);
        assert.equals('FAINT', v.mentorCards[3].glow);
        assert.isTrue(v.mentorCards[0].shake);
        assert.isFalse(v.mentorCards[1].shake);
        assert.isTrue(v.mentorCards[2].blessing);
        assert.equals(7, v.mentorTotals.find((t) => t.statKey === 'int')!.value);
        assert.equals(v.mentorTotalSum, v.mentorTotals.reduce((s, t) => s + t.value, 0));
    });

    suite.test('第 7 格小成就：範例達成星輝共鳴、五星連珠、越關才氣（智力 168→203 越過 200）', () => {
        const v = buildAcademyGoddessPrayerView(must(computeGoddessPrayer(exampleInput())));
        const byId = (id: string) => v.badges.find((b) => b.id === id)!;
        assert.equals(5, v.badges.length);
        assert.isTrue(byId('STAR_RESONANCE').unlocked);
        assert.isTrue(byId('FIVE_STAR_CHAIN').unlocked);
        assert.isTrue(byId('CROSS_PASS').unlocked);
        assert.equals(1, byId('CROSS_PASS').crossPasses.length);
        assert.equals('ui.academy.prayer.title.TITLE_CAIGAO', byId('CROSS_PASS').crossPasses[0].titleKey);
        assert.equals(200, byId('CROSS_PASS').crossPasses[0].threshold);
        assert.isFalse(byId('AUSPICIOUS').unlocked);
        assert.equals(10, v.nextYearBonusPct);
    });

    suite.test('第 8 格：修業後＋祈禱增量＝現值，合計 633→725，評級預告與結果一致', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const v = buildAcademyGoddessPrayerView(result);
        assert.equals(633, v.totalBefore);
        // 12/10 審查：畫面改讀入帳值，87 點祈禱增量再加五連星的全維加成 +1×5＝92，合計 725（與實際入帳一致）
        assert.equals(92, v.totalGain);
        assert.equals(725, v.totalAfter);
        assert.equals(0, v.clippedTotal);
        assert.equals(v.totalBefore + v.totalGain, v.totalAfter);
        assert.equals(academyGradeOf(credited(result)), v.grade.gradeAfter);
        assert.equals(academyGradeOf(exampleInput().stats), v.grade.gradeBefore);
    });

    suite.test('溢出：現值逼近 500 時 burst 超出部分轉學識點，畫面標示上限', () => {
        const result = must(computeGoddessPrayer({
            year: 2,
            stats: { str: 495, int: 100, lea: 100, pol: 100, cha: 100 },
            trainCounts: { str: 10 },
            ringCounts: { str: 10 },
            mentors: [],
        }));
        const v = buildAcademyGoddessPrayerView(result);
        assert.equals(500, v.mainBurst.after);
        assert.equals(0, v.mainBurst.roomLeft);
        assert.isTrue(v.mainBurst.overflow > 0);
        assert.isTrue(v.overflowTotal > 0);
        assert.equals(result.overflowPoints, v.overflowPoints);
        assert.isTrue(v.wave1.find((r) => r.statKey === 'str')!.capped);
    });

    suite.test('改祈後不再顯示信物按鈕；未改祈且設定允許時顯示', () => {
        const plain = buildAcademyGoddessPrayerView(must(computeGoddessPrayer(exampleInput())));
        assert.isTrue(plain.showOverrideButton);
        const overridden = buildAcademyGoddessPrayerView(must(computeGoddessPrayer({ ...exampleInput(), overrideMainStat: 'cha' })));
        assert.isTrue(overridden.overrideUsed);
        assert.isFalse(overridden.showOverrideButton);
        assert.equals('cha', overridden.mainStat);
    });

    suite.test('第 9 格：無星輝共鳴時首次彩圈加成為 null；下一學年為本年加一', () => {
        const v = buildAcademyGoddessPrayerView(must(computeGoddessPrayer({ ...exampleInput(), ringCounts: {} })));
        assert.equals(null, v.nextYearBonusPct);
        assert.equals(2, v.nextYear);
    });

    suite.test('不修改傳入的結果物件、同輸入同視圖（可重現）', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const before = JSON.stringify(result);
        const a = JSON.stringify(buildAcademyGoddessPrayerView(result, { talentProgressPct: 74 }));
        const b = JSON.stringify(buildAcademyGoddessPrayerView(result, { talentProgressPct: 74 }));
        assert.equals(before, JSON.stringify(result));
        assert.equals(a, b);
    });

    suite.test('畫面用到的 ui.academy.prayer.* key 在四語系都存在', () => {
        const v: AcademyGoddessPrayerView = buildAcademyGoddessPrayerView(
            must(computeGoddessPrayer(exampleInput())),
            { mentors: exampleInput().mentors, talentProgressPct: 74 },
        );
        const keys = new Set<string>();
        collectPrayerKeys(v, keys);
        assert.equals(31, keys.size);
        const root = path.join(__dirname, '..', 'assets', 'resources', 'i18n');
        for (const f of ['zh-TW.json', 'zh-CN.json', 'en.json', 'ja.json']) {
            const dict = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')) as Record<string, string>;
            for (const k of keys) assert.isTrue(typeof dict[k] === 'string' && dict[k].length > 0, `${f} 缺少 ${k}`);
        }
    });

    suite.test('期中扣分：不給參數時評級預告與舊行為相同（無扣分、無說明）', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const v = buildAcademyGoddessPrayerView(result);
        assert.equals(0, v.grade.midtermPenalty);
        assert.isTrue(v.grade.midtermPenaltyNote === null);
        assert.equals(academyRatingScore(credited(result)), v.grade.scoreAfter);
        assert.equals(academyGradeOf(credited(result)), v.grade.gradeAfter);
    });

    suite.test('期中扣分：midtermMissed=true 依規則扣分，評級分與預告扣掉同額', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const penalty = midtermMissRatingDeduction(true);
        assert.isTrue(penalty > 0);
        const v = buildAcademyGoddessPrayerView(result, { midtermMissed: true });
        assert.equals(penalty, v.grade.midtermPenalty);
        assert.equals(academyRatingScore(credited(result)) - penalty, v.grade.scoreAfter);
        assert.equals(academyGradeOf(credited(result), penalty), v.grade.gradeAfter);
        const next = v.grade.nextGrade;
        assert.isTrue(next !== null);
        assert.equals(Math.max(0, ACADEMY_GRADE_SCORE_MIN[next!] - v.grade.scoreAfter), v.grade.nextScoreGap);
    });

    suite.test('期中扣分：midtermMissed=false 或未給，與不扣分的結果完全相同', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const plain = JSON.stringify(buildAcademyGoddessPrayerView(result).grade);
        assert.equals(plain, JSON.stringify(buildAcademyGoddessPrayerView(result, { midtermMissed: false }).grade));
        assert.equals(plain, JSON.stringify(buildAcademyGoddessPrayerView(result, { midtermMissed: undefined }).grade));
    });

    suite.test('期中扣分：指定 deduction 時直接採用，說明參數為扣分值', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const v = buildAcademyGoddessPrayerView(result, { deduction: 7 });
        assert.equals(7, v.grade.midtermPenalty);
        assert.equals(academyRatingScore(credited(result), 7), v.grade.scoreAfter);
        assert.isTrue(v.grade.midtermPenaltyNote !== null);
        assert.equals('ui.academy.rating.midterm_penalty', v.grade.midtermPenaltyNote!.key);
        assert.equals('7', v.grade.midtermPenaltyNote!.args[0]);
    });

    suite.test('期中扣分：扣到底分數不低於 0，評級掉到 C，預告差距指向 B', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const v = buildAcademyGoddessPrayerView(result, { deduction: 99999 });
        assert.equals(0, v.grade.scoreAfter);
        assert.equals('C', v.grade.gradeAfter);
        assert.equals('C', v.grade.gradeBefore);
        assert.equals('B', v.grade.nextGrade);
        assert.equals(ACADEMY_GRADE_SCORE_MIN.B, v.grade.nextScoreGap);
    });

    suite.test('期中扣分：負數或 0 的扣分視為不扣，不產生說明', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const v = buildAcademyGoddessPrayerView(result, { deduction: -50 });
        assert.equals(0, v.grade.midtermPenalty);
        assert.isTrue(v.grade.midtermPenaltyNote === null);
        assert.equals(academyRatingScore(credited(result)), v.grade.scoreAfter);
    });

    suite.test('期中扣分：不改傳入結果，且說明 key 在四語系都存在', () => {
        const result = must(computeGoddessPrayer(exampleInput()));
        const before = JSON.stringify(result);
        const v = buildAcademyGoddessPrayerView(result, { midtermMissed: true });
        assert.equals(before, JSON.stringify(result));
        const key = v.grade.midtermPenaltyNote!.key;
        const root = path.join(__dirname, '..', 'assets', 'resources', 'i18n');
        for (const f of ['zh-TW.json', 'zh-CN.json', 'en.json', 'ja.json']) {
            const dict = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')) as Record<string, string>;
            assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${f} 缺少 ${key}`);
        }
    });

    suite.test('M1：評級分與等級含五星連鎖全維加成，與入帳後五維一致', () => {
        const base = must(computeGoddessPrayer(exampleInput()));
        // 門檻 B536（12/11 sim4 校準）：每維 231 -> 100+floor(31/4)=107，五維合計 535（C）；加 1 點全維後每維 232 -> 100+floor(32/4)=108，合計 540（B）
        const statsAfter = { str: 231, int: 231, lea: 231, pol: 231, cha: 231 };
        const result: AcademyGoddessPrayerResult = {
            ...base,
            statsAfter,
            achievements: [{ id: 'FIVE_STAR_CHAIN', reward: { allStatBonus: 1 } }],
        };
        const v = buildAcademyGoddessPrayerView(result);
        const credited = { str: 232, int: 232, lea: 232, pol: 232, cha: 232 };
        assert.equals(academyRatingScore(credited), v.grade.scoreAfter, '評級分含全維加成');
        assert.equals(academyGradeOf(credited), v.grade.gradeAfter, '等級含全維加成');
        assert.equals('B', v.grade.gradeAfter);
        assert.equals(ACADEMY_GRADE_SCORE_MIN.A - academyRatingScore(credited), v.grade.nextScoreGap, '差距以入帳後分數計');
    });

    suite.test('M1：全維加成不超過五維上限', () => {
        const base = must(computeGoddessPrayer(exampleInput()));
        const cap = CFG.statCap;
        const result: AcademyGoddessPrayerResult = {
            ...base,
            statsAfter: { str: cap, int: cap, lea: cap, pol: cap, cha: cap },
            achievements: [{ id: 'FIVE_STAR_CHAIN', reward: { allStatBonus: 5 } }],
        };
        const v = buildAcademyGoddessPrayerView(result);
        // 五維各 500 總 2500 超過總量 2000：入帳後總量 ≤2000，且不低於祈禱前（保護性夾限，見 prayerCreditedStats）
        const c = prayerCreditedStats(result, CFG);
        assert.equals(academyRatingScore(c), v.grade.scoreAfter);
        assert.isTrue(ACADEMY_STAT_KEYS.reduce((s, k) => s + c[k], 0) <= 2000);
        for (const k of ACADEMY_STAT_KEYS) assert.isTrue(c[k] >= base.perStat[k].before, `${k} 不低於祈禱前`);
    });

    return suite;
}
