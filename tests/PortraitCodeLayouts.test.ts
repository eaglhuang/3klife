import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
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
        assert.equal(l.bottom, 224); // 橫屏 bottom 下限（1920x1080 不變）；小視窗逛逛鈕放大時由 honorBottomLandscape 往上推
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

    suite.test('直屏出征編制：卡片不超出 1080×1920，各區塊都在卡片內且互不重疊', () => {
        type N = { name: string; widget?: { left?: number; top?: number }; width?: number; height?: number; children?: N[] };
        const layout = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/resources/ui-spec/layouts/sortie-setup-main.portrait.json'), 'utf8')) as { root: N };
        const card = layout.root.children!.find((n) => n.name === 'SortieSetupCard')!;
        assert.deepEqual([card.width, card.height], [1080, 1920]);
        const box = (n: N, dx: number, dy: number) => ({ name: n.name, x: dx + n.widget!.left!, y: dy + n.widget!.top!, w: n.width!, h: n.height! });
        const boxes = card.children!.filter((n) => !['BtnRecommend', 'SortieEmptyHint'].includes(n.name))
            .flatMap((n) => n.name === 'SortiePanel' ? n.children!.map((c) => box(c, n.widget!.left!, n.widget!.top!)) : [box(n, 0, 0)]);
        for (const a of boxes) {
            assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= 1080 && a.y + a.h <= 1920, `${a.name} 超出卡片`);
            for (const b of boxes) {
                if (a === b) continue;
                assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.name} 與 ${b.name} 重疊`);
            }
        }
    });

    return suite;
}
