/**
 * BattleDeathCleanup.test.ts — 陣亡節點回收的銷毀清理（PROG-2-10790）
 *
 * 鎖住：
 * - playDeath 的 dissolve 與 labelOpacity tween 目標有記錄，onDestroy 會經 stopDeathTweens 停止；
 * - dissolve 回呼在銷毀後直接返回，且銷毀節點前先檢查 isValid；
 * - 受擊閃白與跳字的 setTimeout 改走 delayTimer，handle 記錄於 pendingDelayTimers，onDestroy 取消；
 * - 演出時間與外觀不變（deathDissolveSec、hitRimFlashMs、valuePopupDelayMs 仍是原常數）。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';

const root = join(__dirname, '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

export function createBattleDeathCleanupSuite(): TestSuite {
    const suite = new TestSuite('BattleDeathCleanup');
    const src = read('assets/scripts/battle/views/UnitRenderer.ts');

    suite.test('playDeath 記錄 dissolve 與 labelOpacity tween 目標', () => {
        assert.isTrue(src.includes('this.deathTweenTargets.set(unitId, [dissolveObj, view.labelOpacity]);'), 'playDeath 未記錄陣亡 tween 目標');
    });

    suite.test('onDestroy 停止陣亡 tween 並取消延遲回呼', () => {
        const m = /onDestroy\(\): void \{([^\n]*)\}/.exec(src);
        assert.isTrue(m !== null, '找不到 onDestroy');
        const body = m ? m[1] : '';
        assert.isTrue(body.includes('this.isDestroyed = true;'), 'onDestroy 未設定 isDestroyed');
        assert.isTrue(body.includes('this.stopDeathTweens();'), 'onDestroy 未停止陣亡 tween');
        assert.isTrue(body.includes('clearTimeout(h)'), 'onDestroy 未取消延遲回呼');
    });

    suite.test('stopDeathTweens 以 target 停止 tween 並清空記錄', () => {
        assert.isTrue(src.includes('Tween.stopAllByTarget(target);'), 'stopDeathTweens 未停止 target');
        assert.isTrue(src.includes('this.deathTweenTargets.clear();'), 'stopDeathTweens 未清空記錄');
    });

    suite.test('dissolve 回呼銷毀後返回，銷毀節點前檢查 isValid', () => {
        assert.isTrue(src.includes('this.deathTweenTargets.delete(unitId);\n        if (this.isDestroyed) return;'), 'dissolve 回呼缺少銷毀後返回');
        assert.isTrue(src.includes('if (view.worldNode.isValid) view.worldNode.destroy();'), 'worldNode 銷毀前未檢查 isValid');
        assert.isTrue(src.includes('if (view.labelNode.isValid) view.labelNode.destroy();'), 'labelNode 銷毀前未檢查 isValid');
    });

    suite.test('受擊閃白與跳字改走 delayTimer，不再裸 setTimeout', () => {
        assert.isTrue(src.includes('this.delayTimer(() => {\n        // 確保仍存在才清空'), '閃白仍用裸 setTimeout');
        assert.isTrue(src.includes('this.delayTimer(() => {\n      const sign = kind === "heal"'), '跳字仍用裸 setTimeout');
        assert.isTrue(src.includes('this.pendingDelayTimers.add(handle);'), 'delayTimer 未記錄 handle');
    });

    suite.test('演出時間常數未改動（不改演出）', () => {
        assert.isTrue(src.includes('this.delayTimer(() => {\n        // 確保仍存在才清空'), '閃白 delayTimer 缺失');
        assert.isTrue(src.includes('}, BATTLE_VISUAL_TIMING.hitRimFlashMs);'), '閃白時間常數被改動');
        assert.isTrue(src.includes('}, BATTLE_VISUAL_TIMING.valuePopupDelayMs);'), '跳字時間常數被改動');
        assert.isTrue(src.includes('.to(BATTLE_VISUAL_TIMING.deathDissolveSec, { val: 1.0 }'), '消融時間被改動');
    });

    return suite;
}
