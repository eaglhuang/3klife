/**
 * AcademyMidtermTargets — 期中考達標目標：產生、判定、獎懲、等級邊界、舊存檔相容（PROG-2-12275）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_MIDTERM_TARGET_CONFIG as CFG,
    MIDTERM_TARGET_FALLBACK_ZH_TW,
    clampMidtermLevel,
    generateMidtermTargets,
    judgeMidtermTargets,
    midtermTargetText,
    midtermTargetTexts,
    readMidtermTargets,
    settleMidtermTargets,
} from '../assets/scripts/core/systems/nurture/AcademyMidtermTargets';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import type { AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const MOOD = ACADEMY_GROWTH_RULES.mood;
const stats = (v: number): AcademyStats => ({ str: v, lea: v, int: v, pol: v, cha: v });
const T0 = generateMidtermTargets(0);

export function createAcademyMidtermTargetsSuite(): TestSuite {
    const suite = new TestSuite('AcademyMidtermTargets (期中考達標目標)');

    suite.test('目標產生：數值全來自 JSON，等級越高目標越高', () => {
        const levels = Object.keys(CFG.levels).map(Number).sort((a, b) => a - b);
        assert.equals(6, levels.length);
        let prev = generateMidtermTargets(levels[0]);
        assert.equals(CFG.levels['0'].statTotalAtLeast, prev.stat.totalAtLeast);
        for (const lv of levels.slice(1)) {
            const cur = generateMidtermTargets(lv);
            assert.isTrue(cur.stat.totalAtLeast > prev.stat.totalAtLeast, `${lv} 級五維合計應高於前一級`);
            assert.isTrue(cur.stat.eachAtLeast >= prev.stat.eachAtLeast);
            assert.isTrue(cur.skill.tacticsAtLeast >= prev.skill.tacticsAtLeast);
            prev = cur;
        }
    });

    suite.test('等級邊界：負數、超大、小數、缺值、非數字都夾進範圍', () => {
        assert.equals(0, clampMidtermLevel(-3));
        assert.equals(5, clampMidtermLevel(99));
        assert.equals(2, clampMidtermLevel(2.9));
        assert.equals(0, clampMidtermLevel(undefined));
        assert.equals(0, clampMidtermLevel('3'));
        assert.equals(0, clampMidtermLevel(NaN));
        assert.equals(generateMidtermTargets(5).stat.totalAtLeast, generateMidtermTargets(99).stat.totalAtLeast);
        assert.equals(generateMidtermTargets(0).stat.totalAtLeast, generateMidtermTargets(-1).stat.totalAtLeast);
        // 設定表缺中間等級時取較低的最近一列
        const sparse = { ...CFG, levels: { '0': CFG.levels['0'], '4': CFG.levels['4'] } };
        assert.equals(CFG.levels['0'].statTotalAtLeast, generateMidtermTargets(3, sparse).stat.totalAtLeast);
        assert.equals(4, generateMidtermTargets(9, sparse).level);
    });

    suite.test('達標判定：合計、每項下限、戰法數各自判斷，邊界值算達標', () => {
        const ok = judgeMidtermTargets(T0, { stats: stats(T0.stat.eachAtLeast + 100), learnedTactics: ['a'] });
        assert.isTrue(ok.stat.met && ok.skill.met && ok.allMet);
        const exactEach = T0.stat.totalAtLeast / 5;
        const edge = judgeMidtermTargets(T0, { stats: stats(Math.max(T0.stat.eachAtLeast, Math.ceil(exactEach))), learnedTactics: ['a'] });
        assert.isTrue(edge.stat.met, '剛好等於門檻算達標');
        const low = { ...stats(200), cha: T0.stat.eachAtLeast - 1 };
        const oneLow = judgeMidtermTargets(T0, { stats: low, learnedTactics: ['a'] });
        assert.isFalse(oneLow.stat.met, '總和夠但有一項低於下限不算');
        assert.equals('cha', oneLow.stat.belowKeys.join(','));
        const noSkill = judgeMidtermTargets(T0, { stats: stats(200), learnedTactics: [] });
        assert.isFalse(noSkill.skill.met);
        assert.isFalse(noSkill.allMet);
        const dup = judgeMidtermTargets(generateMidtermTargets(2), { stats: stats(200), learnedTactics: ['a', 'a'] });
        assert.isFalse(dup.skill.met, '同一門戰法重複不重複計');
        assert.equals(0, judgeMidtermTargets(T0, { stats: stats(200) }).skill.count, '缺 learnedTactics 視為 0 門');
    });

    suite.test('獎勵：兩項全過套用各自獎勵＋加碼，羈絆累加', () => {
        const input = { stats: stats(200), learnedTactics: ['a', 'b', 'c'] };
        const r = settleMidtermTargets(T0, input, { mood: 50, knowledgePoints: 4, mentorBond: { wu_qi: 1 } });
        const o = CFG.outcomes;
        assert.isTrue(r.applied);
        assert.equals(50 + o.stat.met.moodDelta + o.skill.met.moodDelta + o.allMetBonus.moodDelta, r.mood);
        assert.equals(4 + o.stat.met.knowledgeDelta + o.skill.met.knowledgeDelta + o.allMetBonus.knowledgeDelta, r.knowledgePoints);
        assert.equals(1 + o.stat.met.mentorBond['wu_qi'] + o.allMetBonus.mentorBond['wu_qi'], r.mentorBond['wu_qi']);
        assert.equals(o.skill.met.mentorBond['zhao_yun'] + o.allMetBonus.mentorBond['zhao_yun'], r.mentorBond['zhao_yun']);
        assert.equals(3, r.lines.length);
    });

    suite.test('後果：未達標心情下降、學識點少給，且不低於下限', () => {
        const input = { stats: stats(10), learnedTactics: [] };
        const r = settleMidtermTargets(T0, input, { mood: 50, knowledgePoints: 10 });
        const o = CFG.outcomes;
        assert.equals(50 + o.stat.miss.moodDelta + o.skill.miss.moodDelta, r.mood);
        assert.equals(10 + o.stat.miss.knowledgeDelta + o.skill.miss.knowledgeDelta, r.knowledgePoints);
        assert.isTrue(r.moodApplied < 0 && r.knowledgeApplied < 0);
        assert.equals(2, r.lines.length, '沒全過就沒有加碼');
        const floor = settleMidtermTargets(T0, input, { mood: MOOD.min + 1, knowledgePoints: 1 });
        assert.equals(MOOD.min, floor.mood);
        assert.equals(0, floor.knowledgePoints);
        assert.equals(-1, floor.knowledgeApplied);
        const cap = settleMidtermTargets(T0, { stats: stats(200), learnedTactics: ['a'] }, { mood: MOOD.max });
        assert.equals(MOOD.max, cap.mood);
        assert.equals(0, cap.moodApplied);
    });

    suite.test('單邊達標：五維過、戰法沒過，各取各的獎懲', () => {
        const r = settleMidtermTargets(T0, { stats: stats(200), learnedTactics: [] }, { mood: 50, knowledgePoints: 5 });
        const o = CFG.outcomes;
        assert.equals(50 + o.stat.met.moodDelta + o.skill.miss.moodDelta, r.mood);
        assert.equals(5 + o.stat.met.knowledgeDelta + o.skill.miss.knowledgeDelta, r.knowledgePoints);
    });

    suite.test('舊存檔沒有目標：結算原樣回傳、不產生任何變動', () => {
        for (const missing of [null, undefined, readMidtermTargets(undefined), readMidtermTargets({})]) {
            const r = settleMidtermTargets(missing, { stats: stats(10) }, { mood: 70, knowledgePoints: 6, mentorBond: { wu_qi: 3 } });
            assert.isFalse(r.applied);
            assert.equals(70, r.mood);
            assert.equals(6, r.knowledgePoints);
            assert.equals(0, r.moodApplied + r.knowledgeApplied);
            assert.equals(3, r.mentorBond['wu_qi']);
            assert.equals(0, r.lines.length);
        }
        const blank = settleMidtermTargets(null, { stats: stats(10) }, {});
        assert.equals(MOOD.initial, blank.mood, '缺心情視為初始值');
    });

    suite.test('存檔往返：目標存進 JSON 再讀回相同；壞資料讀成 null', () => {
        const t = generateMidtermTargets(3);
        assert.equals(JSON.stringify(t), JSON.stringify(readMidtermTargets(JSON.parse(JSON.stringify(t)))));
        assert.isTrue(readMidtermTargets({ level: 1, stat: { totalAtLeast: 'x', eachAtLeast: 1 }, skill: { tacticsAtLeast: 1 } }) === null);
        assert.isTrue(readMidtermTargets({ level: -1, stat: { totalAtLeast: 1, eachAtLeast: 1 }, skill: { tacticsAtLeast: 1 } }) === null);
    });

    suite.test('純函式：不改輸入物件與設定表', () => {
        const input = { stats: stats(200), learnedTactics: ['a'] };
        const ctx = { mood: 50, knowledgePoints: 3, mentorBond: { wu_qi: 1 } };
        const snap = JSON.stringify([T0, input, ctx, CFG]);
        settleMidtermTargets(T0, input, ctx);
        judgeMidtermTargets(T0, input);
        assert.equals(snap, JSON.stringify([T0, input, ctx, CFG]));
    });

    suite.test('JSON 資料：幅度小、鍵完整、教官 id 合法', () => {
        const MENTORS = ['zhao_yun', 'zhu_rong', 'wu_qi'];
        const all = [CFG.outcomes.stat.met, CFG.outcomes.stat.miss, CFG.outcomes.skill.met, CFG.outcomes.skill.miss, CFG.outcomes.allMetBonus];
        for (const o of all) {
            assert.isTrue(Math.abs(o.moodDelta) <= 6 && Math.abs(o.knowledgeDelta) <= 4);
            for (const id of Object.keys(o.mentorBond)) assert.isTrue(MENTORS.indexOf(id) >= 0, id);
        }
        for (const o of [CFG.outcomes.stat.met, CFG.outcomes.skill.met, CFG.outcomes.allMetBonus]) assert.isTrue(o.moodDelta > 0 && o.knowledgeDelta > 0, '達標是獎勵');
        for (const o of [CFG.outcomes.stat.miss, CFG.outcomes.skill.miss]) assert.isTrue(o.moodDelta < 0 && o.knowledgeDelta < 0, '未達標是後果');
    });

    suite.test('文字：鍵與 i18n 申請檔一致，缺譯退回繁中並代入參數，不含禁用字', () => {
        const req = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../i18n-requests/PROG-2-12275.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] };
        const keys = req.requests.map((r) => r.key);
        assert.equals(keys.length, new Set(keys).size);
        assert.equals(Object.keys(MIDTERM_TARGET_FALLBACK_ZH_TW).sort().join('|'), keys.slice().sort().join('|'));
        for (const r of req.requests) {
            assert.equals(MIDTERM_TARGET_FALLBACK_ZH_TW[r.key], r.zhTW);
            assert.isTrue(!/\bAI\b|系統/.test(r.zhTW));
        }
        const lookup = (k: string): string => k;
        const [statLine] = midtermTargetTexts(T0);
        assert.equals(`五維合計要到 ${T0.stat.totalAtLeast}，每一項至少 ${T0.stat.eachAtLeast}`, midtermTargetText(lookup, statLine.key, ...statLine.args));
        assert.equals('X 5', midtermTargetText((k) => (k === 'k' ? 'X {0}' : k), 'k', 5));
        const t = settleMidtermTargets(T0, { stats: stats(10) }, {}).lines;
        for (const l of t) assert.isTrue(!!MIDTERM_TARGET_FALLBACK_ZH_TW[l.key], `${l.key} 沒有後備文字`);
    });

    return suite;
}
