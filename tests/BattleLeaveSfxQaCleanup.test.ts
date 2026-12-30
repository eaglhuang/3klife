/**
 * BattleLeaveSfxQaCleanup.test.ts — 離場音效計時器與 QA 全域清理（PROG-2-12081 後續）
 *
 * 鎖住：
 * 1. 延後音效經 scheduleBattleSfx 追蹤；cancelBattleSfxTimers 後計時器不再觸發。
 * 2. QA 全域掛鉤只記錄本實例掛上的 key；離場時刪除，不誤刪別人覆寫過的同名 key。
 * 3. 結束回合追蹤陣列上限常數為 200（BattleScene 依此 shift）。
 */
import { assert, TestSuite } from './TestRunner';
import { cancelBattleSfxTimers, pendingBattleSfxTimerCount, scheduleBattleSfx } from '../assets/scripts/battle/shared/BattleSfxTimers';
import {
    QA_BATTLE_HOOK_NAMES,
    QA_END_TURN_TRACE_LIMIT,
    releaseQaGlobals,
    snapshotQaGlobals,
} from '../assets/scripts/core/systems/QaBattleHooks';

export function createBattleLeaveSfxQaCleanupSuite(): TestSuite {
    const suite = new TestSuite('BattleLeaveSfxQaCleanup');

    suite.test('延後音效：觸發後自動移出追蹤表', async () => {
        cancelBattleSfxTimers();
        const fired: string[] = [];
        scheduleBattleSfx(() => fired.push('a'), 1);
        assert.equals(1, pendingBattleSfxTimerCount());
        await new Promise(resolve => setTimeout(resolve, 20));
        assert.equals(1, fired.length);
        assert.equals(0, pendingBattleSfxTimerCount());
    });

    suite.test('離場 cancelBattleSfxTimers：尚未觸發的延後音效全部不再播', async () => {
        cancelBattleSfxTimers();
        const fired: string[] = [];
        scheduleBattleSfx(() => fired.push('a'), 5);
        scheduleBattleSfx(() => fired.push('b'), 10);
        assert.equals(2, pendingBattleSfxTimerCount());
        cancelBattleSfxTimers();
        assert.equals(0, pendingBattleSfxTimerCount());
        await new Promise(resolve => setTimeout(resolve, 30));
        assert.equals(0, fired.length, '離場後不應再出聲');
    });

    suite.test('QA 掛鉤快照：只記錄實際掛上的名稱', () => {
        const target: Record<string, unknown> = { __qaBattleUnits: () => [], __qaForceVictory: () => null, unrelated: 1 };
        const owned = snapshotQaGlobals(target, ['__qaBattleUnits', '__qaForceVictory', '__qaForceDefeat']);
        assert.equals(2, owned.size);
        assert.isTrue(owned.has('__qaBattleUnits'));
        assert.isFalse(owned.has('__qaForceDefeat'));
    });

    suite.test('離場 releaseQaGlobals：刪掉本實例掛的 key，其餘全域不動', () => {
        const target: Record<string, unknown> = { keep: 'x' };
        const names = [...QA_BATTLE_HOOK_NAMES, '__qaBattleUnits'];
        for (const n of names) target[n] = () => null;
        const owned = snapshotQaGlobals(target, names);
        const removed = releaseQaGlobals(target, owned);
        assert.equals(names.length, removed.length);
        for (const n of names) assert.isFalse(n in target, `${n} 應已移除`);
        assert.equals('x', target.keep);
        assert.equals(0, owned.size);
    });

    suite.test('離場 releaseQaGlobals：別的實例已覆寫的同名 key 不誤刪', () => {
        const target: Record<string, unknown> = {};
        target.__qaBattleUnits = () => 'mine';
        const owned = snapshotQaGlobals(target, ['__qaBattleUnits']);
        const theirs = () => 'theirs';
        target.__qaBattleUnits = theirs; // 新一場的實例先掛上
        const removed = releaseQaGlobals(target, owned);
        assert.equals(0, removed.length);
        assert.equals(theirs, target.__qaBattleUnits);
    });

    suite.test('結束回合追蹤陣列上限常數為 200', () => {
        assert.equals(200, QA_END_TURN_TRACE_LIMIT);
    });

    return suite;
}
