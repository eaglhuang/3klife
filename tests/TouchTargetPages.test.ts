/**
 * 直式熱區 88→122（逐鈕 touchMin）：用大廳、商店、任務詳情的實際直式版面 JSON 算節點矩形，
 * 跑真的 installMinTouchTarget，確認按鈕中心仍命中自己、放大的熱區不蓋到別的可點節點。
 * 版面換算是簡化版 Widget／Layout（沒有引擎）；文字撐高的 label 以 40 估。
 */
import { TestSuite, assert } from './TestRunner';

const DIR = 'assets/resources/ui-spec/layouts/';
const PAGES = ['lobby-city-hub-main.portrait', 'shop-choose-main.portrait', 'lobby-mission-detail-dialog-main.portrait'];
/** 390×844 與 16:9 兩種直式畫面高 */
const HEIGHTS = [1920, 2337];

interface Rect { x: number; y: number; w: number; h: number }
/** y 由上往下 */
interface Placed { name: string; type: string; touchMin?: number; rect: Rect; parent: Placed | null; children: Placed[] }

const read = (name: string): any => JSON.parse(require('fs').readFileSync(`${DIR}${name}.json`, 'utf8'));

function size(value: unknown, parent: number): number | undefined {
    if (typeof value === 'number') return value;
    return typeof value === 'string' && value.endsWith('%') ? parent * parseFloat(value) / 100 : undefined;
}

function contentHeight(spec: any, width: number): number {
    const fixed = size(spec.height, 0);
    if (fixed !== undefined) return fixed;
    const kids: any[] = spec.children ?? [];
    const layout = spec.layout;
    if (!layout || !kids.length) return 40;
    const heights = kids.map(k => contentHeight(k, width));
    const inner = layout.type === 'vertical'
        ? heights.reduce((a, b) => a + b, 0) + (layout.spacing ?? 0) * (kids.length - 1)
        : Math.max(...heights);
    return inner + (layout.paddingTop ?? 0) + (layout.paddingBottom ?? 0);
}

function place(spec: any, rect: Rect, parent: Placed | null): Placed {
    const node: Placed = { name: spec.name, type: spec.type, touchMin: spec.touchMin, rect, parent, children: [] };
    const layout = spec.layout;
    let cx = rect.x + (layout?.paddingLeft ?? 0);
    let cy = rect.y + (layout?.paddingTop ?? 0);
    for (const kid of spec.children ?? []) {
        const g = kid.widget ?? {};
        const w = size(kid.width, rect.w) ?? rect.w - (g.left ?? 0) - (g.right ?? 0);
        const h = size(kid.height, rect.h)
            ?? (g.top !== undefined && g.bottom !== undefined ? rect.h - g.top - g.bottom : contentHeight(kid, w));
        let x = g.left !== undefined ? rect.x + g.left
            : g.right !== undefined ? rect.x + rect.w - g.right - w : rect.x + (rect.w - w) / 2;
        let y = g.top !== undefined ? rect.y + g.top
            : g.bottom !== undefined ? rect.y + rect.h - g.bottom - h : rect.y + (rect.h - h) / 2;
        if (!kid.widget && layout?.type === 'vertical') { y = cy; cy += h + (layout.spacing ?? 0); }
        if (!kid.widget && layout?.type === 'horizontal') { x = cx; cx += w + (layout.spacing ?? 0); }
        node.children.push(place(kid, { x, y, w, h }, node));
    }
    return node;
}

const all = (node: Placed): Placed[] => [node, ...node.children.flatMap(all)];
const isButton = (n: Placed): boolean => n.type === 'button';
/** 同一層畫面：商店確認窗蓋在整頁上，和底下的鈕分開比 */
const layerOf = (n: Placed): string => (n.name === 'ShopConfirm' ? 'confirm' : n.parent ? layerOf(n.parent) : 'page');
const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** 把版面接成假節點（y 朝上、原點在中心錨點），掛上真的熱區 */
function mount(root: Placed): (n: Placed, px: number, py: number) => boolean {
    const cc = require('cc');
    const { installMinTouchTarget } = require('../assets/scripts/ui/core/TouchTargetHitArea');
    const fakes = new Map<Placed, any>();
    const build = (n: Placed, parent: any): any => {
        const contentSize = { width: n.rect.w, height: n.rect.h };
        const anchorPoint = { x: 0.5, y: 0.5 };
        const worldPosition = { x: n.rect.x + n.rect.w / 2, y: -(n.rect.y + n.rect.h / 2) };
        const transform = {
            contentSize, anchorPoint,
            hitTest: (p: { x: number; y: number }) => {
                const left = worldPosition.x - anchorPoint.x * contentSize.width;
                const bottom = worldPosition.y - anchorPoint.y * contentSize.height;
                return p.x >= left && p.x <= left + contentSize.width && p.y >= bottom && p.y <= bottom + contentSize.height;
            },
        };
        const fake: any = {
            active: true, parent, children: [] as any[], worldScale: { x: 1, y: 1 }, worldPosition,
            getComponent: (type: unknown) => (type === cc.Button ? (isButton(n) ? {} : null) : transform),
        };
        fake.children = n.children.map(c => build(c, fake));
        fakes.set(n, fake);
        return fake;
    };
    build(root, null);
    for (const n of all(root).filter(isButton)) installMinTouchTarget(fakes.get(n), undefined, n.touchMin);
    return (n, px, py) => fakes.get(n).getComponent(null).hitTest({ x: px, y: -py });
}

function inPortrait(run: () => void): void {
    const manager = require('../assets/scripts/ui/core/OrientationManager');
    const keep = manager.peekOrientation;
    try { manager.peekOrientation = () => 'portrait'; run(); } finally { manager.peekOrientation = keep; }
}

export function createTouchTargetPagesSuite(): TestSuite {
    const suite = new TestSuite('TouchTargetPages');
    for (const page of PAGES) {
        for (const height of HEIGHTS) {
            suite.test(`${page} @1080×${height}：中心命中自己，放大的熱區不蓋到別的鈕`, () => inPortrait(() => {
                const root = place(read(page).root ?? read(page), { x: 0, y: 0, w: 1080, h: height }, null);
                const hit = mount(root);
                const nodes = all(root);
                assert.isFalse(nodes.some(n => /scroll|list/i.test(n.type)), `${page} 有捲動清單，需另外驗`);
                // OverlayMask 是全螢幕底板，畫在卡片之下
                const buttons = nodes.filter(n => isButton(n) && n.name !== 'OverlayMask');
                assert.isTrue(buttons.length > 0);
                for (const b of buttons) {
                    const peers = buttons.filter(o => o !== b && layerOf(o) === layerOf(b));
                    const mx = b.rect.x + b.rect.w / 2;
                    const my = b.rect.y + b.rect.h / 2;
                    // 後畫的蓋在上面：清單裡最後一個命中的拿到點擊
                    const top = [b, ...peers].sort((a, z) => nodes.indexOf(a) - nodes.indexOf(z)).filter(o => hit(o, mx, my)).pop();
                    assert.equals(b.name, top?.name, `${page} ${b.name} 中心被搶走`);
                    if (!b.touchMin) continue;
                    const half = b.touchMin / 2 - 0.5;
                    const zone: Rect = {
                        x: mx - Math.max(b.rect.w / 2, half), y: my - Math.max(b.rect.h / 2, half),
                        w: Math.max(b.rect.w, half * 2), h: Math.max(b.rect.h, half * 2),
                    };
                    for (const [px, py] of [[mx, zone.y], [mx, zone.y + zone.h], [zone.x, my], [zone.x + zone.w, my]]) {
                        assert.isTrue(hit(b, px, py), `${b.name} 沒放大到 ${b.touchMin}`);
                    }
                    for (const o of peers) assert.isFalse(overlaps(zone, o.rect), `${b.name} 的熱區蓋到 ${o.name}`);
                }
            }));
        }
    }
    suite.test('有開 touchMin 的版面都在上面驗過', () => {
        const fs = require('fs');
        const used = (fs.readdirSync(DIR) as string[]).filter(f => f.endsWith('.json')
            && fs.readFileSync(DIR + f, 'utf8').includes('"touchMin"')).map(f => f.slice(0, -5));
        for (const name of used) assert.isTrue(PAGES.includes(name), `${name} 用了 touchMin 但沒列入本測試`);
        assert.isTrue(used.length > 0);
    });
    return suite;
}
