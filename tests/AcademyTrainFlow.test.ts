/**
 * AcademyTrainFlow.test.ts — 學府手機版訓練流程控制器：第一下只選取、第二下或決定才送訓練、演出播完才換新值、演出丟例外不卡、離頁 dispose 後不再回呼。
 */
import { assert, TestSuite } from './TestRunner';
import { AcademyTrainFlow, trainPressOf, type TrainDelta } from '../assets/scripts/ui/coreux/AcademyTrainFlow';
import type { LessonSceneHandle, LessonSceneInput } from '../assets/scripts/ui/coreux/AcademyMobileTypes';

const LESSON = { studentId: 'x' } as unknown as LessonSceneInput;
const DELTAS: TrainDelta[] = [{ stat: 'str', amount: 3 }];

function handleOf(log: { disposed: number }): LessonSceneHandle {
    return { skip: () => { /* 跳過由演出自己呼叫 onDone */ }, dispose: () => { log.disposed++; } };
}

export function createAcademyTrainFlowSuite(): TestSuite {
    const suite = new TestSuite('AcademyTrainFlow (學府訓練流程控制器)');

    suite.test('按鈕分類：課名只是選取，train 才送訓練，其他不算', () => {
        assert.equals('select', trainPressOf('course:str'));
        assert.equals('train', trainPressOf('train'));
        assert.equals('other', trainPressOf('rest'));
        assert.equals('other', trainPressOf('menu'));
    });

    suite.test('第一下點未選的課只選取，沒有待處理的訓練', () => {
        const flow = new AcademyTrainFlow<string, string>();
        const action = 'course:int';
        if (trainPressOf(action) === 'train') flow.arm('S1', null, 'pre');
        assert.isFalse(flow.pending);
    });

    suite.test('第二下或決定送 train：宿主狀態沒變不結算，變了才結算一次', () => {
        const flow = new AcademyTrainFlow<string, string>();
        flow.arm('S1', { turn: 3, failed: false }, 'pre');
        assert.isTrue(flow.pending);
        assert.isTrue(flow.settle('S1', { turn: 3, failed: false }, DELTAS) === null, '同一份狀態不應結算');
        const s = flow.settle('S2', { turn: 4, failed: false }, DELTAS);
        assert.isTrue(!!s, '狀態改變應結算');
        assert.equals('pre', s!.pre as string);
        assert.equals(1, s!.deltas.length);
        assert.isFalse(flow.pending);
        assert.isTrue(flow.settle('S3', null, DELTAS) === null, '結算後沒有待處理');
    });

    suite.test('演出中顯示訓練前資料；演出播完才清掉、只回呼一次', () => {
        const flow = new AcademyTrainFlow<string, string>();
        let onDone = 0;
        let captured: (() => void) | null = null;
        flow.playLesson(LESSON, 'FROZEN', (_i, done) => { captured = done; return handleOf({ disposed: 0 }); }, () => { onDone++; });
        assert.isTrue(flow.lessonActive);
        assert.equals('FROZEN', flow.frozen as string);
        assert.equals(0, onDone);
        captured!();
        assert.isFalse(flow.lessonActive);
        assert.isTrue(flow.frozen === null);
        assert.equals(1, onDone);
        captured!();
        assert.equals(1, onDone, '重複呼叫不再回呼');
    });

    suite.test('跳過與播完同樣結束演出', () => {
        const flow = new AcademyTrainFlow<string, string>();
        const log = { disposed: 0 };
        let onDone = 0;
        flow.playLesson(LESSON, 'F', (_i, done) => { (flow as unknown as { skipFn?: () => void }).skipFn = done; return handleOf(log); }, () => { onDone++; });
        ((flow as unknown as { skipFn: () => void }).skipFn)();
        assert.equals(1, onDone);
        assert.equals(1, log.disposed, '結束時收掉演出節點');
    });

    suite.test('演出開啟就丟例外：當作播完，不卡住', () => {
        const flow = new AcademyTrainFlow<string, string>((_m, _e) => { /* 忽略警告 */ });
        let onDone = 0;
        flow.playLesson(LESSON, 'F', () => { throw new Error('boom'); }, () => { onDone++; });
        assert.equals(1, onDone);
        assert.isFalse(flow.lessonActive);
        assert.isTrue(flow.frozen === null);
    });

    suite.test('演出在開啟時就同步播完：onDone 一次，節點照樣收掉', () => {
        const flow = new AcademyTrainFlow<string, string>();
        const log = { disposed: 0 };
        let onDone = 0;
        flow.playLesson(LESSON, 'F', (_i, done) => { done(); return handleOf(log); }, () => { onDone++; });
        assert.equals(1, onDone);
        assert.isFalse(flow.lessonActive);
        assert.equals(1, log.disposed);
    });

    suite.test('離頁 dispose：收掉演出，之後舊回呼不再觸發 onDone', () => {
        const flow = new AcademyTrainFlow<string, string>();
        const log = { disposed: 0 };
        let onDone = 0;
        let captured: (() => void) | null = null;
        flow.playLesson(LESSON, 'F', (_i, done) => { captured = done; return handleOf(log); }, () => { onDone++; });
        flow.dispose();
        assert.equals(1, log.disposed);
        assert.isFalse(flow.lessonActive);
        assert.isTrue(flow.frozen === null);
        captured!();
        assert.equals(0, onDone);
    });

    suite.test('取消：清掉待處理與演出，不觸發 onDone', () => {
        const flow = new AcademyTrainFlow<string, string>();
        const log = { disposed: 0 };
        let onDone = 0;
        let captured: (() => void) | null = null;
        flow.arm('S1', null, 'pre');
        flow.playLesson(LESSON, 'F', (_i, done) => { captured = done; return handleOf(log); }, () => { onDone++; });
        flow.cancel();
        assert.isFalse(flow.pending);
        assert.isFalse(flow.lessonActive);
        assert.equals(1, log.disposed);
        captured!();
        assert.equals(0, onDone);
    });

    return suite;
}
