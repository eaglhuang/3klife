/**
 * PresentationSkip.test.ts — 戰場演出點一下跳過（回合橫幅與結算停頓，只跳視覺）＋ 前導等待 1 秒（12/05 夜間裁決）
 *
 * 重點：跳過只提前觸發計時；回呼仍照原順序執行、只執行一次，且不影響結算。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    pendingPresentationPauseCount,
    registerPresentationSkipper,
    requestPresentationSkip,
    resetPresentationSkipForTest,
    skippablePause,
    type PresentationPauseHost,
} from '../assets/scripts/battle/shared/PresentationSkip';
import { BATTLE_TURN_FLOW_TIMING } from '../assets/scripts/battle/views/BattlePresentationTiming';

/** 假計時宿主：記錄 scheduleOnce／unschedule，advance 依時間觸發 */
class FakeHost implements PresentationPauseHost {
    public isValid = true;
    public now = 0;
    private queue: Array<{ at: number; fn: () => void }> = [];
    public unscheduled = 0;
    public scheduleOnce(callback: () => void, delaySec: number): void {
        this.queue.push({ at: this.now + delaySec, fn: callback });
    }
    public unschedule(callback: () => void): void {
        this.unscheduled++;
        this.queue = this.queue.filter((item) => item.fn !== callback);
    }
    public advance(sec: number): void {
        const end = this.now + sec;
        for (;;) {
            this.queue.sort((a, b) => a.at - b.at);
            const next = this.queue[0];
            if (!next || next.at > end) break;
            this.queue.shift();
            this.now = next.at;
            next.fn();
        }
        this.now = end;
    }
    public get queued(): number { return this.queue.length; }
}

const root = path.join(__dirname, '..');

export function createPresentationSkipSuite(): TestSuite {
    const suite = new TestSuite('PresentationSkip (戰場演出點擊跳過／前導 1 秒)');

    suite.test('沒有跳過時，結算停頓照時間觸發一次', () => {
        resetPresentationSkipForTest();
        const host = new FakeHost();
        let fired = 0;
        skippablePause(host, 2.3, () => { fired++; });
        host.advance(2.0);
        assert.equals(0, fired);
        host.advance(0.5);
        assert.equals(1, fired);
        assert.equals(0, pendingPresentationPauseCount());
    });

    suite.test('點一下：待中的結算停頓立即觸發，且計時被取消、不會重複觸發', () => {
        resetPresentationSkipForTest();
        const host = new FakeHost();
        let fired = 0;
        skippablePause(host, 2.3, () => { fired++; });
        assert.isTrue(requestPresentationSkip());
        assert.equals(1, fired);
        assert.equals(1, host.unscheduled);
        host.advance(5);
        assert.equals(1, fired);
    });

    suite.test('沒有待跳過的演出時點擊不做事，回傳 false', () => {
        resetPresentationSkipForTest();
        assert.isTrue(!requestPresentationSkip());
    });

    suite.test('跳過不會改變順序：先前的停頓先跑完，後續停頓在下一次點擊才被跳', () => {
        resetPresentationSkipForTest();
        const host = new FakeHost();
        const order: string[] = [];
        skippablePause(host, 2.3, () => {
            order.push('drain-1');
            // 結算第一段完成後才登記下一段（與 TurnFlowManager 一樣的串接）
            skippablePause(host, 2.3, () => order.push('enemy-resolve'));
        });
        requestPresentationSkip();
        assert.equals('drain-1', order[0]);
        // 新登記的第二段不會在同一次點擊內被一起跳過
        assert.equals(1, order.length);
        assert.equals(1, pendingPresentationPauseCount());
        requestPresentationSkip();
        assert.equals('enemy-resolve', order[1]);
        assert.equals(0, pendingPresentationPauseCount());
    });

    suite.test('已銷毀的宿主其停頓會被丟棄，不會觸發舊戰場的回呼', () => {
        resetPresentationSkipForTest();
        const host = new FakeHost();
        let fired = 0;
        skippablePause(host, 2.3, () => { fired++; });
        host.isValid = false;
        requestPresentationSkip();
        assert.equals(0, fired);
        assert.equals(0, pendingPresentationPauseCount());
    });

    suite.test('登記的跳過器（回合橫幅）會被點擊呼叫；取消登記後不再呼叫', () => {
        resetPresentationSkipForTest();
        let calls = 0;
        const unregister = registerPresentationSkipper(() => { calls++; return true; });
        assert.isTrue(requestPresentationSkip());
        assert.equals(1, calls);
        unregister();
        assert.isTrue(!requestPresentationSkip());
        assert.equals(1, calls);
    });

    suite.test('橫幅沒在播（跳過器回 false）時，點擊不算跳過', () => {
        resetPresentationSkipForTest();
        registerPresentationSkipper(() => false);
        assert.isTrue(!requestPresentationSkip());
    });

    suite.test('前導等待：一般戰鬥敵方回合前導為 1 秒', () => {
        assert.equals(1.0, BATTLE_TURN_FLOW_TIMING.enemyThinkingLeadInSec);
    });

    suite.test('回合流程的兩段結算停頓走可跳過的登記，且前導仍走 enemyThinkingLeadSec', () => {
        const flow = fs.readFileSync(path.join(root, 'assets/scripts/battle/views/TurnFlowManager.ts'), 'utf8');
        const pauses = flow.split('skippablePause(this.scene, this.postSubturnBufferSec()').length - 1;
        assert.equals(2, pauses);
        assert.isTrue(flow.includes('}, this.enemyThinkingLeadSec());'));
    });

    suite.test('戰場輸入與橫幅接上跳過（點擊不吞掉）', () => {
        const bridge = fs.readFileSync(path.join(root, 'assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(bridge.includes('requestPresentationSkip();\n    const loc = ev.getLocation();'));
        const banner = fs.readFileSync(path.join(root, 'assets/scripts/ui/components/TurnBannerComposite.ts'), 'utf8');
        assert.isTrue(banner.includes('registerPresentationSkipper(this._skipVisible)'));
    });

    return suite;
}
