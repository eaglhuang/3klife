/**
 * SortieLoadoutGate — 出征編制「本次已確認」旗標（PROG-2-11953，出征編制視窗規格 §7.2）
 */
import { TestSuite, assert } from './TestRunner';
import { SortieLoadoutGate } from '../assets/scripts/shared/BattleEntryParams';

export function createSortieLoadoutGateSuite(): TestSuite {
    const suite = new TestSuite('SortieLoadoutGate (本次已確認旗標 PROG-2-11953)');

    suite.test('沒有關卡（純預覽）不開編制，維持直接進戰場', () => {
        const gate = new SortieLoadoutGate();
        assert.isTrue(!gate.needsLoadout(undefined));
        assert.isTrue(!gate.needsLoadout(null));
    });

    suite.test('非首戰只要有關卡且尚未確認就開編制', () => {
        const gate = new SortieLoadoutGate();
        assert.isTrue(gate.needsLoadout('encounter-002'));
        assert.isTrue(!gate.confirmed);
    });

    suite.test('確認後同一關不再開編制（避免確認→模式選擇→又開編制的無限循環）', () => {
        const gate = new SortieLoadoutGate();
        gate.confirm('encounter-002');
        assert.isTrue(gate.confirmed);
        assert.isTrue(!gate.needsLoadout('encounter-002'));
        // 模式彈窗按返回：旗標保持，仍不重開
        assert.isTrue(!gate.needsLoadout('encounter-002'));
    });

    suite.test('換了關卡旗標失效，重新要開編制', () => {
        const gate = new SortieLoadoutGate();
        gate.confirm('encounter-002');
        assert.isTrue(gate.needsLoadout('encounter-003'));
    });

    suite.test('取消或戰鬥結束 reset 後旗標歸零', () => {
        const gate = new SortieLoadoutGate();
        gate.confirm('encounter-002');
        gate.reset();
        assert.isTrue(!gate.confirmed);
        assert.isTrue(gate.needsLoadout('encounter-002'));
    });

    return suite;
}
