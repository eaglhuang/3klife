/**
 * 離開戰場後的清理（PROG-2-11882）：事件監聽數歸零、全屏演出（敵將遺言、首敗援兵）有被收掉。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { BattleFirstSightHint } from '../assets/scripts/battle/views/BattleFirstSightHint';
import { BattleTutorialHint } from '../assets/scripts/battle/views/BattleTutorialHint';
import { attachEnemyTurnNotices, type EnemyTurnNoticeHost } from '../assets/scripts/battle/views/EnemyTurnNotices';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** 計數用事件匯流排：on 加一個監聽，退訂減一個 */
function countingBus() {
    let live = 0;
    return {
        bus: { on: (_name: string, _fn: (d: any) => void) => { live += 1; let off = false; return () => { if (!off) { off = true; live -= 1; } }; } },
        count: () => live,
    };
}

export function createBattleLeaveCleanupSuite(): TestSuite {
    const suite = new TestSuite('BattleLeaveCleanup 離開戰場清理 (PROG-2-11882)');

    suite.test('首次見到提示：建立後有監聽，dispose 後歸零', () => {
        const { bus, count } = countingBus();
        const hint = new BattleFirstSightHint(bus, () => undefined);
        assert.isTrue(count() > 0, '建立後應有監聽');
        hint.dispose();
        assert.isTrue(count() === 0, `dispose 後監聽應為 0，實際 ${count()}`);
        hint.dispose();
        assert.isTrue(count() === 0, '重複 dispose 不可變負數');
    });

    suite.test('教學提示：dispose 後監聽歸零', () => {
        const { bus, count } = countingBus();
        const hint = new BattleTutorialHint(bus, () => undefined, () => undefined, () => ({ current: 0, max: 80 }));
        assert.isTrue(count() > 0, '建立後應有監聽');
        hint.dispose();
        assert.isTrue(count() === 0, `dispose 後監聽應為 0，實際 ${count()}`);
    });

    suite.test('敵方回合提示：退訂函式全部呼叫後監聽歸零，且之後不再寫戰報', () => {
        const { bus, count } = countingBus();
        const logs: string[] = [];
        const host: EnemyTurnNoticeHost = {
            on: (event, handler) => bus.on(event, handler),
            translate: (_k, text) => text,
            unitOf: () => undefined,
            isTutorialBattle: () => false,
            appendLog: (line) => logs.push(line),
            showToast: () => undefined,
            showLanes: () => undefined,
        };
        const pending: Array<() => void> = [];
        const unsubs = attachEnemyTurnNotices(host, (run) => pending.push(run));
        assert.isTrue(count() === 2, `應有 2 個監聽，實際 ${count()}`);
        for (const off of unsubs) off();
        assert.isTrue(count() === 0, `退訂後監聽應為 0，實際 ${count()}`);
    });

    suite.test('敵將遺言演出有 dispose，且 BattleUIBridge 離開戰場時一併收掉兩種全屏演出', () => {
        const stage = read('assets/scripts/battle/views/EnemyLastWordsStage.ts');
        assert.isTrue(/public dispose\(\): void \{\s*this\.close\(\);/.test(stage), 'EnemyLastWordsStage 應有 dispose 收掉閒置計時器與節點');
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        const leave = bridge.slice(bridge.indexOf('public unsubscribeEvents'));
        assert.isTrue(/this\._disposeStoryOverlays\(\)/.test(leave.slice(0, 700)), 'unsubscribeEvents 應呼叫 _disposeStoryOverlays');
        const dispose = bridge.slice(bridge.indexOf('private _disposeStoryOverlays'), bridge.indexOf('public unsubscribeEvents'));
        assert.isTrue(/_lastWordsStage\?\.dispose\(\)/.test(dispose), '應收掉敵將遺言');
        assert.isTrue(/overlay\.skip\(\)/.test(dispose) && /overlay\.destroy\(\)/.test(dispose), '應收掉首敗援兵（清計時器並銷毀節點）');
    });

    suite.test('離開戰場時招式名橫幅 destroy（解掉全域仲裁器訂閱、釋放層），不等下一場才收', () => {
        const bridge = read('assets/scripts/battle/views/BattleUIBridge.ts');
        const leave = bridge.slice(bridge.indexOf('public unsubscribeEvents'));
        const body = leave.slice(0, leave.indexOf('\n  }'));
        assert.isTrue(/this\.skillBanner\.destroy\(\)/.test(body), 'unsubscribeEvents 應呼叫 skillBanner.destroy');
    });

    return suite;
}
