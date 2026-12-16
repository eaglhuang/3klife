import assert from 'node:assert/strict';
import { ENTRY_LAYOUT_LANDSCAPE, ENTRY_LAYOUT_PORTRAIT, entryButtonLayout } from '../assets/scripts/ui/core/LobbyEntryLayout';
import { stripCellMetrics } from '../assets/scripts/ui/core/SortieRosterStripMetrics';
import { TestSuite } from './TestRunner';

export function createPortraitCodeLayoutsSuite(): TestSuite {
    const suite = new TestSuite('PortraitCodeLayouts');

    suite.test('橫屏數值鎖定：榮譽牆入口鈕與原本常數逐項相同', () => {
        const l = entryButtonLayout('landscape');
        assert.deepEqual(l, ENTRY_LAYOUT_LANDSCAPE);
        assert.deepEqual(l.button, { width: 168, height: 48, radius: 10 });
        assert.deepEqual(l.hint, { width: 360, height: 28 });
        assert.equal(l.labelFont, 20);
        assert.equal(l.hintFont, 18);
        assert.equal(l.bottom, 224); // 12/16 起上移，不壓出去逛逛
        assert.equal(l.right, 24);
        assert.deepEqual(entryButtonLayout(), l);
    });

    suite.test('直屏：榮譽牆入口鈕高 ≥88、字級 ≥32，且與推進一季（右 400～600）水平不重疊', () => {
        const p = ENTRY_LAYOUT_PORTRAIT;
        assert.ok(p.button.height >= 88);
        assert.ok(p.labelFont >= 32);
        assert.ok(p.hintFont >= 28);
        assert.ok(p.right + p.button.width <= 400, '入口鈕左緣需在推進一季（右 400）之右');
    });

    suite.test('橫屏數值鎖定：出征底部頭像格字級 16／14／12；直屏 ≥24 且姓名 ≥28', () => {
        assert.deepEqual(stripCellMetrics('landscape'), { name: 16, badge: 14, reason: 12 });
        assert.deepEqual(stripCellMetrics(), { name: 16, badge: 14, reason: 12 });
        const p = stripCellMetrics('portrait');
        assert.ok(p.name >= 28 && p.badge >= 24 && p.reason >= 24);
    });

    return suite;
}
