/**
 * 學府支援編組直屏手機版面（academy-support-formation-main.portrait）版面測試
 * 檢查：節點 id 與橫屏版一致、390x844／412x892／360x640 不重疊不出界、
 * 候選卡高 ≥ 96、按鈕高 ≥ 60、內文字 ≥ 26、screen 指向直屏版面、skin 齊全。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const RES = path.resolve(__dirname, '../assets/resources');
const SPEC = path.join(RES, 'ui-spec');
const DESIGN_W = 390;
const DESIGN_H = 844;
const DEVICES: Array<[number, number]> = [[390, 844], [412, 892], [360, 640]];
const DECOR = /Backdrop|Frame|Paper|Band|Content|List/;

interface Rect { x: number; y: number; w: number; h: number; name: string; id?: string; type: string; skinSlot?: string; styleSlot?: string; node: LayoutNode }
interface LayoutNode { type: string; name: string; id?: string; widget?: Record<string, number | string>; height?: number; skinSlot?: string; styleSlot?: string; children?: LayoutNode[] }

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function px(v: number | string | undefined, total: number): number {
    if (v === undefined) return 0;
    if (typeof v === 'number') return v;
    return (parseFloat(v) / 100) * total;
}

/** 依 widget 百分比把節點換算成設計座標（父框為 parent） */
function collect(node: LayoutNode, parent: { x: number; y: number; w: number; h: number }, out: Rect[]): void {
    const wd = node.widget ?? {};
    const l = px(wd.left, parent.w);
    const r = px(wd.right, parent.w);
    const t = px(wd.top, parent.h);
    const b = px(wd.bottom, parent.h);
    const w = parent.w - l - r;
    const h = node.height !== undefined ? node.height : parent.h - t - b;
    const rect = { x: parent.x + l, y: parent.y + t, w, h };
    if (node.id || node.name) out.push({ ...rect, name: node.name, id: node.id, type: node.type, skinSlot: node.skinSlot, styleSlot: node.styleSlot, node });
    for (const c of node.children ?? []) collect(c, { x: rect.x, y: rect.y, w: rect.w, h: rect.h }, out);
}

function portraitRoot(): LayoutNode {
    return readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-support-formation-main.portrait.json')).root;
}

function portraitRects(root: LayoutNode = portraitRoot()): Rect[] {
    const out: Rect[] = [];
    collect(root, { x: 0, y: 0, w: DESIGN_W, h: DESIGN_H }, out);
    return out;
}

function allIds(node: LayoutNode, acc: Set<string>): Set<string> {
    if (node.id) acc.add(node.id);
    for (const c of node.children ?? []) allIds(c, acc);
    return acc;
}

function overlap(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function inside(r: Rect, x: number, y: number, w: number, h: number): boolean {
    const e = 0.01;
    return r.x >= x - e && r.y >= y - e && r.x + r.w <= x + w + e && r.y + r.h <= y + h + e;
}

export function createAcademySupportFormationPortraitSuite(): TestSuite {
    const suite = new TestSuite('AcademySupportFormationPortrait');

    suite.test('節點 id 與橫屏版一致（view 的每個 id 直屏版都有）', () => {
        const land = readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-support-formation-main.json'));
        const port = readJson<{ root: LayoutNode }>(path.join(SPEC, 'layouts/academy-support-formation-main.portrait.json'));
        const a = allIds(land.root, new Set<string>());
        const b = allIds(port.root, new Set<string>());
        for (const id of a) assert.isTrue(b.has(id), `直屏版缺 id ${id}`);
        assert.equals(a.size, b.size, 'id 數量一致');
    });

    suite.test('screen 指向直屏版面，skin 含直屏用到的全部 slot', () => {
        const screen = readJson<{ layout: string; layoutPortrait?: string; skin: string }>(path.join(SPEC, 'screens/academy-support-formation-screen.json'));
        assert.equals('academy-support-formation-main', screen.layout);
        assert.equals('academy-support-formation-main.portrait', screen.layoutPortrait);
        const skin = readJson<{ slots: Record<string, { fontSize?: number }> }>(path.join(SPEC, 'skins/academy-support-formation-default.json'));
        for (const r of portraitRects()) {
            if (r.skinSlot) assert.isTrue(r.skinSlot in skin.slots, `skin 缺 ${r.skinSlot}`);
            if (r.styleSlot) assert.isTrue(r.styleSlot in skin.slots, `skin 缺 ${r.styleSlot}`);
        }
    });

    suite.test('直屏內文字 ≥ 26、按鈕高 ≥ 60、候選卡高 ≥ 96', () => {
        const skin = readJson<{ slots: Record<string, { fontSize?: number }> }>(path.join(SPEC, 'skins/academy-support-formation-default.json'));
        const rects = portraitRects();
        for (const r of rects) {
            if (r.type === 'label' && r.styleSlot) {
                assert.isTrue((skin.slots[r.styleSlot].fontSize ?? 0) >= 26, `字級過小 ${r.id} ${r.styleSlot}`);
            }
            if (r.type === 'button') assert.isTrue(r.h >= 59.9, `按鈕過矮 ${r.name} ${r.h}`);
            if (r.id && /^support(Pick(Own|Borrow)\d+)$/.test(r.id)) assert.isTrue(r.h >= 95.9, `候選卡過矮 ${r.id} ${r.h}`);
        }
    });

    suite.test('直屏各解析度：互動元件不出界，非裝飾元件兩兩不重疊', () => {
        const root = portraitRoot();
        const rects = portraitRects(root);
        const siblingsOf = new Map<string, Rect[]>();
        const walk = (node: LayoutNode, parentKey: string): void => {
            const kids = node.children ?? [];
            const key = parentKey + '/' + node.name;
            siblingsOf.set(key, rects.filter((r) => r.node !== node && kids.includes(r.node)));
            for (const c of kids) walk(c, key);
        };
        walk(root, '');
        for (const [dw, dh] of DEVICES) {
            const s = Math.min(dw / DESIGN_W, dh / DESIGN_H);
            const ox = (dw - DESIGN_W * s) / 2;
            const oy = (dh - DESIGN_H * s) / 2;
            for (const r of rects) {
                if (r.type === 'button' && !(r.id && /^supportPick/.test(r.id))) {
                    const dx = ox + r.x * s, dy = oy + r.y * s;
                    assert.isTrue(dx >= 0 && dy >= 0 && dx + r.w * s <= dw + 0.01 && dy + r.h * s <= dh + 0.01, `${dw}x${dh} 出界 ${r.name}`);
                }
            }
        }
        for (const [key, sibs] of siblingsOf) {
            const real = sibs.filter((r) => !DECOR.test(r.name));
            for (let i = 0; i < real.length; i++) {
                for (let j = i + 1; j < real.length; j++) {
                    // 同一父框內兩兄弟不得重疊（捲動內容的列與標題各自獨立）
                    assert.isTrue(!overlap(real[i], real[j]), `重疊 ${key}: ${real[i].name} / ${real[j].name}`);
                }
                assert.isTrue(inside(real[i], 0, 0, DESIGN_W, DESIGN_H) || key.indexOf('SupportCandidateContent') >= 0, `出界 ${real[i].name}`);
            }
        }
    });

    suite.test('候選捲動內容高度涵蓋全部列（最後一列不出內容框）', () => {
        const rects = portraitRects();
        const content = rects.find((r) => r.name === 'SupportCandidateContent');
        assert.isTrue(!!content, '有候選捲動內容');
        for (const r of rects) {
            if (r.id && /^supportPick(Own|Borrow)\d+$/.test(r.id)) {
                assert.isTrue(r.y + r.h <= (content ? content.y + content.h : 0) + 0.01, `列超出內容 ${r.id}`);
            }
        }
    });

    return suite;
}
