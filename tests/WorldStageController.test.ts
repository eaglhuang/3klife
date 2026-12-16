/**
 * WorldStageController.test.ts — 季度演出事件佇列：順序、計時、跳過、全部略過
 */
import { assert, TestSuite } from './TestRunner';
import {
    WORLD_STAGE_MAX_EVENT_MS,
    WORLD_STAGE_MIN_EVENT_MS,
    WorldStageController,
    worldStageEventDurationMs,
} from '../assets/scripts/core/systems/WorldStageController';

interface Item {
    readonly id: string;
}

function items(...ids: string[]): Item[] {
    return ids.map((id) => ({ id }));
}

/** 固定時長 1000ms 的控制器，方便算數。 */
function fixedController(): WorldStageController<Item> {
    return new WorldStageController<Item>({ durationMs: () => 1000 });
}

export function createWorldStageControllerSuite(): TestSuite {
    const suite = new TestSuite('WorldStageController');

    suite.test('事件依序播放：先開始第一件，時間到才換下一件', () => {
        const c = fixedController();
        const started: string[] = [];
        c.subscribe({ onEventStart: (e) => started.push(e.id) });
        c.load(items('a', 'b', 'c'));
        assert.equals(c.status, 'playing');
        assert.equals(c.current()!.id, 'a');
        c.update(999);
        assert.equals(c.current()!.id, 'a');
        c.update(1);
        assert.equals(c.current()!.id, 'b');
        c.update(1000);
        assert.equals(c.current()!.id, 'c');
        assert.lengthEquals(3, started);
    });

    suite.test('一次大 dt 可以跨過多件事，且不漏件', () => {
        const c = fixedController();
        const ended: string[] = [];
        c.subscribe({ onEventEnd: (e) => ended.push(e.id) });
        c.load(items('a', 'b', 'c'));
        c.update(2500);
        assert.lengthEquals(2, ended);
        assert.equals(c.current()!.id, 'c');
        assert.equals(c.remaining(), 0);
    });

    suite.test('播完最後一件：狀態 done，onFinish 只呼叫一次且 skipped=false', () => {
        const c = fixedController();
        const finishes: boolean[] = [];
        c.subscribe({ onFinish: (skipped) => finishes.push(skipped) });
        c.load(items('a'));
        c.update(1000);
        assert.equals(c.status, 'done');
        assert.equals<unknown>(null, c.current());
        c.update(5000);
        assert.lengthEquals(1, finishes);
        assert.isFalse(finishes[0]);
    });

    suite.test('跳過：目前這件結束，立刻開始下一件，不等計時', () => {
        const c = fixedController();
        c.load(items('a', 'b'));
        c.update(100);
        c.skip();
        assert.equals(c.current()!.id, 'b');
        // 跳過後計時歸零，要重新等滿時長
        c.update(999);
        assert.equals(c.current()!.id, 'b');
    });

    suite.test('跳過最後一件等於播完：done 且 onFinish 為 false（自然結束）', () => {
        const c = fixedController();
        const finishes: boolean[] = [];
        c.subscribe({ onFinish: (s) => finishes.push(s) });
        c.load(items('a'));
        c.skip();
        assert.equals(c.status, 'done');
        assert.isFalse(finishes[0]);
    });

    suite.test('全部略過：立刻結束，之後不再開始任何事件，onFinish 帶 skipped=true', () => {
        const c = fixedController();
        const starts: string[] = [];
        const finishes: boolean[] = [];
        c.subscribe({
            onEventStart: (e) => starts.push(e.id),
            onFinish: (s) => finishes.push(s),
        });
        c.load(items('a', 'b', 'c'));
        c.skipAll();
        assert.equals(c.status, 'done');
        c.update(10000);
        c.skip();
        assert.lengthEquals(1, starts);
        assert.lengthEquals(1, finishes);
        assert.isTrue(finishes[0]);
    });

    suite.test('空佇列：load 後直接 done，不發 onEventStart', () => {
        const c = fixedController();
        let started = 0;
        let finished = 0;
        c.subscribe({ onEventStart: () => started++, onFinish: () => finished++ });
        c.load([]);
        assert.equals(c.status, 'done');
        assert.equals(started, 0);
        assert.equals(finished, 1);
    });

    suite.test('取消訂閱後不再收到通知', () => {
        const c = fixedController();
        let n = 0;
        const off = c.subscribe({ onEventStart: () => n++ });
        c.load(items('a', 'b'));
        off();
        c.update(1000);
        assert.equals(n, 1);
    });

    suite.test('預設時長落在 1.5～2.5 秒，且同一個 id 永遠一樣', () => {
        for (const id of ['wei-attack-1', 'shu-marriage-2', 'nanman-raid', '', 'x']) {
            const d = worldStageEventDurationMs(id);
            assert.inRange(d, WORLD_STAGE_MIN_EVENT_MS, WORLD_STAGE_MAX_EVENT_MS);
            assert.equals(d, worldStageEventDurationMs(id));
        }
    });

    suite.test('沒有注入時長時，控制器依預設公式計時', () => {
        const c = new WorldStageController<Item>();
        c.load(items('evt-1'));
        c.update(worldStageEventDurationMs('evt-1') - 1);
        assert.equals(c.status, 'playing');
        c.update(1);
        assert.equals(c.status, 'done');
    });

    return suite;
}
