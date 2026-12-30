/**
 * 結義堂關閉鈕：右上角（含直屏共用版面）且不蓋住其他按鈕（issue 5484 第二提交，③ 先做結義堂）
 *
 * 鎖住：btnClose 錨在右上（right、top，無 left）；卡片寬 1400 內，關閉鈕矩形與標題、
 * 面板名單與右側詳情區不重疊。
 */
import { assert, TestSuite } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

interface Box { id?: string; widget?: Record<string, number | boolean>; width?: number; height?: number; children?: Box[] }

function readLayout(file: string): Box {
    const abs = path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts', file);
    const json = JSON.parse(fs.readFileSync(abs, "utf8")) as { root: Box };
    return json.root;
}

function findById(node: Box, id: string): Box | null {
    if (node.id === id) return node;
    for (const child of node.children ?? []) {
        const hit = findById(child, id);
        if (hit) return hit;
    }
    return null;
}

function rect(node: Box, cardWidth: number): { x0: number; x1: number; y0: number; y1: number } {
    const w = node.widget ?? {};
    const width = node.width ?? 0;
    const height = node.height ?? 0;
    const x0 = typeof w.left === 'number' ? w.left : cardWidth - (typeof w.right === 'number' ? w.right : 0) - width;
    const y0 = typeof w.top === 'number' ? w.top : 0;
    return { x0, x1: x0 + width, y0, y1: y0 + height };
}

function overlaps(a: { x0: number; x1: number; y0: number; y1: number }, b: { x0: number; x1: number; y0: number; y1: number }): boolean {
    return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

export function createOathHallCloseTopRightSuite(): TestSuite {
    const suite = new TestSuite('OathHallCloseTopRight');

    suite.test('結義堂關閉鈕錨在右上角（無 left）', () => {
        const close = findById(readLayout('oath-hall-main.json'), 'btnClose');
        assert.isTrue(close !== null, '應有 btnClose');
        const w = close!.widget ?? {};
        assert.equals(w.top, 16);
        assert.equals(w.right, 24);
        assert.isTrue(w.left === undefined, '不應再錨左');
    });

    suite.test('結義堂關閉鈕不蓋住標題、名單、詳情區與其他按鈕', () => {
        const root = readLayout('oath-hall-main.json');
        const card = findById(root, 'oathHallCard');
        assert.isTrue(card !== null, '應有卡片');
        const cardWidth = card!.width ?? 0;
        const close = rect(findById(root, 'btnClose')!, cardWidth);
        for (const id of ['oathHallTitle', 'oathLead', 'oathEmpty', 'oathRow0', 'oathRow5', 'oathDetail', 'btnOathBanquet', 'oathNotice']) {
            const node = findById(root, id);
            assert.isTrue(node !== null, `應有 ${id}`);
            assert.isFalse(overlaps(close, rect(node!, cardWidth)), `關閉鈕不應蓋到 ${id}`);
        }
    });

    return suite;
}
