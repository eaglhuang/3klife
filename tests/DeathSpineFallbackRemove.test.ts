/**
 * DeathSpineFallbackRemove.test.ts — 單位死亡時 Spine 殘影回收（PROG-2-10756 附修）
 *
 * 鎖住：playDeath 的 spineUnits.play('fall') 回 false（缺 fall 或骨架尚未載完）時，必須直接 spineUnits.remove(unitId)，
 * 否則站立殘影節點會留到戰鬥 clear。成功路徑（fadeOutAndRemove／scheduleOnce 回收）不得被改動。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';

const root = join(__dirname, '..');
const unitRendererSrc = readFileSync(join(root, 'assets/scripts/battle/views/UnitRenderer.ts'), 'utf8');

/** 取出 playDeath 方法本體（到死亡消融特效註解為止）。 */
function playDeathBody(): string {
    const start = unitRendererSrc.indexOf('public playDeath(unitId: string): void {');
    const end = unitRendererSrc.indexOf('// 死亡消融特效', start);
    return start >= 0 && end > start ? unitRendererSrc.slice(start, end) : '';
}

export function createDeathSpineFallbackRemoveSuite(): TestSuite {
    const suite = new TestSuite('DeathSpineFallbackRemove');

    suite.test('playDeath 找得到方法本體', () => {
        assert.isTrue(playDeathBody().length > 0, '找不到 playDeath 方法本體');
    });

    suite.test('play(fall) 回 false 的分支直接 spineUnits.remove(unitId)', () => {
        const body = playDeathBody();
        const failBranch = /if \(this\.spineUnits\.play\(unitId, 'fall'\)\)[\s\S]*?\} else \{\s*\/\/[^\n]*\n\s*this\.spineUnits\.remove\(unitId\);\s*\}/;
        assert.isTrue(failBranch.test(body), 'play 失敗分支缺少 spineUnits.remove(unitId)');
    });

    suite.test('成功路徑仍走 fadeOutAndRemove 或 scheduleOnce 回收（未被改動）', () => {
        const body = playDeathBody();
        assert.isTrue(body.includes('this.spineUnits.fadeOutAndRemove(unitId, dfx.holdSec, dfx.fadeSec)'), '缺少 fadeOutAndRemove');
        assert.isTrue(body.includes('this.scheduleOnce(() => this.spineUnits.remove(unitId), 1.8)'), '缺少 scheduleOnce 回收');
    });

    return suite;
}
