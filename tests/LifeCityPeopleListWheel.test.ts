/**
 * LifeCityPeopleListWheel.test.ts — 在城名單：滑鼠滾輪可捲、上下界與拖曳同一段夾值、銷毀後解除監聽。
 */
import { TestSuite, assert } from './TestRunner';
import { LifeCityPeopleList, type CityPeopleView, type CityPerson } from '../assets/scripts/ui/life/cocos/LifeCityPeopleList';

type Fake = Record<string, any>;

const W = 1280;
const H = 720;
const WHEEL_EVENT = 'mouse-wheel';

/**
 * 補齊測試用 cc 替身缺的方法（只在測試內打補丁，不改 stub 檔）。
 * 每個案例前打補丁、結束後還原：原本有值就還原原值，原本不存在就 delete（不污染後面的測試）。
 * 回傳還原函式。
 */
function patchStub(): () => void {
    const cc = require('cc') as Fake;
    const Node = cc.Node as Fake;
    const undo: Array<() => void> = [];
    const put = (target: Fake, key: string, value: unknown): void => {
        const had = Object.prototype.hasOwnProperty.call(target, key);
        const prev = target[key];
        undo.push(() => { if (had) target[key] = prev; else delete target[key]; });
        target[key] = value;
    };
    const putIfMissing = (target: Fake, key: string, value: unknown): void => {
        if (!target[key]) put(target, key, value);
    };
    if (!Node.EventType.MOUSE_WHEEL) putIfMissing(Node.EventType, 'MOUSE_WHEEL', WHEEL_EVENT);
    if (!Node.EventType.TOUCH_MOVE) putIfMissing(Node.EventType, 'TOUCH_MOVE', 'touch-move');
    putIfMissing(Node.prototype, 'setPosition', function setPosition(this: Fake, x: number, y: number) {
        this.pos = [x, y];
        this.position = { x, y, z: 0 };
    });
    putIfMissing(Node.prototype, 'emit', function emit(this: Fake, name: string, payload?: unknown) {
        const list = (this._events as Map<string, Array<{ handler: Fake; target: unknown }>>).get(name) ?? [];
        for (const item of list.slice()) item.handler.call(item.target ?? this, payload);
    });
    putIfMissing(Node.prototype, 'addChild', function addChild(this: Fake, n: Fake) { n.parent = this; this.children.push(n); });
    putIfMissing(Node.prototype, 'destroy', function destroy(this: Fake) {
        const p = this.parent as Fake | null;
        if (p) p.children = p.children.filter((c: Fake) => c !== this);
        this.parent = null;
        return true;
    });
    if (!cc.Texture2D?.PixelFormat) {
        put(cc, 'Texture2D', class { static PixelFormat = { RGBA8888: 0 }; reset(): void { /* stub */ } uploadData(): void { /* stub */ } });
    }
    if (cc.Sprite && !cc.Sprite.SizeMode) putIfMissing(cc.Sprite, 'SizeMode', { CUSTOM: 0 });
    if (cc.Mask && !cc.Mask.Type) putIfMissing(cc.Mask, 'Type', { GRAPHICS_RECT: 0 });
    const UiT = cc.UITransform as Fake;
    putIfMissing(UiT.prototype, 'setAnchorPoint', function setAnchorPoint(this: Fake, x: number, y: number) { this.anchorX = x; this.anchorY = y; });
    putIfMissing(Node.prototype, 'getChildByName', function getChildByName(this: Fake, name: string) {
        return this.children.find((c: Fake) => c.name === name) ?? null;
    });
    return () => { for (const u of undo.reverse()) u(); };
}

function people(n: number): CityPerson[] {
    return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `人${i + 1}`, artId: `art${i + 1}`, mark: false }));
}

function build(n: number): { list: LifeCityPeopleList; root: Fake; clip: Fake; content: Fake; baseY: number; wheel: (dy: number) => void; scrollY: () => number; onClose: { count: number }; maxScroll: () => number; rowH: () => number } {
    const parent = new (require('cc').Node as new (name: string) => Fake)('Parent');
    const onClose = { count: 0 };
    const view: CityPeopleView = {
        w: W,
        h: H,
        title: '在城的人',
        people: people(n),
        onPick: () => undefined,
        onClose: () => { onClose.count += 1; },
    };
    const list = new LifeCityPeopleList(parent as never, view);
    const root = list.root as unknown as Fake;
    const panel = root.getChildByName('Panel') as Fake;
    const clip = panel.getChildByName('Clip') as Fake;
    const content = clip.getChildByName('Content') as Fake;
    const clipH = (clip.getComponent(require('cc').UITransform) as Fake).height as number;
    const wheel = (dy: number): void => { clip.emit(WHEEL_EVENT, { getScrollY: () => dy }); };
    const scrollY = (): number => (content.pos as number[])[1];
    const baseY = 0;
    const rowH = (): number => {
        const cells = content.children as Fake[];
        const ys = cells.filter((c) => String(c.name).startsWith('Person_')).map((c) => (c.pos as number[])[1]);
        const top = Math.max(...ys);
        const next = Math.max(...ys.filter((y) => y < top));
        return top - next;
    };
    const maxScroll = (): number => {
        const rows = Math.ceil(n / 2);
        return Math.max(0, rows * rowH() - clipH);
    };
    return { list, root, clip, content, baseY, wheel, scrollY, onClose, maxScroll, rowH };
}

export function createLifeCityPeopleListWheelSuite(): TestSuite {
    const suite = new TestSuite('在城名單滾輪');
    // 每個案例自己打補丁、用 finally 還原，不讓補丁漏到後面的測試
    const test = (name: string, body: () => void): void => {
        suite.test(name, () => {
            const restore = patchStub();
            try { body(); } finally { restore(); }
        });
    };

    test('滾輪往下會捲動名單（原本只支援拖卡片）', () => {
        const g = build(17);
        g.wheel(-120);
        assert.isTrue(g.scrollY() > 0, '滾輪往下後內容應往上移');
    });

    test('17 人滾到底能看到第 17 人，且不超界', () => {
        const g = build(17);
        for (let i = 0; i < 60; i += 1) g.wheel(-120);
        const max = g.maxScroll();
        assert.isTrue(Math.abs(max - g.scrollY()) < 1e-6, '滾到底應停在上界');
        const last = (g.content.children as Fake[]).find((c) => c.name === 'Person_p17') as Fake;
        assert.isTrue(last !== undefined, '找不到第 17 人的卡');
        const clipY = (last.pos as number[])[1] + g.scrollY();
        assert.isTrue(Math.abs(clipY) < 1e-6, `第 17 人應貼齊清單底，實際 ${clipY}`);
    });

    test('往上滾超過頂端會停在 0，不會變負', () => {
        const g = build(17);
        for (let i = 0; i < 60; i += 1) g.wheel(-120);
        for (let i = 0; i < 200; i += 1) g.wheel(120);
        assert.equals(0, g.scrollY(), '滾回頂端應為 0');
    });

    test('滾輪與拖曳共用同一段夾值：拖到底的位置等於滾到底', () => {
        const a = build(17);
        for (let i = 0; i < 60; i += 1) a.wheel(-120);
        const wheelBottom = a.scrollY();
        const b = build(17);
        const card = (b.content.children as Fake[]).find((c) => c.name === 'Person_p1') as Fake;
        card.emit('touch-move', { getUIDelta: () => ({ x: 0, y: 100000 }) });
        assert.isTrue(Math.abs(wheelBottom - b.scrollY()) < 1e-6, '拖曳與滾輪的上界應一致');
    });

    test('關閉後解除滾輪監聽：再滾不動，也不再重複關閉', () => {
        const g = build(17);
        g.wheel(-120);
        const before = g.scrollY();
        g.list.close();
        g.wheel(-120);
        g.wheel(-120);
        assert.isTrue(Math.abs(before - g.scrollY()) < 1e-6, '關閉後不應再改內容位置');
        assert.equals(1, g.onClose.count, 'onClose 只應呼叫一次');
    });
    return suite;
}
