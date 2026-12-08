/**
 * LifeSkillPracticePanelModel.test.ts — 生活技能練習面板狀態機（PROG-2-10555）
 * 覆蓋：熱度區間判定、鍛造敲滿即結束、超時判失敗、釣魚收線推進與斷線、超時仍依進度判定、結束後轉引擎表現摘要。
 */
import { TestSuite, assert } from './TestRunner';
import {
    FISH_PROGRESS_PER_SEC, PRACTICE_DURATION_SEC, SMITH_HEAT_PERIOD_SEC,
    heatAt, isHot, newPracticeRound, practicePerformanceOf, setPracticeHolding, settlementProgress,
    SMITH_TUNE, startPracticeRound, tapPracticeRound, tickPracticeRound, practiceSkillIdOf,
} from '../assets/scripts/ui/life/LifeSkillPracticePanelModel';
import { DEFAULT_LIFE_SKILLS as LIFE_CFG, DEFAULT_LIFE_SKILLS_PROFILE as PROF, findLifeSkillDef, lifeSkillDefs } from '../assets/scripts/core/life/LifeSkills';
import { parseLifeSkillPracticeConfig, resolvePractice } from '../assets/scripts/core/life/LifeSkillPracticeEngine';
import practiceJson from '../assets/resources/data/life-skill-practice-mini.json';
import hotspotsJson from '../assets/resources/data/life-practice-hotspots.json';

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

    suite.test('通用按時機：沿用資料檔節奏與紅區，敲滿 taps 次即結束並回報 timing 表現', () => {
        const t = CFG.games.timing;
        const tune = { taps: t.taps, periodSec: t.periodSec, hotMin: t.hotMin, hotMax: t.hotMax };
        let s = startPracticeRound(newPracticeRound(), 'timing', tune);
        assert.equals('timing', s.game);
        assert.isTrue(isHot(t.periodSec / 4, tune.hotMin, tune.hotMax, tune.periodSec));
        assert.isFalse(isHot(0, tune.hotMin, tune.hotMax, tune.periodSec));
        for (let i = 0; i < t.taps; i++) {
            s = tapPracticeRound({ ...s, elapsedSec: t.periodSec / 4 });
        }
        assert.equals('result', s.phase);
        assert.equals('complete', s.endedBy);
        const perf = practicePerformanceOf(s);
        assert.equals('timing', perf!.game);
        assert.equals(t.taps, (perf as { hits: number }).hits);
    });

    suite.test('通用按時機未傳節奏時退回鍛造預設；非敲擊玩法不接受敲擊', () => {
        const s = startPracticeRound(newPracticeRound(), 'timing');
        assert.equals(SMITH_TUNE, s.tune);
        assert.equals(s, startPracticeRound(s, 'timing'));
        const f = startPracticeRound(newPracticeRound(), 'fishing');
        assert.equals(f, tapPracticeRound(f));
    });

    suite.test('技能鍵解析：smithing／fishing 即自身；timing 缺 skillId 回 null，不產生 undefined 鍵', () => {
        assert.equals('smithing', practiceSkillIdOf('smithing'));
        assert.equals('fishing', practiceSkillIdOf('fishing', null));
        assert.equals('cooking', practiceSkillIdOf('timing', 'cooking'));
        assert.equals(null, practiceSkillIdOf('timing'));
        assert.equals(null, practiceSkillIdOf('timing', '  '));
        assert.equals(null, practiceSkillIdOf('timing', 'undefined'));
        assert.equals(null, practiceSkillIdOf(null));
    });

    suite.test('每個練習熱區入口都能解析到 skillId，且組出的鍵不含 undefined', () => {
        const spots = (hotspotsJson as unknown as { hotspots: Array<{ game: 'smithing' | 'fishing' | 'timing'; skillId?: string }> }).hotspots;
        assert.isTrue(spots.length > 0);
        for (const spot of spots) {
            const id = practiceSkillIdOf(spot.game, spot.skillId);
            assert.isTrue(id !== null && id.length > 0);
            assert.isTrue(findLifeSkillDef(LIFE_CFG, id!) !== undefined);
            assert.isFalse(`life.practice.${id}.name`.includes('undefined'));
        }
    });

    suite.test('第二批技能（自帶 levelExp）：結算進度用該技能曲線，不沿用全域表', () => {
        const second = lifeSkillDefs(LIFE_CFG).find((d) => Array.isArray(d.levelExp) && d.levelExp.length > 0 && d.id !== 'smithing' && d.id !== 'fishing');
        assert.isTrue(second !== undefined);
        const def = findLifeSkillDef(LIFE_CFG, second!.id);
        assert.isTrue(def !== undefined);
        const curve = def!.levelExp!;
        const p = settlementProgress(LIFE_CFG, curve[0] + 5, curve);
        assert.equals(1, p.level);
        assert.equals(5, p.intoLevel);
        assert.equals(curve[1] - curve[0], p.bandSize);
        assert.equals(curve[1] - (curve[0] + 5), p.toNext);
        const top = settlementProgress(LIFE_CFG, curve[curve.length - 1], curve);
        assert.equals(curve.length, top.level);
        assert.isTrue(top.maxed);
    });

    return suite;
}
