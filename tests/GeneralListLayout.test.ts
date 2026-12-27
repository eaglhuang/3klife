/**
 * GeneralListLayout.test.ts — 武將列表直屏：名冊不蓋欄頭文字；返回鈕在右上、不壓標題。
 *
 * 鎖住：直屏名冊頂端在欄頭列下面；橫屏與開發工具列也不互蓋；直屏返回鈕右上且與標題不重疊。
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

    suite.test('橫屏名冊接在排序鈕（高 122）下面；開發工具列時也不互蓋', () => {
        for (const dev of [false, true]) {
            const tops = generalListTops(false, dev);
            assert.isTrue(tops.list >= tops.header + 122, `list ${tops.list} header ${tops.header}`);
        }
        assert.equals(134, generalListTops(true, true).header);
    });

    suite.test('直屏名冊版面不含 BtnBack（返回鈕由共用元件貼右上）', () => {
        const file = path.resolve(__dirname, '../assets/resources/ui-spec/layouts/general-list-main.portrait.json');
        const spec = JSON.parse(fs.readFileSync(file, 'utf8')) as { root: SpecNode };
        assert.isTrue(!findNode(spec.root, 'BtnBack'), 'BtnBack 應已移除');
        assert.isTrue(!!findNode(spec.root, 'Title'));
    });

    return suite;
}
