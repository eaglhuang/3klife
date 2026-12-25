/** SortieTallyEntryLayout.test.ts — the landscape tally overview entry overlaps nothing on the sortie card */
import { assert, TestSuite } from './TestRunner';
import { halfBodyCrop, sortieMarblePanels } from '../assets/scripts/ui/core/SortieMarblePanels';
import * as portraitLayout from '../assets/resources/ui-spec/layouts/sortie-setup-main.portrait.json';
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

    const cardRects = (raw: unknown) => {
        const root = ((raw as { default?: unknown }).default ?? raw) as { root: Node };
        const card = root.root.children!.find((c) => c.name === 'SortieSetupCard')!;
        return { card, all: rects(card, 0, 0, []) };
    };

    for (const [name, raw, portrait] of [['直拿', portraitLayout, true], ['橫拿', layout, false]] as const) {
        suite.test(`${name}：一鍵最佳緊鄰出戰，出戰是最大的按鈕、在右下角`, () => {
            const { card, all } = cardRects(raw);
            const go = all.find((r) => r.id === 'btnConfirmSortie')!;
            const best = all.find((r) => r.id === 'btnBestLineup')!;
            assert.equals(best.y, go.y, '同一排');
            assert.isTrue(go.x - best.x - best.w >= 8 && go.x - best.x - best.w <= 16, '中間沒有別的按鈕');
            assert.isTrue(card.width! - go.x - go.w <= 20 && card.height! - go.y - go.h <= 20, '右下角');
            for (const r of all.filter((o) => o.id.startsWith('btn') && o !== go)) assert.isTrue(r.w * r.h < go.w * go.h, `${r.id} 比出戰大`);
        });

        suite.test(`${name}：大理石面板都在卡片內、彼此不重疊`, () => {
            const { card } = cardRects(raw);
            const panels = sortieMarblePanels(portrait);
            for (const a of panels) {
                assert.isTrue(a.x >= 0 && a.y >= 0 && a.x + a.w <= card.width! && a.y + a.h <= card.height!, a.name);
                for (const b of panels) {
                    if (a !== b) assert.isTrue(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.name} 壓到 ${b.name}`);
                }
            }
        });
    }

    suite.test('全身立繪裁半身：比例跟版位相同、取最上面、不超出原圖', () => {
        for (const source of [{ width: 464, height: 690 }, { width: 1000, height: 1500 }, { width: 200, height: 1400 }]) {
            const crop = halfBodyCrop(source, { width: 214, height: 284 }, 0.56);
            assert.isTrue(Math.abs(crop.w / crop.h - 214 / 284) < 0.01);
            assert.isTrue(crop.y === 0 && crop.x >= 0 && crop.x + crop.w <= source.width && crop.h <= source.height);
        }
    });

    return suite;
}
