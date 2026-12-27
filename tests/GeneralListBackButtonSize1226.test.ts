/**
 * GeneralListBackButtonSize1226.test.ts — 橫拿名冊返回鈕要點得到（≥44 CSS px）。
 *
 * 倍率取打包版實拍：812x375 上 110x52 的鈕量得 36x17（1 設計單位＝0.327 CSS px）；892x412 依高度等比放大。
 */
import * as fs from 'fs';
import * as path from 'path';
import { BACK_BUTTON_CSS } from '../assets/scripts/ui/kit/UiBackButton';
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

    suite.test('返回鈕改由共用元件掛（44 css），名冊版面 json 不再有 BtnBack', () => {
        const file = path.resolve(__dirname, '../assets/resources/ui-spec/layouts/general-list-main.json');
        const layout = JSON.parse(fs.readFileSync(file, 'utf-8'));
        const root: Spec = layout.root ?? layout;
        assert.isTrue(find(root, 'BtnBack') === null, 'BtnBack 應已移除');
        assert.isTrue(BACK_BUTTON_CSS >= 44, `鈕 ${BACK_BUTTON_CSS} css`);
    });

    return suite;
}
