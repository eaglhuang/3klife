/**
 * LifeSkillPracticePanelModel.test.ts — 生活技能練習面板狀態機（PROG-2-10555）
 * 覆蓋：熱度區間判定、鍛造敲滿即結束、超時判失敗、釣魚收線推進與斷線、超時仍依進度判定、結束後轉引擎表現摘要；
 * 煮食（火候＋失誤上限）、書法（筆數＋墨斷）、藥石（挑味、不可重複、毒草）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    FISH_PROGRESS_PER_SEC, PRACTICE_DURATION_SEC, SMITH_HEAT_PERIOD_SEC,
    heatAt, isHot, newPracticeRound, pickHerbPracticeRound, practicePerformanceOf, setPracticeHolding, settlementProgress,
    startPracticeRound, tapPracticeRound, tickPracticeRound, pourPracticeRound, stopPourPracticeRound,
    packToggleRound, packCommitRound,
} from '../assets/scripts/ui/life/LifeSkillPracticePanelModel';
import type {
    HerbKind, PackPracticeCfg, PourPracticeCfg, PracticeLimits, PracticeRoundState,
} from '../assets/scripts/ui/life/LifeSkillPracticePanelModel';
import { DEFAULT_LIFE_SKILLS as LIFE_CFG, DEFAULT_LIFE_SKILLS_PROFILE as PROF } from '../assets/scripts/core/life/LifeSkills';
import { parseLifeSkillPracticeConfig, resolvePractice } from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import practiceJson from '../assets/resources/data/life-skill-practice-mini.json';
import practiceGamesJson from '../assets/resources/data/life-practice-games.json';

const CFG = parseLifeSkillPracticeConfig(practiceJson as unknown);
const HOT_T = SMITH_HEAT_PERIOD_SEC / 4; // 熱度 0.5，位於紅熱區正中

const GAMES = practiceGamesJson as unknown as {
    limits: PracticeLimits;
    herbs: { kind: HerbKind }[];
};

/** 依序點擊：'h' 在第 i 個週期的紅熱區點、'c' 在第 i 個週期起點（熱度 0，冷區）點；時間只會往前 */
function tapPattern(s: PracticeRoundState, pattern: string): PracticeRoundState {
    let cur = s;
    for (let i = 0; i < pattern.length; i++) {
        const target = i * SMITH_HEAT_PERIOD_SEC + (pattern[i] === 'h' ? HOT_T : 0);
        cur = tickPracticeRound(cur, target - cur.elapsedSec);
        cur = tapPracticeRound(cur);
    }
    return cur;
}

export function createLifeSkillPracticePanelModelSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPracticePanelModel (PROG-2-10555)');

    suite.test('熱度條：中段為紅熱區，起點與峰值不是', () => {
        assert.isTrue(isHot(HOT_T));
        assert.isTrue(Math.abs(heatAt(HOT_T) - 0.5) < 1e-9);
        assert.isFalse(isHot(0));
        assert.isFalse(isHot(SMITH_HEAT_PERIOD_SEC / 2));
    });

    suite.test('鍛造：落在紅熱區的敲擊計入 hotHits，敲滿 5 下即結束', () => {
        let s = startPracticeRound(newPracticeRound(), 'smithing');
        for (let i = 0; i < 5; i++) {
            s = tickPracticeRound(s, HOT_T + i * SMITH_HEAT_PERIOD_SEC - s.elapsedSec);
            s = tapPracticeRound(s);
            if (i < 4) assert.equals('playing', s.phase);
        }
        assert.equals('result', s.phase);
        assert.equals('complete', s.endedBy);
        assert.equals(5, s.hotHits);
        const perf = practicePerformanceOf(s) as { game: string; hits: number };
        assert.equals('smithing', perf.game);
        assert.equals(5, perf.hits);
    });

    suite.test('鍛造：超時未敲滿 5 下依細則判失敗（表現摘要 hits = 0）', () => {
        let s = startPracticeRound(newPracticeRound(), 'smithing');
        s = tapPracticeRound(tickPracticeRound(s, HOT_T));
        s = tickPracticeRound(s, PRACTICE_DURATION_SEC);
        assert.equals('timeout', s.endedBy);
        assert.equals(0, (practicePerformanceOf(s) as { hits: number }).hits);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('釣魚：按住推進度、放開張力回落', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        s = tickPracticeRound(setPracticeHolding(s, true), 1);
        assert.isTrue(Math.abs(s.progress - FISH_PROGRESS_PER_SEC) < 1e-9);
        const held = s;
        s = tickPracticeRound(setPracticeHolding(s, false), 1);
        assert.isTrue(s.tension < held.tension);
    });

    suite.test('釣魚：連續按住張力滿即斷線，判定為失敗', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        s = tickPracticeRound(setPracticeHolding(s, true), 2);
        assert.equals('snapped', s.endedBy);
        const perf = practicePerformanceOf(s) as { game: string; snapped: boolean };
        assert.equals('fishing', perf.game);
        assert.isTrue(perf.snapped);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('釣魚：一按一放交替收線，進度集滿即成功', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        for (let i = 0; i < 40 && s.phase === 'playing'; i++) {
            s = tickPracticeRound(setPracticeHolding(s, true), 1);
            s = tickPracticeRound(setPracticeHolding(s, false), 1);
        }
        assert.equals('complete', s.endedBy);
        assert.equals('success', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('釣魚：超時時依進度判定（50～99 為平手）', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        for (let i = 0; i < 6; i++) {
            s = tickPracticeRound(setPracticeHolding(s, true), 1);
            s = tickPracticeRound(setPracticeHolding(s, false), 1);
        }
        s = tickPracticeRound(s, PRACTICE_DURATION_SEC);
        assert.equals('timeout', s.endedBy);
        assert.equals('draw', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('結算進度：未升級時仍給出本級進度與距下一級還差多少（Lv0 起算）', () => {
        const p = settlementProgress(LIFE_CFG, 10);
        assert.equals(0, p.level);
        assert.equals(false, p.maxed);
        assert.equals(10, p.intoLevel);
        assert.equals(LIFE_CFG.levelExp[0], p.bandSize);
        assert.equals(LIFE_CFG.levelExp[0] - 10, p.toNext);
        assert.isTrue(Math.abs(p.fraction - 10 / LIFE_CFG.levelExp[0]) < 1e-9);
    });

    suite.test('結算進度：跨過門檻後本級從門檻起算，距下一級以下一門檻為準', () => {
        const lo = LIFE_CFG.levelExp[0];
        const hi = LIFE_CFG.levelExp[1];
        const p = settlementProgress(LIFE_CFG, lo + 5);
        assert.equals(1, p.level);
        assert.equals(5, p.intoLevel);
        assert.equals(hi - lo, p.bandSize);
        assert.equals(hi - (lo + 5), p.toNext);
    });

    suite.test('結算進度：已滿級固定 fraction=1、無距離；超過上限不溢出', () => {
        const p = settlementProgress(LIFE_CFG, LIFE_CFG.levelExp[LIFE_CFG.maxLevel - 1] + 999);
        assert.equals(LIFE_CFG.maxLevel, p.level);
        assert.isTrue(p.maxed);
        assert.equals(1, p.fraction);
        assert.equals(0, p.toNext);
    });

    suite.test('未結束前沒有表現摘要；已結束的面板不再接受輸入', () => {
        const s = startPracticeRound(newPracticeRound(), 'smithing');
        assert.equals(null, practicePerformanceOf(s));
        const done = { ...s, phase: 'result' as const, endedBy: 'timeout' as const };
        assert.equals(done, tapPracticeRound(done));
        assert.equals(newPracticeRound().phase, 'pick');
    });

    suite.test('煮食：三次紅熱火候即完成，無失誤判成功', () => {
        let s = startPracticeRound(newPracticeRound(), 'cooking', { limits: GAMES.limits });
        s = tapPattern(s, 'hhh');
        assert.equals('result', s.phase);
        assert.equals('complete', s.endedBy);
        const perf = practicePerformanceOf(s) as { game: string; roundsCleared: number; mistakes: number };
        assert.equals('cooking', perf.game);
        assert.equals(3, perf.roundsCleared);
        assert.equals(0, perf.mistakes);
        assert.equals('success', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('煮食：失誤超過上限即結束並判失敗', () => {
        let s = startPracticeRound(newPracticeRound(), 'cooking', { limits: GAMES.limits });
        s = tapPattern(s, 'ccc');
        assert.equals('result', s.phase);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('煮食：完成三道火候但有一次失誤判平手', () => {
        let s = startPracticeRound(newPracticeRound(), 'cooking', { limits: GAMES.limits });
        s = tapPattern(s, 'hhch');
        assert.equals('complete', s.endedBy);
        assert.equals('draw', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('書法：三筆皆穩即成功；兩筆失筆即墨斷判失敗', () => {
        let ok = startPracticeRound(newPracticeRound(), 'calligraphy', { limits: GAMES.limits });
        ok = tapPattern(ok, 'hhh');
        assert.equals('complete', ok.endedBy);
        assert.equals('success', resolvePractice(CFG, practicePerformanceOf(ok)!, () => 0).outcome);

        let broken = startPracticeRound(newPracticeRound(), 'calligraphy', { limits: GAMES.limits });
        broken = tapPattern(broken, 'cch');
        assert.equals('complete', broken.endedBy);
        const perf = practicePerformanceOf(broken) as { inkBroken: boolean };
        assert.isTrue(perf.inkBroken);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(broken)!, () => 0).outcome);
    });

    suite.test('藥石：挑兩味好藥即成功；同一味不可重複挑', () => {
        const herbs = GAMES.herbs.map((h) => h.kind);
        const goodIdx = herbs.map((k, i) => (k === 'good' ? i : -1)).filter((i) => i >= 0);
        let s = startPracticeRound(newPracticeRound(), 'medicine', { limits: GAMES.limits, herbs });
        s = pickHerbPracticeRound(s, goodIdx[0]);
        s = pickHerbPracticeRound(s, goodIdx[0]);
        assert.equals(1, s.picked.length);
        assert.equals('playing', s.phase);
        s = pickHerbPracticeRound(s, goodIdx[1]);
        assert.equals('complete', s.endedBy);
        assert.equals('success', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('藥石：挑到毒草即判失敗；未給藥材清單時不開局', () => {
        const herbs = GAMES.herbs.map((h) => h.kind);
        const goodIdx = herbs.findIndex((k) => k === 'good');
        const harmIdx = herbs.findIndex((k) => k === 'harmful');
        let s = startPracticeRound(newPracticeRound(), 'medicine', { limits: GAMES.limits, herbs });
        s = pickHerbPracticeRound(s, goodIdx);
        s = pickHerbPracticeRound(s, harmIdx);
        assert.equals('complete', s.endedBy);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);

        const noHerbs = startPracticeRound(newPracticeRound(), 'medicine', { limits: GAMES.limits });
        assert.equals('pick', noHerbs.phase);
        const noLimits = startPracticeRound(newPracticeRound(), 'cooking');
        assert.equals('pick', noLimits.phase);
    });

    // 斟茶：與商店茶館同一套水位分級（cap 100、好 80～94、可 66～100）；加滿 maxPours 次自動收壺
    const TEA: PourPracticeCfg = { cap: 100, good: [80, 94], ok: [66, 100], amount: [11, 21], maxPours: 6 };
    const teaRound = (): PracticeRoundState => startPracticeRound(newPracticeRound(), 'tea', { pour: TEA });

    suite.test('斟茶：水位落在好區段收壺為成功；未給斟茶設定不開局', () => {
        let s = teaRound();
        for (let i = 0; i < 5; i++) s = pourPracticeRound(s, 16); // 80
        assert.equals(80, s.pour);
        assert.equals('playing', s.phase);
        s = stopPourPracticeRound(s);
        assert.equals('complete', s.endedBy);
        assert.equals('success', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
        assert.equals('pick', startPracticeRound(newPracticeRound(), 'tea').phase);
    });

    suite.test('斟茶：水位超過上限即溢出失敗；加滿 maxPours 次以當時水位判定', () => {
        let s = teaRound();
        for (let i = 0; i < 3; i++) s = pourPracticeRound(s, 30); // 90，好區段
        s = pourPracticeRound(s, 30); // 120，溢出
        assert.equals('overflow', s.endedBy);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);

        // 加滿 6 次為 96：不在好區段但在可區段 → 平手，並自動收壺
        let t = teaRound();
        for (let i = 0; i < 6; i++) t = pourPracticeRound(t, 16);
        assert.equals('complete', t.endedBy);
        assert.equals('draw', resolvePractice(CFG, practicePerformanceOf(t)!, () => 0).outcome);
    });

    // 採買：與商店 mkt_grocery 同一套判定（容量 cap、門檻佔最佳總值比例）；此處用四件小品項便於手算
    // 最佳總值：A(2,4)+B(3,5)+D(5,9)=重10、值18；C(4,8)+D(5,9)=重9、值17 → 17/18 ≈ 0.94 落在 ok 區
    const PACK: PackPracticeCfg = {
        items: [{ w: 2, v: 4 }, { w: 3, v: 5 }, { w: 4, v: 8 }, { w: 5, v: 9 }],
        cap: 10,
        ratio: { good: 0.95, ok: 0.8 },
    };
    const packRound = (): PracticeRoundState => startPracticeRound(newPracticeRound(), 'pack', { pack: PACK });

    suite.test('採買：放進最佳組合（總值達最佳）收尾為成功；未給採買設定不開局', () => {
        let s = packRound();
        s = packToggleRound(s, 0);
        s = packToggleRound(s, 1);
        s = packToggleRound(s, 3);
        assert.equals('playing', s.phase);
        s = packCommitRound(s);
        assert.equals('complete', s.endedBy);
        assert.equals('success', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
        assert.equals('pick', startPracticeRound(newPracticeRound(), 'pack').phase);
    });

    suite.test('採買：總值約九成五以下、八成以上為平手；再點一次可拿出品項', () => {
        let s = packRound();
        s = packToggleRound(s, 2);
        s = packToggleRound(s, 3); // 重 9、值 17
        assert.equals('draw', resolvePractice(CFG, practicePerformanceOf(packCommitRound(s))!, () => 0).outcome);
        const back = packToggleRound(packToggleRound(packRound(), 1), 1);
        assert.equals(0, back.basket.length);
    });

    suite.test('採買：放進後超過容量即超重失敗；收尾前超重不會被判成功', () => {
        let s = packRound();
        s = packToggleRound(s, 2); // 4
        s = packToggleRound(s, 3); // 9
        s = packToggleRound(s, 0); // 11 > 10，超重
        assert.equals('overflow', s.endedBy);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('採買：超時未收尾即判失敗', () => {
        let s = packToggleRound(packRound(), 0);
        s = tickPracticeRound(s, PRACTICE_DURATION_SEC);
        assert.equals('timeout', s.endedBy);
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    return suite;
}
