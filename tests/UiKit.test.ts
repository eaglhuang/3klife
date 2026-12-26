/**
 * UiKit.test.ts — 共用 UI 元件接口 v0.2：按下判定、彈窗排版與排隊、掛載後的事件（PROG-2-12785）。
 */
import { Node, ScrollView, SpriteFrame, UITransform } from 'cc';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { mountUiButton } from '../assets/scripts/ui/kit/UiButton';
import {
    isUiButtonId, uiBadgeText, uiButtonTap, uiPopupLayout, uiSafeInsets, UiOverlayGate, UI_KIT, type UiBox,
} from '../assets/scripts/ui/kit/UiKitLogic';
import type { UiButtonEvent, UiButtonView, UiPopupEvent, UiPopupView, UiText } from '../assets/scripts/ui/kit/UiKitTypes';
import type { HubArtPort, HubEvent, HubSection } from '../assets/scripts/ui/kit/UiHubTypes';
import { mountUiPopup, uiConfirm } from '../assets/scripts/ui/kit/UiPopup';
import { mountSceneHub } from '../assets/scripts/ui/kit/UiSceneHub';
import { mountUiLoading, showUiToast, uiRewardPort } from '../assets/scripts/ui/kit/UiStatus';
import { mountTallyCard } from '../assets/scripts/ui/kit/UiTallyCard';
import type { TallyCardEvent, TallyCardView } from '../assets/scripts/ui/kit/UiTallyTypes';
import { assert, TestSuite } from './TestRunner';

const text = (literal: string): UiText => ({ literal });
const button = (extra: Partial<UiButtonView> = {}): UiButtonView => ({ id: 'demo.go', role: 'primary', text: text('出征'), ...extra });
const ZERO = { left: 0, right: 0, top: 0, bottom: 0 };
const PORTRAIT = { host: { width: 1080, height: 2338 }, css: 375 / 1080 };
const LANDSCAPE = { host: { width: 2338, height: 1080 }, css: 375 / 1080 };

function host(): Node {
    const node = new Node('Host');
    node.addComponent(UITransform).setContentSize(1080, 2338);
    return node;
}
const tap = (node: Node): void => { node.emit(Node.EventType.TOUCH_START); node.emit(Node.EventType.TOUCH_END); };

type Loose = Record<string, unknown>;
interface FakeNode { name: string; children: FakeNode[]; __parent?: FakeNode | null; parent: FakeNode | null; isValid: boolean; position: { x: number; y: number }; emit(event: string): void }

/** 共用替身沒有父子、位置、銷毀這幾樣；只在這支測試裡補，跑完還原 */
export async function withNodes(run: () => void | Promise<void>): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const cc = require('cc') as { Node: { prototype: object }; Color: { prototype: object }; Graphics: { prototype: object }; UITransform: { prototype: object }; tween: unknown };
    const undo: Array<() => void> = [];
    const patch = (target: object, extra: PropertyDescriptorMap): void => {
        for (const key of Object.keys(extra)) {
            const old = Object.getOwnPropertyDescriptor(target, key);
            Object.defineProperty(target, key, { configurable: true, ...extra[key] });
            undo.push(() => { if (old) Object.defineProperty(target, key, old); else Reflect.deleteProperty(target, key); });
        }
    };
    const method = (value: unknown): PropertyDescriptor => ({ value, writable: true });
    const nothing = method(() => undefined);
    patch(cc.Node.prototype, {
        parent: {
            get(this: FakeNode) { return this.__parent ?? null; },
            set(this: FakeNode, next: FakeNode | null) {
                const old = this.__parent;
                if (old) old.children = old.children.filter((c) => c !== this);
                this.__parent = next;
                next?.children.push(this);
            },
        },
        isValid: method(true),
        setPosition: method(function (this: FakeNode, x: number, y: number) { this.position = { x, y }; }),
        setScale: nothing, setSiblingIndex: nothing,
        addChild: method(function (this: Node, next: Node) { next.parent = this; }),
        hasEventListener: method(() => true),
        destroy: method(function (this: FakeNode) {
            if (!this.isValid) return;
            this.isValid = false;
            for (const c of [...this.children]) (c as unknown as Node).destroy();
            this.emit('node-destroyed');
            this.parent = null;
        }),
    });
    patch(cc.Color.prototype, { fromHEX: method(function (this: object) { return this; }) });
    patch(cc.Graphics.prototype, { clear: nothing, circle: nothing, arc: nothing, stroke: nothing, moveTo: nothing, lineTo: nothing });
    patch(cc.UITransform.prototype, { setAnchorPoint: nothing });
    // 不讓延遲立刻跑完，才測得到「一秒內不出現」
    const idle: Loose = {};
    for (const name of ['delay', 'call', 'by', 'repeatForever', 'start']) idle[name] = () => idle;
    const oldTween = cc.tween;
    cc.tween = () => idle;
    undo.push(() => { cc.tween = oldTween; });
    try { await run(); } finally { undo.reverse().forEach((f) => f()); }
}
const child = (root: Node, name: string): Node => {
    const hit = root.children.find((c) => c.name === name);
    if (!hit) throw new Error(`找不到 ${name}`);
    return hit;
};

export function createUiKitSuite(): TestSuite {
    const suite = new TestSuite('UiKit（共用 UI 元件接口 v0.2 PROG-2-12785）');

    suite.test('按下判定：停用、鎖定、買不起都發 blocked 帶原因；等待中不發；長按要開才算', () => {
        const why = (view: UiButtonView): string => { const e = uiButtonTap(view); return e?.type === 'blocked' ? e.why : e?.type ?? 'none'; };
        const price = { name: text('銀兩'), amount: 100, affordable: false };
        assert.equals('press', why(button()));
        assert.equals('disabled', why(button({ state: { kind: 'disabled' } })));
        assert.equals('locked', why(button({ state: { kind: 'locked', reason: text('三級開放') } })));
        assert.equals('unaffordable', why(button({ price })));
        assert.equals('locked', why(button({ price, state: { kind: 'locked', reason: text('三級開放') } })));
        assert.equals('none', why(button({ state: { kind: 'busy' } })));
        assert.equals('press|longPress', `${uiButtonTap(button(), true)?.type}|${uiButtonTap(button({ longPress: true }), true)?.type}`);
    });

    suite.test('按鈕代號是「畫面.鈕名」；角標最多 99+', () => {
        assert.isTrue(isUiButtonId('lobby.sortie') && isUiButtonId('lobby.more.prison'));
        for (const bad of ['sortie', 'lobby.', 'Lobby.sortie', 'lobby.出征', 'lobby sortie']) assert.isFalse(isUiButtonId(bad), bad);
        assert.equals('0|7|99|99+', [-1, 7, 99, 100].map(uiBadgeText).join('|'));
    });

    suite.test('安全區：手機直拿上47下34、橫拿左右47下21；裝置回報較大取較大；平板照裝置', () => {
        const css = (i: typeof ZERO, s: number): string => [i.left, i.right, i.top, i.bottom].map((v) => Math.round(v * s)).join(',');
        assert.equals('0,0,47,34', css(uiSafeInsets(PORTRAIT.host, ZERO, PORTRAIT.css), PORTRAIT.css));
        assert.equals('47,47,0,21', css(uiSafeInsets(LANDSCAPE.host, ZERO, LANDSCAPE.css), LANDSCAPE.css));
        assert.equals(200, uiSafeInsets(PORTRAIT.host, { ...ZERO, top: 200 }, PORTRAIT.css).top);
        assert.equals('0,0,0,0', css(uiSafeInsets({ width: 1920, height: 1080 }, ZERO, 1), 1));
    });

    suite.test('彈窗排版：各尺寸、直橫、0～3 顆鈕都在安全區內、互不重疊、按鈕 44 以上', () => {
        const errors: string[] = [];
        for (const [name, s] of [['直', PORTRAIT], ['橫', LANDSCAPE]] as const) {
            const safe = uiSafeInsets(s.host, ZERO, s.css);
            for (const size of ['small', 'medium', 'full'] as const) for (let n = 0; n <= 3; n++) for (const back of [false, true]) {
                const view: UiPopupView = { key: 'k', size, title: text('標題'), close: { corner: true, mask: true }, back, help: text('說明'), buttons: Array.from({ length: n }, () => button()) };
                const l = uiPopupLayout(s.host, safe, s.css, view);
                const tag = `${name}${size}${n}${back}`;
                const boxes = [l.title, l.content, l.corner, l.help, l.back, ...l.buttons].filter((b): b is UiBox => !!b);
                for (const b of boxes) if (!inside(b, l.panel)) errors.push(`${tag} 超出面板`);
                boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => { if (overlap(a, b)) errors.push(`${tag} 重疊`); }));
                for (const b of [l.corner!, l.help!, ...l.buttons]) if (Math.min(b.w, b.h) * s.css < UI_KIT.touch - 0.01) errors.push(`${tag} 按鈕太小`);
                if (l.content.h * s.css < 40) errors.push(`${tag} 內容區只剩 ${Math.round(l.content.h * s.css)}`);
                const area = { x: (safe.left - safe.right) / 2, y: (safe.bottom - safe.top) / 2, w: s.host.width - safe.left - safe.right, h: s.host.height - safe.top - safe.bottom };
                if (!inside(l.panel, area)) errors.push(`${tag} 超出安全區`);
            }
        }
        assert.equals('', errors.slice(0, 8).join('\n'));
    });

    suite.test('排隊：同時一層確認框；確認框開著時新彈窗等；領獎排最後；取消排隊不會再開', () => {
        const gate = new UiOverlayGate();
        const log: string[] = [];
        const ask = (kind: 'confirm' | 'popup' | 'reward', name: string): (() => void) => gate.request(kind, () => log.push(name));
        const popup = ask('popup', '窗1');
        ask('reward', '領獎');
        const c1 = ask('confirm', '確認1');
        const c2 = ask('confirm', '確認2');
        const late = ask('popup', '窗2');
        const cancelled = ask('popup', '窗3');
        cancelled();
        assert.equals('窗1,確認1', log.join());
        c1();
        c1();
        assert.equals('窗1,確認1,確認2', log.join());
        c2();
        assert.equals('窗1,確認1,確認2,窗2', log.join());
        popup();
        late();
        assert.equals('窗1,確認1,確認2,窗2,領獎', log.join());
    });

    suite.test('掛上的按鈕：點一下發一次；更新後照新狀態；銷毀後不再發', () => withNodes(() => {
        const events: UiButtonEvent[] = [];
        const handle = mountUiButton(host(), button(), (e) => events.push(e));
        handle.place(0, 0, 300, 20);
        assert.isTrue(handle.node.getComponent(UITransform)!.height > 20, '高度沒有撐到下限');
        tap(handle.node);
        handle.update(button({ state: { kind: 'locked', reason: text('三級開放') } }));
        tap(handle.node);
        handle.destroy();
        handle.destroy();
        tap(handle.node);
        assert.equals('press,blocked', events.map((e) => e.type).join());
    }));

    suite.test('掛上的彈窗：同鍵只開一個；點遮罩只在允許時關；事件由畫面決定要不要關', () => withNodes(() => {
        const parent = host();
        const events: UiPopupEvent[] = [];
        const view: UiPopupView = { key: 'test.popup', size: 'small', title: text('標題'), close: { corner: true, mask: false }, buttons: [button()] };
        const popup = mountUiPopup(parent, view, (e) => events.push(e));
        assert.isTrue(popup === mountUiPopup(parent, view, () => undefined));
        assert.isTrue(popup.node.active);
        popup.node.emit(Node.EventType.TOUCH_END);
        popup.update({ ...view, close: { corner: true, mask: true } });
        popup.node.emit(Node.EventType.TOUCH_END);
        child(popup.node, 'Close').emit(Node.EventType.TOUCH_END);
        assert.equals('mask,corner', events.map((e) => (e.type === 'close' ? e.by : '')).filter(Boolean).join());
        popup.destroy();
        const again = mountUiPopup(parent, view, () => undefined);
        assert.isFalse(again === popup);
        again.destroy();
    }));

    suite.test('確認框：確認、取消、畫面被關各回一次；危險時確認在左、取消是主鈕', () => withNodes(async () => {
        const parent = host();
        const view = { key: 'test.confirm', title: text('放棄'), body: text('確定要放棄嗎？'), confirm: text('放棄'), cancel: text('取消'), tone: 'danger' } as const;
        const open = (): { result: Promise<string>; node: Node } => {
            const result = uiConfirm(parent, view);
            assert.isTrue(result === uiConfirm(parent, view), '同鍵應回同一個結果');
            return { result, node: parent.children.filter((c) => c.name === 'UiPopup:confirm:test.confirm' && c.isValid).slice(-1)[0] };
        };
        let box = open();
        const yes = child(box.node, 'UiButton:confirm.yes');
        const no = child(box.node, 'UiButton:confirm.no');
        assert.isTrue(yes.position.x < no.position.x);
        tap(yes);
        assert.equals('confirm', await box.result);
        box = open();
        tap(child(box.node, 'UiButton:confirm.no'));
        assert.equals('cancel', await box.result);
        box = open();
        parent.destroy();
        assert.equals('dismissed', await box.result);
    }));

    suite.test('領獎：彈窗開著時等它，關掉才開；失敗也會放行下一個', () => withNodes(async () => {
        const parent = host();
        const popup = mountUiPopup(parent, { key: 'test.reward', size: 'small', title: text('標題'), close: { corner: true, mask: true } }, () => undefined);
        const shown: string[] = [];
        const port = uiRewardPort<string>({ show: async (n) => { shown.push(n); if (n === '壞') throw new Error('壞'); } });
        const bad = port.show('壞').catch(() => '丟出');
        const good = port.show('好');
        await Promise.resolve();
        assert.equals('true|', `${port.busy}|${shown.join()}`);
        popup.destroy();
        assert.equals('丟出', await bad);
        await good;
        assert.equals('false|壞,好', `${port.busy}|${shown.join()}`);
    }));

    suite.test('載入失敗立刻出現重試鈕，按了發事件；提示條照接口轉成事件', () => withNodes(() => {
        const parent = host();
        const events: UiButtonEvent[] = [];
        const loading = mountUiLoading(parent, { scope: 'screen', state: { kind: 'loading', text: text('讀取中') } }, (e) => events.push(e));
        const root = child(parent, 'UiLoading');
        assert.isFalse(child(root, 'Plate').active, '一秒內不該出現');
        loading.update({ scope: 'screen', state: { kind: 'failed', reason: text('連不上'), retry: button({ id: 'loading.retry' }) } });
        assert.isTrue(child(root, 'Plate').active);
        tap(child(root, 'UiButton:loading.retry'));
        assert.equals('loading.retry', events[0]?.id);
        loading.destroy();

        const seen: Array<{ message: string; key?: string }> = [];
        const listen = (p?: { message: string; key?: string }): void => { if (p) seen.push(p); };
        services().event.on('SHOW_TOAST', listen);
        showUiToast({ key: 'a', text: text('存好了') });
        services().event.off('SHOW_TOAST', listen);
        assert.equals('存好了|a', `${seen[0]?.message}|${seen[0]?.key}`);
    }));

    suite.test('掛上的虎符卡：能用發 press；未擁有發 blocked；銷毀後不再發', () => withNodes(() => {
        const parent = host();
        const events: TallyCardEvent[] = [];
        const view: TallyCardView = { id: 'c1', name: text('虎豹騎'), troopType: 'cavalry', rarity: 'SSR', stars: 3, ownership: { kind: 'owned', count: 2 }, matchup: { kind: 'good', reason: text('剋制弓兵') } };
        const card = mountTallyCard(parent, view, { size: 'cell' }, (e) => events.push(e));
        assert.isTrue(card.place(0, 0, 480) > (480 * 142) / 287, '有原因時總高要含原因列');
        tap(card.node);
        card.update({ ...view, ownership: { kind: 'unowned', howTo: text('招募取得') } });
        tap(card.node);
        card.destroy();
        tap(card.node);
        assert.equals('press,blocked', events.map((e) => e.type).join());
    }));

    suite.test('掛上的據點：入口、鎖定、返回各發事件；捲動換段會載新圖並歸還遠的；銷毀全部歸還', () => withNodes(async () => {
        const parent = host();
        const held = new Set<string>();
        const events: HubEvent[] = [];
        const art: HubArtPort = {
            acquire: async (id) => { assert.isFalse(held.has(id), `${id} 重複借`); held.add(id); return new SpriteFrame(); },
            release: (id) => { assert.isTrue(held.delete(id), `${id} 沒借就還`); },
        };
        const rect = { x: 0.3, y: 0.3, width: 0.4, height: 0.3 };
        const make = (n: number): HubSection => ({
            id: `s${n}`, title: text(`第${n}段`), art: { portrait: { id: `p${n}`, aspect: 0.75 }, landscape: { id: `l${n}`, aspect: 2.7 } },
            entrances: [{ id: `hub.s${n}`, title: text('進入'), hit: { portrait: rect, landscape: rect } }],
            gate: n === 1 ? { kind: 'locked', condition: text('主城三級') } : undefined,
        });
        const hub = mountSceneHub(parent, { key: 'hub.test', title: text('城中'), bottomBar: 64, sections: [0, 1, 2, 3, 4, 5].map(make) }, { art, showPerson: () => undefined }, (e) => events.push(e));
        const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
        await settle();
        assert.equals('p0,p1', [...held].sort().join());
        assert.equals(0, events.length, '剛打開不發換段');

        const root = child(parent, 'UiSceneHub');
        const list = child(root, 'Sections');
        const content = child(child(list, 'view'), 'content');
        const section = (n: number): Node => child(content, `HubSection:s${n}`);
        tap(child(section(0), 'UiButton:hub.s0'));
        tap(child(section(1), 'UiButton:hub.s1'));
        tap(child(root, 'UiButton:hub.back'));
        assert.equals('enter,locked,back', events.map((e) => e.type).join());

        const scroll = list.getComponent(ScrollView);
        assert.isTrue(!!scroll);
        if (scroll) scroll.getScrollOffset = () => ({ x: 0, y: 1440 * 4 });
        list.emit('scrolling');
        await settle();
        assert.equals('p3,p4,p5', [...held].sort().join());
        assert.equals('s4', events.flatMap((e) => (e.type === 'sectionChange' ? [e.section] : [])).join());
        assert.isFalse(await hub.scrollTo({ section: '沒有' }));
        hub.destroy();
        assert.equals(0, held.size);
    }));

    return suite;
}

const EPS = 0.01;
const inside = (a: UiBox, b: UiBox): boolean =>
    Math.abs(a.x - b.x) + a.w / 2 <= b.w / 2 + EPS && Math.abs(a.y - b.y) + a.h / 2 <= b.h / 2 + EPS;
const overlap = (a: UiBox, b: UiBox): boolean =>
    Math.abs(a.x - b.x) + EPS < (a.w + b.w) / 2 && Math.abs(a.y - b.y) + EPS < (a.h + b.h) / 2;
