/**
 * LifeSkillPracticePanelModel.test.ts — 生活技能練習面板狀態機（PROG-2-10555）
 * 覆蓋：熱度區間判定、鍛造敲滿即結束、超時判失敗、釣魚收線推進與斷線、超時仍依進度判定、結束後轉引擎表現摘要。
 */
import { TestSuite, assert } from './TestRunner';
import {
    FISH_LEAD_IN_SEC, FISH_PROGRESS_PER_SEC, FISH_TENSION_WARN_AT, PRACTICE_DURATION_SEC, SMITH_HEAT_PERIOD_SEC,
    fishingNoteOf, heatAt, isHot, newPracticeRound, practicePerformanceOf, setPracticeHolding, settlementProgress,
    startPracticeRound, tapPracticeRound, tickPracticeRound,
} from '../assets/scripts/ui/life/LifeSkillPracticePanelModel';
import { DEFAULT_LIFE_SKILLS as LIFE_CFG, DEFAULT_LIFE_SKILLS_PROFILE as PROF } from '../assets/scripts/core/life/LifeSkills';
import { parseLifeSkillPracticeConfig, resolvePractice } from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import practiceJson from '../assets/resources/data/life-skill-practice-mini.json';

const CFG = parseLifeSkillPracticeConfig(practiceJson as unknown);
const HOT_T = SMITH_HEAT_PERIOD_SEC / 4; // 熱度 0.5，位於紅熱區正中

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

    suite.test('釣魚：開局緩衝期間不推進度、不計時間，緩衝後按住才開始收線', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        assert.isTrue(Math.abs(s.readyLeftSec - FISH_LEAD_IN_SEC) < 1e-9);
        s = tickPracticeRound(setPracticeHolding(s, true), FISH_LEAD_IN_SEC);
        assert.equals(0, s.progress);
        assert.equals(0, s.elapsedSec);
        assert.equals(false, s.everHeld);
        s = tickPracticeRound(setPracticeHolding(s, true), 1);
        assert.isTrue(Math.abs(s.progress - FISH_PROGRESS_PER_SEC) < 1e-9);
        assert.equals(true, s.everHeld);
        const held = s;
        s = tickPracticeRound(setPracticeHolding(s, false), 1);
        assert.isTrue(s.tension < held.tension);
    });

    suite.test('釣魚：每 1.5 秒按一下放一下的合理節奏，30 秒內可集滿進度成功', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        const dt = 0.1;
        for (let t = 0; t < PRACTICE_DURATION_SEC && s.phase === 'playing'; t += dt) {
            const holding = Math.floor(t / 1.5) % 2 === 0;
            s = tickPracticeRound(setPracticeHolding(s, holding), dt);
        }
        assert.equals('complete', s.endedBy);
    });

    suite.test('釣魚：連續按住張力滿即斷線，判定為失敗', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        s = tickPracticeRound(setPracticeHolding(s, true), FISH_LEAD_IN_SEC + 4.5);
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
        // 前 2 秒為開局緩衝（吃掉第 1 組），其餘 7 次收線各 1 秒 → 進度 70
        for (let i = 0; i < 8; i++) {
            s = tickPracticeRound(setPracticeHolding(s, true), 1);
            s = tickPracticeRound(setPracticeHolding(s, false), 1);
        }
        s = tickPracticeRound(s, PRACTICE_DURATION_SEC);
        assert.equals('timeout', s.endedBy);
        assert.equals('draw', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('模擬「完全不操作」：開局緩衝後 30 秒超時，張力與進度都是 0，判失敗並說明沒按住', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        let maxTension = 0;
        for (let i = 0; i < 400 && s.phase === 'playing'; i++) {
            s = tickPracticeRound(s, 0.1);
            maxTension = Math.max(maxTension, s.tension);
        }
        assert.equals('timeout', s.endedBy);
        assert.equals(0, s.progress);
        assert.equals(0, maxTension);
        assert.equals('neverHeld', fishingNoteOf(s));
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('模擬「正常操作」（收線 1.5 秒、放開 1.5 秒交替）：30 秒內集滿成功，張力不進預警區', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        const dt = 0.1;
        let wall = 0;
        let maxTension = 0;
        for (let i = 0; i < 400 && s.phase === 'playing'; i++) {
            const holding = Math.floor(wall / 1.5) % 2 === 0;
            s = tickPracticeRound(setPracticeHolding(s, holding), dt);
            wall += dt;
            maxTension = Math.max(maxTension, s.tension);
        }
        assert.equals('complete', s.endedBy);
        assert.isTrue(s.elapsedSec <= PRACTICE_DURATION_SEC);
        assert.isTrue(maxTension < FISH_TENSION_WARN_AT);
        assert.equals('complete', fishingNoteOf(s));
        assert.equals('success', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
    });

    suite.test('模擬「一直按住」：緩衝後約 4 秒張力滿格斷線，說明為張力過高', () => {
        let s = startPracticeRound(newPracticeRound(), 'fishing');
        s = tickPracticeRound(setPracticeHolding(s, true), FISH_LEAD_IN_SEC + 4.5);
        assert.equals('snapped', s.endedBy);
        assert.equals('snapped', fishingNoteOf(s));
        assert.equals('fail', resolvePractice(CFG, practicePerformanceOf(s)!, () => 0).outcome);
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

    suite.test('結算進度：總量與門檻同口徑（累積），本次獲得 +gained 後總量與距離一致', () => {
        const before = settlementProgress(LIFE_CFG, 0);
        const after = settlementProgress(LIFE_CFG, 40);
        assert.equals(0 + 40, after.totalExp);
        assert.equals(LIFE_CFG.levelExp[1], after.nextExp);
        assert.equals(after.nextExp - after.totalExp, after.toNext);
        assert.equals(before.nextExp, LIFE_CFG.levelExp[0]);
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

    return suite;
}
