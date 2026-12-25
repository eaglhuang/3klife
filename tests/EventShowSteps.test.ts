import { TestSuite, assert } from './TestRunner';
import {
    EVENT_SHOW_CLEAR_MS, EVENT_SHOW_STEP_MS, buildEventShowSteps, createEventShowState, eventShowClearAlpha,
    currentEventShowStep, eventShowInputFor, isEventShowDone, skipEventShow, tapEventShow, tickEventShow,
} from '../assets/scripts/core/world/EventShowSteps';

export function createEventShowStepsSuite(): TestSuite {
    const suite = new TestSuite('EventShowSteps');

    suite.test('無對手無行軍：跳過行軍與對手步', () => {
        const got = buildEventShowSteps({ hasOpponent: false, hasMarch: false }).join(',');
        assert.equals(got, 'clear,push,firstActor,result,panel');
    });

    suite.test('有行軍有對手：依規格七步順序出場', () => {
        const got = buildEventShowSteps({ hasOpponent: true, hasMarch: true }).join(',');
        assert.equals(got, 'clear,push,firstActor,march,opponent,result,panel');
    });

    suite.test('只有行軍沒有對手：不出現對手步', () => {
        const got = buildEventShowSteps({ hasOpponent: false, hasMarch: true }).join(',');
        assert.equals(got, 'clear,push,firstActor,march,result,panel');
    });

    suite.test('清場步 600ms 自動前進，其餘步 2500ms 自動前進', () => {
        let s = createEventShowState({ hasOpponent: false, hasMarch: false });
        assert.equals(currentEventShowStep(s), 'clear');
        s = tickEventShow(s, EVENT_SHOW_CLEAR_MS - 1);
        assert.equals(currentEventShowStep(s), 'clear');
        s = tickEventShow(s, 1);
        assert.equals(currentEventShowStep(s), 'push');
        s = tickEventShow(s, EVENT_SHOW_STEP_MS - 1);
        assert.equals(currentEventShowStep(s), 'push');
        s = tickEventShow(s, 1);
        assert.equals(currentEventShowStep(s), 'firstActor');
    });

    suite.test('點一下立即前進一步，一次只前進一步', () => {
        let s = createEventShowState({ hasOpponent: true, hasMarch: false });
        s = tapEventShow(s);
        assert.equals(currentEventShowStep(s), 'push');
        s = tickEventShow(s, 5000);
        assert.equals(currentEventShowStep(s), 'firstActor');
    });

    suite.test('走完所有步驟後結束，之後點擊與計時都不再變動', () => {
        let s = createEventShowState({ hasOpponent: false, hasMarch: false });
        for (let i = 0; i < 10; i++) s = tapEventShow(s);
        assert.equals(isEventShowDone(s), true);
        assert.equals(currentEventShowStep(s), null);
        const again = tickEventShow(tapEventShow(s), 9999);
        assert.equals(again.index, s.index);
    });

    suite.test('跳過：任何步驟都直接結束（含 S 級特寫的步驟）', () => {
        const mid = tapEventShow(createEventShowState({ hasOpponent: true, hasMarch: true }));
        const s = skipEventShow(mid);
        assert.equals(isEventShowDone(s), true);
        assert.equals(s.index, s.steps.length);
    });

    suite.test('跳過後再跳過或點擊不出錯', () => {
        const s = skipEventShow(createEventShowState({ hasOpponent: false, hasMarch: false }));
        assert.equals(skipEventShow(s), s);
        assert.equals(tapEventShow(s), s);
    });

    suite.test('清場淡出：0ms 全顯、中途半透明、清場時長到就全淡出並停住', () => {
        assert.equals(eventShowClearAlpha(0), 1);
        assert.equals(eventShowClearAlpha(-5), 1);
        assert.equals(eventShowClearAlpha(EVENT_SHOW_CLEAR_MS / 2), 0.5);
        assert.equals(eventShowClearAlpha(EVENT_SHOW_CLEAR_MS), 0);
        assert.equals(eventShowClearAlpha(EVENT_SHOW_CLEAR_MS * 3), 0);
    });

    suite.test('事件對應：有起訖點才有行軍；對手預設無', () => {
        assert.equals(buildEventShowSteps(eventShowInputFor({ from: 'a', to: 'b' })).join(','), 'clear,push,firstActor,march,result,panel');
        assert.equals(buildEventShowSteps(eventShowInputFor({ from: null, to: 'b' })).join(','), 'clear,push,firstActor,result,panel');
        assert.equals(buildEventShowSteps(eventShowInputFor({ from: 'a', to: 'b' }, true)).join(','), 'clear,push,firstActor,march,opponent,result,panel');
    });

    return suite;
}
