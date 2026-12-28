/** 出征編制與俘虜處置的返回鍵在右上角，且不壓到別的節點（依版面 widget 算矩形，不含實機畫面） */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { sortieMarblePanels } from '../assets/scripts/ui/core/SortieMarblePanels';

type Edge = number | string;
interface Spec {
    id?: string; name: string; width?: number; height?: number; children?: Spec[];
    widget?: { top?: Edge; bottom?: Edge; left?: Edge; right?: Edge; hCenter?: boolean; vCenter?: boolean };
}
interface Rect { name: string; node: Spec; path: Spec[]; x: number; y: number; w: number; h: number }

const px = (v: Edge, size: number): number => typeof v === 'string' ? parseFloat(v) / 100 * size : v;

/** 一軸：起點（離父層左緣／上緣）與長度 */
function axis(parent: number, size: number | undefined, start?: Edge, end?: Edge, center?: boolean): [number, number] {
    const length = start !== undefined && end !== undefined ? parent - px(start, parent) - px(end, parent) : size ?? 0;
    if (start !== undefined) return [px(start, parent), length];
    if (end !== undefined) return [parent - px(end, parent) - length, length];
    return [center ? (parent - length) / 2 : 0, length];
}

function layoutRects(node: Spec, box: Rect, out: Rect[]): Rect[] {
    for (const child of node.children ?? []) {
        const w = child.widget ?? {};
        const [x, width] = axis(box.w, child.width, w.left, w.right, w.hCenter);
        const [y, height] = axis(box.h, child.height, w.top, w.bottom, w.vCenter);
        const rect = { name: child.name, node: child, path: [...box.path, node], x: box.x + x, y: box.y + y, w: width, h: height };
        out.push(rect);
        layoutRects(child, rect, out);
    }
    return out;
}

const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function load(file: string): { W: number; H: number; all: Rect[] } {
    const json = JSON.parse(fs.readFileSync(path.resolve(__dirname, `../assets/resources/ui-spec/layouts/${file}.json`), 'utf-8'));
    const W: number = json.canvas.designWidth;
    const H: number = json.canvas.designHeight;
    return { W, H, all: layoutRects(json.root, { name: json.root.name, node: json.root, path: [], x: 0, y: 0, w: W, h: H }, []) };
}

/** 只用來分組、自己不畫東西的節點 */
const GROUPS = ['SortiePanel'];

export function createBackButtonTopRight1228Suite(): TestSuite {
    const suite = new TestSuite('BackButtonTopRight1228');
    for (const [file, id, holderName] of [
        ['sortie-setup-main', 'btnCloseSortie', 'SortieSetupCard'], ['sortie-setup-main.portrait', 'btnCloseSortie', 'SortieSetupCard'],
        ['prisoner-disposal-main', 'btnDispBack', 'DispHeader'], ['prisoner-disposal-main.portrait', 'btnDispBack', 'DispHeader'],
    ]) {
        suite.test(`${file}：返回鍵靠右上角`, () => {
            const { all } = load(file);
            const back = all.find((r) => r.node.id === id)!;
            const holder = all.find((r) => r.name === holderName)!;
            const w = back.node.widget!;
            assert.isTrue(w.right !== undefined && w.left === undefined && w.top !== undefined && w.bottom === undefined, JSON.stringify(w));
            const gapRight = holder.x + holder.w - back.x - back.w;
            const gapTop = back.y - holder.y;
            assert.isTrue(gapRight >= 0 && gapRight <= 40 && gapTop >= 0 && gapTop <= 40, `right=${gapRight} top=${gapTop}`);
        });

        suite.test(`${file}：返回鍵不壓到別的節點`, () => {
            const { all } = load(file);
            const back = all.find((r) => r.node.id === id)!;
            const hit = all.filter((r) => r !== back && !back.path.includes(r.node) && !r.path.includes(back.node)
                && !GROUPS.includes(r.name) && !/Backdrop$/.test(r.name) && overlap(back, r));
            assert.equals('', hit.map((r) => r.name).join(','));
        });
    }

    for (const [file, portrait] of [['sortie-setup-main', false], ['sortie-setup-main.portrait', true]] as const) {
        suite.test(`${file}：返回鍵與「更多」不壓大理石面板的框，也不互壓`, () => {
            const { all } = load(file);
            const card = all.find((r) => r.name === 'SortieSetupCard')!;
            const [back, more] = ['btnCloseSortie', 'btnMore'].map((id) => all.find((r) => r.node.id === id)!);
            assert.isFalse(overlap(back, more), '返回鍵壓到更多');
            for (const p of sortieMarblePanels(portrait)) {
                const panel = { x: card.x + p.x, y: card.y + p.y, w: p.w, h: p.h };
                assert.isFalse(overlap(back, panel), `返回鍵壓到 ${p.name}`);
                assert.isFalse(overlap(more, panel), `更多壓到 ${p.name}`);
            }
        });
    }

    for (const file of ['prisoner-disposal-main', 'prisoner-disposal-main.portrait']) {
        suite.test(`${file}：標題列的字與數字彼此不重疊`, () => {
            const { all } = load(file);
            const items = all.filter((r) => ['btnDispBack', 'dispTitle', 'dispPager', 'dispGold', 'dispTroops'].includes(r.node.id ?? ''));
            assert.equals(5, items.length);
            for (const a of items) for (const b of items) if (a !== b) assert.isFalse(overlap(a, b), `${a.name} 壓到 ${b.name}`);
        });
    }

    return suite;
}
