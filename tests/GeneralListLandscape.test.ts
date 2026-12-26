/**
 * GeneralListLandscape.test.ts — 名冊橫拿：兩欄卡片、字夠大、轉向後停在同一位武將。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    rosterAnchorIndex, rosterCardSpot, rosterChipWidth, rosterColumns, rosterGridHeight, rosterStatCell,
} from '../assets/scripts/ui/core/GeneralListLayout';
import { TestSuite, assert } from './TestRunner';

const ROOT = path.join(__dirname, '..');
/** 812x375 實拍：1 設計單位＝0.327 CSS px */
const CSS = 0.327;

interface Spec { name?: string; type?: string; fontSize?: number; width?: number; children?: Spec[]; itemTemplate?: Spec }

function flat(node: Spec): Spec[] {
    return [node, ...(node.children ?? []).flatMap(flat), ...(node.itemTemplate ? flat(node.itemTemplate) : [])];
}

export function createGeneralListLandscapeSuite(): TestSuite {
    const suite = new TestSuite('GeneralListLandscape（名冊橫拿兩欄卡片）');
    const grid = { cardW: 890, cardH: 196, gap: 12, pad: 8 };

    suite.test('兩欄卡片左右對稱、不重疊，清單高度包得住最後一張', () => {
        const [a, b, c] = [0, 1, 2].map((i) => rosterCardSpot(i, grid));
        assert.equals(-a.x, b.x);
        assert.isTrue(b.x - a.x >= grid.cardW + grid.gap);
        assert.equals(a.y, b.y);
        assert.equals(grid.cardH + grid.gap, c.y - a.y);
        assert.equals(rosterCardSpot(8, grid).y + grid.cardH / 2 + grid.pad, rosterGridHeight(9, grid));
        assert.equals(0, rosterGridHeight(0, grid));
    });

    suite.test('能力六格不互蓋、不超出卡片', () => {
        for (const w of [890, 1080]) {
            for (let i = 0; i < 6; i++) {
                const cell = rosterStatCell(i, w);
                assert.isTrue(cell.width >= 60, `寬 ${cell.width}`);
                assert.isTrue(cell.left + cell.width <= w - 30, `格 ${i} 壓到框角花`);
                if (i > 0) {
                    const before = rosterStatCell(i - 1, w);
                    assert.isTrue(cell.left - 44 >= before.left + before.width, `格 ${i} 圖示蓋到前一格`);
                }
            }
        }
    });

    suite.test('轉向來回停在同一位附近，不歸零', () => {
        assert.equals(1, rosterColumns(true));
        assert.equals(2, rosterColumns(false));
        assert.equals(6, rosterAnchorIndex(7.4, 2));
        assert.equals(6, rosterAnchorIndex(6, 1));
        assert.equals(0, rosterAnchorIndex(-3, 2));
    });

    suite.test('排序鈕平均分滿，加起來不超出', () => {
        const w = rosterChipWidth(1464, 11, 8);
        assert.isTrue(w * 11 + 80 <= 1464 && w >= 120, `${w}`);
    });

    suite.test('橫屏每個字至少 12 CSS px，排序鈕底與文字一一對應', () => {
        const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/ui-spec/layouts/general-list-main.json'), 'utf8'));
        const nodes = flat(spec.root);
        for (const n of nodes) {
            if (n.type === 'label') assert.isTrue((n.fontSize ?? 0) * CSS >= 12, `${n.name} ${n.fontSize}`);
        }
        const names = (bar: string): string[] => nodes.find((n) => n.name === bar)!.children!.map((c) => c.name!);
        assert.equals(names('ColumnHeaderRow').map((n) => `SortBg${n.replace('Col', '')}`).join(), names('SortButtonBacks').join());
    });

    suite.test('名冊有登記成會自己換版的整頁，開著時才轉得過去', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/components/GeneralListComposite.ts'), 'utf8');
        assert.isTrue(src.includes('markWidePage(this.node)'));
    });

    return suite;
}
