// @spec-source → docs/ui-ux/spec-1226f-resonance.md 重大共鳴彈窗
import { Node } from 'cc';
import { spotlightLayout, SPOTLIGHT_CSS } from '../assets/scripts/ui/core/RewardSpotlightLayout';
import { AcademyFlowController, academyResonanceInput, type AcademyFlowDeps } from '../assets/scripts/ui/core/AcademyFlowController';
import type { AcademyResonanceInput } from '../assets/scripts/ui/coreux/AcademyResonanceReward';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import { TestSuite, assert } from './TestRunner';

/** 畫面要用到、cc 替身沒有的節點操作；回傳復原函式 */
function fakeEngine(): () => void {
    const proto = Node.prototype;
    const added: Record<string, PropertyDescriptor> = {
        addChild: { value(this: Node, child: Node) { Reflect.set(child, 'parent', this); Reflect.set(child, 'isValid', true); this.children.push(child); } },
        once: { value(this: Node, event: string, handler: () => void, target: unknown) { this.on(event, handler, target); } },
        setSiblingIndex: { value() { /* 順序與本測試無關 */ } },
        setPosition: { value() { /* 版面另外測 */ } },
        setScale: { value() { /* 同上 */ } },
        destroyAllChildren: { value(this: Node) { this.children.length = 0; } },
    };
    const saved = Object.keys(added).map((key) => ({ key, old: Object.getOwnPropertyDescriptor(proto, key) }));
    for (const key of Object.keys(added)) Object.defineProperty(proto, key, { ...added[key], configurable: true, writable: true });
    const ui = require('cc').UITransform.prototype;
    const oldSize = Object.getOwnPropertyDescriptor(ui, 'contentSize');
    Object.defineProperty(ui, 'contentSize', { configurable: true, get(this: { width: number; height: number }) { return { width: this.width, height: this.height }; } });
    const ink = require('cc').Graphics.prototype;
    const drawn = ['clear', 'rect', 'roundRect', 'circle', 'arc', 'ellipse', 'fill', 'stroke', 'moveTo', 'lineTo', 'close', 'quadraticCurveTo', 'bezierCurveTo'].filter((k) => !ink[k]);
    for (const key of drawn) ink[key] = () => undefined;
    const color = require('cc').Color;
    const hadFromHex = !!color.prototype.fromHEX;
    if (!hadFromHex) color.prototype.fromHEX = function (this: Record<string, unknown>) { this.multiply = () => this; return this; };
    // 補間一律不跑：數值停在起點，由點擊直接跳到定值
    const cc = require('cc');
    const oldTween = cc.tween;
    cc.tween = () => { const chain: Record<string, () => unknown> = {}; for (const k of ['to', 'delay', 'call', 'union', 'repeatForever', 'start']) chain[k] = () => chain; return chain; };
    return () => {
        cc.tween = oldTween;
        if (!hadFromHex) delete color.prototype.fromHEX;
        for (const key of drawn) delete ink[key];
        if (oldSize) Object.defineProperty(ui, 'contentSize', oldSize);
        else Reflect.deleteProperty(ui, 'contentSize');
        for (const { key, old } of saved) {
            if (old) Object.defineProperty(proto, key, old);
            else Reflect.deleteProperty(proto, key);
        }
    };
}

const VIEWS = [['直拿 390x844', 390, 844, 1080, 1920], ['橫拿 844x390', 844, 390, 1920, 1080], ['橫拿 667x375', 667, 375, 1920, 1080], ['直拿 375x812', 375, 812, 1080, 1920], ['橫拿 812x375', 812, 375, 1920, 1080]] as const;

export function createAcademyResonanceScreenSuite(): TestSuite {
    const suite = new TestSuite('AcademyResonanceScreen (重大共鳴)');

    for (const [name, w, h, dw, dh] of VIEWS) {
        suite.test(`${name}：頭像≥64、主鈕高 56、不出畫面、橫版頭像在左半`, () => {
            const css = Math.min(w / dw, h / dh);
            const L = spotlightLayout(w / css, h / css, css);
            const px = (n: number): number => Math.round(n * L.scale * css);
            assert.isTrue(px(L.art.h) >= 64, '頭像太小');
            assert.equals(SPOTLIGHT_CSS.buttonH, px(L.hint.h));
            const c = L.card;
            assert.isTrue(c.x >= 0 && c.y >= 0 && c.x + c.w <= L.w && c.y + c.h <= L.h, '卡片出畫面');
            const rects = [L.title, L.art, L.source, L.gains[0], L.hint];
            for (const r of rects) assert.isTrue(r.x >= c.x && r.y >= c.y && r.x + r.w <= c.x + c.w + 0.01 && r.y + r.h <= c.y + c.h + 0.01, '超出卡片');
            for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
                const a = rects[i], b = rects[j];
                assert.isFalse(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `第 ${i}、${j} 塊重疊`);
            }
            if (L.portrait) assert.isTrue(L.title.y < L.art.y && L.art.y < L.source.y && L.source.y < L.gains[0].y && L.gains[0].y < L.hint.y);
            else assert.isTrue(L.art.x + L.art.w <= c.x + c.w / 2 && L.title.x >= c.x + c.w / 2);
        });
    }

    suite.test('加成數值：有亮彩圈的名師用他的加成；沒有時用課程加成，再沒有用實際增加量', () => {
        const snap = (mentor: object | null, fx: object | null): AcademyStateSnapshot =>
            ({ childId: 'kid', lastTrainMentorEffect: mentor, lastTrainFx: fx }) as unknown as AcademyStateSnapshot;
        const fx = { mentorIds: ['m2'], bonusPct: 40, gain: 12 };
        const lit = academyResonanceInput(snap({ generalId: 'm1', resonance: true, bonusPct: 186 }, fx), 'art');
        assert.equals('art,m1,86,true', [lit.studentArtId, lit.mentorId, lit.amount, lit.percent].join());
        const course = academyResonanceInput(snap(null, fx));
        assert.equals('kid,m2,40,true', [course.studentArtId, course.mentorId, course.amount, course.percent].join());
        const gain = academyResonanceInput(snap(null, { mentorIds: [], bonusPct: 0, gain: 12 }));
        assert.equals(',12,false', [gain.mentorId ?? '', gain.amount, gain.percent].join());
    });

    suite.test('收起才送出一次見證；被系統關掉不送；開不了退回原彈窗', async () => {
        for (const dismissed of [true, false]) {
            const shows: AcademyResonanceInput[] = [];
            let done: (v: boolean) => void = () => undefined;
            const page = { show: (input: AcademyResonanceInput) => { shows.push(input); return new Promise<boolean>((r) => { done = r; }); }, close: () => undefined };
            const ctrl = new AcademyFlowController({ resonancePage: page, roster: () => [] } as unknown as AcademyFlowDeps<{ node: { active: boolean } }>);
            let confirmed = 0;
            const inner = ctrl as unknown as { _presentResonance(s: unknown): boolean; confirmInterrupt(): Promise<void>; _snapshot(): unknown };
            inner.confirmInterrupt = async () => { confirmed++; };
            inner._snapshot = () => null;
            const snap = { childId: 'kid', currentTurn: 7, pendingInterrupt: 'RESONANCE' };
            assert.isTrue(inner._presentResonance(snap));
            assert.isTrue(inner._presentResonance(snap), '重畫時不再開第二個');
            assert.equals(1, shows.length);
            done(dismissed);
            await new Promise((r) => setTimeout(r, 0));
            assert.equals(dismissed ? 1 : 0, confirmed);
        }
        const none = new AcademyFlowController({ resonancePage: { show: () => null, close: () => undefined }, roster: () => [] } as unknown as AcademyFlowDeps<{ node: { active: boolean } }>);
        assert.isFalse((none as unknown as { _presentResonance(s: unknown): boolean })._presentResonance({ childId: 'k', currentTurn: 1 }));
    });

    suite.test('共用領獎畫面實跑：數值由 0 起，點一下到定值，再點一下收起並放掉舞台', async () => {
        const cc = require('cc');
        cc.Mask.Type = cc.Mask.Type ?? { GRAPHICS_STENCIL: 0 };
        const { RewardScreen } = require('../assets/scripts/ui/core/RewardScreen');
        const restore = fakeEngine();
        try {
            const parent = new Node('Lobby');
            Reflect.set(parent, 'isValid', true);
            parent.addComponent(cc.UITransform).setContentSize(1080, 1920);
            const screen = new RewardScreen(parent, { tr: (_k: string, zh: string, ...args: string[]) => zh.replace('{0}', args[0] ?? ''), onLocaleChanged: () => () => undefined, cssScale: () => 0.361 });
            let closed = false;
            const shown = screen.show({ sources: ['practice'], amounts: {}, art: { kind: 'group', generalIds: ['a', 'b'] },
                spotlight: { title: { key: 't', zhTW: '重大共鳴' }, line: { key: 'l', zhTW: '一句話' }, button: { key: 'b', zhTW: '繼續' }, amount: 86, suffix: '%' } }).then(() => { closed = true; });
            const texts = (n: Node): string[] => [n.getComponent(cc.Label)?.string ?? '', ...n.children.flatMap(texts)];
            const value = (): string => texts(screen.node).filter((t) => t.startsWith('+')).join();
            assert.equals('+0%', value());
            const names = (n: Node): string[] => [n.name, ...n.children.flatMap(names)];
            assert.isTrue(['SpotCard', 'SpotButton'].every((x) => names(screen.node).includes(x)), '白瓷板沒掛上');
            assert.isTrue(['重大共鳴', '一句話', '繼續'].every((t) => texts(screen.node).includes(t)));
            screen.node.emit(Node.EventType.TOUCH_END);
            assert.equals('+86%', value());
            assert.isFalse(closed);
            screen.node.emit(Node.EventType.TOUCH_END);
            await shown;
            assert.isTrue(closed);
            assert.isFalse(screen.isBusy);
        } finally {
            restore();
        }
    });

    return suite;
}
