/**
 * 總 PM 12/15 C：放招蓄力光出招前 0.15 秒、放招特效 0.5～0.8 秒、爆擊 1.15 倍放大回彈
 */
import { assert, TestSuite } from './TestRunner';
import { castGatherWindow, flashCurveFor, getBattleJuice } from '../assets/scripts/battle/shared/BattleJuice';
import { hitPunchScale } from '../assets/scripts/battle/views/BattlePresentationTiming';

const near = (a: number, b: number, msg: string): void => assert.isTrue(Math.abs(a - b) < 1e-9, `${msg}：期望 ${b}，實際 ${a}`);

export function createBattleCastAndPunchSuite(): TestSuite {
    const suite = new TestSuite('BattleCastAndPunch（放招蓄力光與爆擊回彈）');

    suite.test('蓄力光：0.4 秒蓄力只在最後 0.15 秒亮起（延後 0.25 秒）', () => {
        const w = castGatherWindow(0.4);
        near(w.durSec, 0.15, '光環持續');
        near(w.delaySec, 0.25, '延後開始');
    });

    suite.test('蓄力光：蓄力比 0.15 秒短時從頭亮到尾，不延後', () => {
        const w = castGatherWindow(0.1);
        near(w.durSec, 0.1, '光環持續');
        near(w.delaySec, 0, '延後開始');
    });

    suite.test('放招爆發特效：各 profile 約 0.5～0.8 秒（取 flashSec 與 ringSec×1.15 較大者）', () => {
        const profiles = getBattleJuice().cast.profiles;
        for (const k of ['single', 'area', 'support'] as const) {
            const s = profiles[k];
            const dur = Math.max(s.flashSec, s.ringSec * 1.15);
            assert.isTrue(dur >= 0.5 && dur <= 0.8, `${k} 爆發 ${dur} 秒應在 0.5～0.8`);
        }
    });

    suite.test('爆擊放大回彈：峰值 1.15，結束後回 1；一般命中不放大', () => {
        const crit = flashCurveFor('crit');
        assert.isTrue(!!crit);
        near(hitPunchScale(0, crit), 1, '起點');
        near(hitPunchScale((crit?.punchSec ?? 0.12) / 2, crit), 1.15, '峰值');
        near(hitPunchScale(crit?.punchSec ?? 0.12, crit), 1, '結束');
        near(hitPunchScale(0.06, flashCurveFor('normal')), 1, '一般命中不放大');
    });

    return suite;
}
