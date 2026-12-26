/**
 * GeneralListBackButtonSize1226.test.ts — 橫拿名冊返回鈕要點得到（≥44 CSS px）。
 *
 * 倍率取打包版實拍：812x375 上 110x52 的鈕量得 36x17（1 設計單位＝0.327 CSS px）；892x412 依高度等比放大。
 */
import * as fs from 'fs';
import * as path from 'path';
import { generalListTops } from '../assets/scripts/ui/core/GeneralListLayout';
import { TestSuite, assert } from './TestRunner';

interface Spec { name?: string; width?: number; height?: number; widget?: { top?: number; right?: number }; children?: Spec[] }

function find(node: Spec, name: string): Spec | null {
    if (node.name === name) return node;
    for (const child of node.children ?? []) {
        const hit = find(child, name);
        if (hit) return hit;
    }
    return null;
}

export function createGeneralListBackButtonSizeSuite(): TestSuite {
    const suite = new TestSuite('GeneralListBackButtonSize1226（橫拿名冊返回鈕）');

    suite.test('812x375、892x412 換算後寬高都 ≥44，且不蓋到列表列', () => {
        const file = path.resolve(__dirname, '../assets/resources/ui-spec/layouts/general-list-main.json');
        const layout = JSON.parse(fs.readFileSync(file, 'utf-8'));
        const root: Spec = layout.root ?? layout;
        const back = find(root, 'BtnBack')!;
        for (const scale of [0.327, 0.327 * 412 / 375]) {
            assert.isTrue(back.width! * scale >= 44, `寬 ${back.width! * scale}`);
            assert.isTrue(back.height! * scale >= 44, `高 ${back.height! * scale}`);
        }
        const listTop = find(root, 'MainContainer')!.widget!.top! + generalListTops(false, false).list;
        assert.isTrue(back.widget!.top! + back.height! <= listTop, `返回鈕底 ${back.widget!.top! + back.height!} 蓋到列表 ${listTop}`);
    });

    return suite;
}
