/**
 * GeneralListLayout.test.ts — 武將列表直屏：名冊不蓋欄頭文字；返回鈕在右上、不壓標題。
 *
 * 鎖住：直屏名冊頂端在欄頭列下面；橫屏與開發工具列的數值不變；直屏返回鈕右上且與標題不重疊。
 */
import * as fs from 'fs';
import * as path from 'path';
import { generalListTops } from '../assets/scripts/ui/core/GeneralListLayout';
import { TestSuite, assert } from './TestRunner';

interface SpecNode {
    name?: string;
    widget?: { top?: number; left?: number; right?: number };
    width?: number;
    height?: number;
    children?: SpecNode[];
}

function findNode(node: SpecNode, name: string): SpecNode | null {
    if (node.name === name) return node;
    for (const child of node.children ?? []) {
        const hit = findNode(child, name);
        if (hit) return hit;
    }
    return null;
}

export function createGeneralListLayoutSuite(): TestSuite {
    const suite = new TestSuite('GeneralListLayout (武將列表直屏版面)');

    suite.test('直屏名冊頂端在欄頭列（16 + 高 122）下面，不再蓋住欄頭文字', () => {
        const tops = generalListTops(true, false);
        assert.isTrue(tops.list >= tops.header + 122, `list ${tops.list} header ${tops.header}`);
    });

    suite.test('橫屏與開發工具列的頂端數值維持原樣', () => {
        assert.equals(24, generalListTops(false, false).header);
        assert.equals(68, generalListTops(false, false).list);
        assert.equals(134, generalListTops(true, true).header);
        assert.equals(178, generalListTops(false, true).list);
        assert.equals(178, generalListTops(true, true).list);
    });

    suite.test('直屏返回鈕貼右上，且不與標題重疊', () => {
        const file = path.resolve(__dirname, '../assets/resources/ui-spec/layouts/general-list-main.portrait.json');
        const spec = JSON.parse(fs.readFileSync(file, 'utf8')) as { root: SpecNode };
        const back = findNode(spec.root, 'BtnBack');
        const title = findNode(spec.root, 'Title');
        assert.isTrue(!!back && !!title);
        assert.equals(24, back!.widget?.top);
        assert.equals(24, back!.widget?.right);
        assert.isTrue(back!.widget?.left === undefined, '返回鈕不再靠左');
        // 412 css 寬手機、設計寬 1080：44 css 高 ≈ 115 設計單位
        assert.isTrue((back!.height ?? 0) >= 44 * 1080 / 412, '鈕高 ≥ 44 css');
        const backLeft = 1080 - (back!.widget?.right ?? 0) - (back!.width ?? 0);
        const titleRight = (title!.widget?.left ?? 0) + (title!.width ?? 0);
        assert.isTrue(titleRight <= backLeft, `title right ${titleRight} back left ${backLeft}`);
    });

    return suite;
}
