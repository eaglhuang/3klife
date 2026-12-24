/** SortieTallyEntryLayout.test.ts — the landscape tally overview entry overlaps nothing on the sortie card */
import { assert, TestSuite } from './TestRunner';
import * as layout from '../assets/resources/ui-spec/layouts/sortie-setup-main.json';

interface Node { type: string; id?: string; name: string; width?: number; height?: number; widget?: { left?: number; top?: number }; children?: Node[] }
interface Rect { id: string; x: number; y: number; w: number; h: number }

/** 卡片座標（左上角為原點）下，所有按鈕、文字、頭像與欄位的矩形 */
function rects(node: Node, x: number, y: number, out: Rect[]): Rect[] {
    for (const child of node.children ?? []) {
        const cx = x + (child.widget?.left ?? 0);
        const cy = y + (child.widget?.top ?? 0);
        const group = child.name === 'SortiePanel';
        if (!group && child.width && child.height) out.push({ id: child.id ?? child.name, x: cx, y: cy, w: child.width, h: child.height });
        if (group) rects(child, cx, cy, out);
    }
    return out;
}

export function createSortieTallyEntryLayoutSuite(): TestSuite {
    const suite = new TestSuite('SortieTallyEntryLayout (橫式虎符總覽入口)');

    suite.test('入口在卡片內、高度夠按、不壓任何按鈕或欄位', () => {
        const root = ((layout as unknown as { default?: unknown }).default ?? layout) as unknown as { root: Node };
        const card = root.root.children!.find((c) => c.name === 'SortieSetupCard')!;
        const all = rects(card, 0, 0, []);
        const entry = all.find((r) => r.id === 'btnTallyOverview')!;
        assert.isTrue(!!entry, '入口放在卡片上');
        assert.isTrue(entry.h >= 120 && entry.x + entry.w <= card.width! && entry.y >= 0);
        const hit = all.filter((r) => r !== entry && r.id !== 'sortieEmptyHint'
            && entry.x < r.x + r.w && r.x < entry.x + entry.w && entry.y < r.y + r.h && r.y < entry.y + entry.h);
        assert.equals('', hit.map((r) => r.id).join(','));
    });

    return suite;
}
