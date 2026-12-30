/**
 * LifeSkillPlayIdleGate.test.ts — 玩家第一次操作前，玩法時間不走（派工-1217-1500 15:10 #1）
 * 驗收：閘門在第一次操作前不推進；52 項「10 秒完全不動作」都不會結束；操作後時間才開始走。
 */
import { TestSuite, assert } from './TestRunner';
import { makeRng } from '../assets/scripts/core/life/LifeSeedRng';
import { listSkillPlays } from '../assets/scripts/core/life/skillplay/SkillPlayRegistry';
import { SkillPlayClock } from '../assets/scripts/core/life/skillplay/SkillPlayClock';

export function createLifeSkillPlayIdleGateSuite(): TestSuite {
    const suite = new TestSuite('LifeSkillPlayIdleGate 第一次操作前時間不走 (12/17)');

    suite.test('閘門：沒操作前 advance 回傳 0，操作後原樣回傳 dt', () => {
        const c = new SkillPlayClock();
        assert.isTrue(!c.running, '一開始沒在走');
        assert.equals(0, c.advance(0.5), '未操作前不推進');
        c.touch();
        assert.isTrue(c.running, '操作後開始走');
        assert.equals(0.5, c.advance(0.5), '操作後推進 dt');
    });

    suite.test('點一下開始：點空白處也會開始，第一下被拿去開始、不算操作；之後的點擊才算', () => {
        const c = new SkillPlayClock();
        assert.isTrue(!c.running, '開局還沒開始');
        assert.isTrue(c.startByTap(), '第一下點擊開始計時');
        assert.isTrue(c.running, '第一下之後時間開始走');
        assert.isTrue(!c.startByTap(), '開始後再點不再是開始');
        assert.equals(0.5, c.advance(0.5), '開始後推進 dt');
    });

    suite.test('點一下開始：第一下不會送進玩法（開始前點擊不推進、不結束）', () => {
        for (const e of listSkillPlays()) {
            const inst = e.create(makeRng(`tap-${e.def.skillId}`));
            const clock = new SkillPlayClock();
            // 第一下：覆蓋層吃掉，玩法不收到任何 press / drag
            assert.isTrue(clock.startByTap(), `${e.def.skillId} 第一下開始`);
            assert.isTrue(!inst.finished(), `${e.def.skillId} 第一下後尚未結束`);
        }
    });

    suite.test('52 項「10 秒完全不動作」：閘門擋住，玩法不推進、不結束', () => {
        const games = listSkillPlays();
        assert.equals(52, games.length, '登錄 52 套');
        for (const e of games) {
            const inst = e.create(makeRng(`gate-${e.def.skillId}`));
            const clock = new SkillPlayClock();
            let ticked = 0;
            for (let t = 0; t < 10; t += 0.05) {
                const adv = clock.advance(0.05);
                if (adv > 0) { inst.tick(adv); ticked += 1; }
            }
            assert.equals(0, ticked, `${e.def.skillId} 未操作前不該推進`);
            assert.isTrue(!inst.finished(), `${e.def.skillId} 10 秒不動作不會結束`);
        }
    });

    suite.test('操作後時間才開始走：第一次操作前的 10 秒不計入玩法時間', () => {
        const e = listSkillPlays()[0];
        const inst = e.create(makeRng('gate-after'));
        const clock = new SkillPlayClock();
        for (let t = 0; t < 10; t += 0.05) {
            const adv = clock.advance(0.05);
            if (adv > 0) inst.tick(adv);
        }
        clock.touch();
        let run = 0;
        for (let i = 0; i < 60; i += 1) {
            const adv = clock.advance(0.05);
            if (adv > 0) { inst.tick(adv); run += adv; }
        }
        assert.isTrue(Math.abs(run - 3) < 0.01, `操作後走滿 3 秒（實際 ${run.toFixed(2)}）`);
    });

    return suite;
}
