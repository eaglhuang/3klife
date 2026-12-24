/**
 * WorkMiniGameTutorial — 第一次玩示範時序純邏輯測試：總長、段落切換、點下時刻、跳過、旗標讀寫。
 */
import { TestSuite, assert as A } from './TestRunner';
import {
    WORK_TUTORIAL_HALF_MS, WORK_TUTORIAL_TAP_MS, WORK_TUTORIAL_TOTAL_MS, createWorkTutorialState,
    isWorkTutorialSeen, markWorkTutorialSeen, skipWorkTutorial, stepWorkTutorial, workTutorialFrame,
    workTutorialStorageKey, type WorkTutorialKind,
} from '../assets/scripts/core/life/work/WorkMiniGameTutorial';

/** 參數順序：實際值在前、期望值在後 */
const assert = { equals: (actual: unknown, expected: unknown) => A.equals(expected, actual), isTrue: A.isTrue };

const KINDS: WorkTutorialKind[] = ['smithy', 'fishing', 'herb', 'tea'];

export function createWorkMiniGameTutorialSuite(): TestSuite {
    const suite = new TestSuite('WorkMiniGameTutorial（打工示範時序）');

    suite.test('示範總長 10 秒，兩段各 5 秒，點下在段內 2.5 秒', () => {
        assert.equals(WORK_TUTORIAL_TOTAL_MS, 10000);
        assert.equals(WORK_TUTORIAL_HALF_MS, 5000);
        assert.equals(WORK_TUTORIAL_TAP_MS, 2500);
    });

    suite.test('開場先播成功段，未點下；點下後顯示 tapAge 0', () => {
        let s = createWorkTutorialState();
        let f = workTutorialFrame(s);
        assert.equals(f.running, true);
        assert.equals(f.side, 'success');
        assert.equals(f.tapped, false);
        assert.equals(f.tapAgeMs, -1);
        s = stepWorkTutorial(s, WORK_TUTORIAL_TAP_MS);
        f = workTutorialFrame(s);
        assert.equals(f.tapped, true);
        assert.equals(f.tapAgeMs, 0);
    });

    suite.test('滿 5 秒切到失敗段，段內進度與點下重新計算', () => {
        let s = createWorkTutorialState();
        s = stepWorkTutorial(s, WORK_TUTORIAL_HALF_MS);
        const f = workTutorialFrame(s);
        assert.equals(f.side, 'fail');
        assert.equals(f.t, 0);
        assert.equals(f.tapped, false);
        s = stepWorkTutorial(s, WORK_TUTORIAL_TAP_MS + 100);
        const g = workTutorialFrame(s);
        assert.equals(g.side, 'fail');
        assert.equals(g.tapped, true);
        assert.equals(g.tapAgeMs, 100);
    });

    suite.test('播滿 10 秒即結束，結束後 running 為 false、side 為 null', () => {
        let s = createWorkTutorialState();
        s = stepWorkTutorial(s, WORK_TUTORIAL_TOTAL_MS - 1);
        assert.equals(s.ended, false);
        s = stepWorkTutorial(s, 1);
        assert.equals(s.ended, true);
        const f = workTutorialFrame(s);
        assert.equals(f.running, false);
        assert.equals(f.side, null);
    });

    suite.test('跳過等同播完；已結束再推進不變', () => {
        const s = skipWorkTutorial(createWorkTutorialState());
        assert.equals(s.ended, true);
        assert.equals(stepWorkTutorial(s, 999), s);
        assert.equals(workTutorialFrame(s).running, false);
    });

    suite.test('dt 為負或 0 不前進；超出總長被夾住', () => {
        const s0 = createWorkTutorialState();
        assert.equals(stepWorkTutorial(s0, -500).elapsedMs, 0);
        assert.equals(stepWorkTutorial(s0, 0).elapsedMs, 0);
        const s = stepWorkTutorial(s0, 99999);
        assert.equals(s.elapsedMs, WORK_TUTORIAL_TOTAL_MS);
    });

    suite.test('同一串 dt 得到同一結果（確定性）', () => {
        const run = () => {
            let s = createWorkTutorialState();
            for (let i = 0; i < 40; i++) s = stepWorkTutorial(s, 250);
            return JSON.stringify(s);
        };
        assert.equals(run(), run());
    });

    suite.test('旗標鍵每種小遊戲各一把，互不相同', () => {
        const keys = KINDS.map(workTutorialStorageKey);
        assert.equals(new Set(keys).size, KINDS.length);
    });

    suite.test('旗標讀寫：寫過才算看過，另一種小遊戲不受影響', () => {
        const store = new Map<string, string>();
        const read = (k: string) => store.get(k) ?? null;
        const write = (k: string, v: string) => { store.set(k, v); };
        assert.equals(isWorkTutorialSeen(read, 'smithy'), false);
        markWorkTutorialSeen(write, 'smithy');
        assert.equals(isWorkTutorialSeen(read, 'smithy'), true);
        assert.equals(isWorkTutorialSeen(read, 'fishing'), false);
    });

    suite.test('讀寫丟例外時靜默：讀取視為未看過，寫入不拋出', () => {
        const boom = () => { throw new Error('storage down'); };
        assert.equals(isWorkTutorialSeen(boom, 'herb'), false);
        markWorkTutorialSeen(boom, 'herb'); // 不應拋出
        assert.isTrue(true);
    });

    return suite;
}
