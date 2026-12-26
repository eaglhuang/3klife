/**
 * BattleHudVeil.test.ts — 奧義演出藏介面：連放、跳過、離場後透明度都回到原值，壓暗不留在畫面上（1226-d）
 */
import * as cc from 'cc';
import { Node, UIOpacity } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { BattleHudVeil, HUD_FADE_BACK_SECONDS } from '../assets/scripts/battle/views/BattleHudVeil';
import { setActiveBattlePhoneFrame, type BattlePhoneFrame } from '../assets/scripts/ui/core/BattlePhoneFrame';
import { battlePhoneLayout } from '../assets/scripts/core/systems/BattlePhoneLayout';

interface Running { target: any; from: number; to: number; dur: number; t: number; done?: () => void }

/** 可以手動推進時間的假動畫；其他引擎成員只補測試樁缺的，跑完還原 */
function withFakeTween(fn: (step: (sec: number) => void, start: (op: any, to: number, dur: number, done?: () => void) => void) => void): void {
    let running: Running[] = [];
    const undo: Array<() => void> = [];
    const put = (target: any, key: string, desc: PropertyDescriptor, force = false): void => {
        if (!force && key in target) return;
        const old = Object.getOwnPropertyDescriptor(target, key);
        Object.defineProperty(target, key, { ...desc, configurable: true });
        undo.push(() => { if (old) Object.defineProperty(target, key, old); else delete target[key]; });
    };
    const start = (op: any, to: number, dur: number, done?: () => void): void => { running.push({ target: op, from: op.opacity, to, dur, t: 0, done }); };
    const M = cc as any;
    put(M, 'tween', { value: (target: any) => {
        let to = 0; let dur = 0; let done: (() => void) | undefined;
        const api = {
            to: (d: number, props: { opacity: number }) => { dur = d; to = props.opacity; return api; },
            call: (f: () => void) => { done = f; return api; },
            start: () => { start(target, to, dur, done); return api; },
        };
        return api;
    } }, true);
    put(M.Tween, 'stopAllByTarget', { value: (target: any) => { running = running.filter((r) => r.target !== target); } }, true);
    put(M, 'TweenSystem', { value: { instance: { ActionManager: { getNumberOfRunningActionsInTarget: (target: any) => running.filter((r) => r.target === target).length } } } }, true);
    const np = Node.prototype as any;
    put(np, 'isValid', { get: () => true });
    put(np, 'addChild', { value(this: any, c: any) { c.parent = this; if (!this.children.includes(c)) this.children.push(c); } });
    put(np, 'insertChild', { value(this: any, c: any, i: number) { c.parent = this; this.children.splice(i, 0, c); } }, true);
    put((UIOpacity as any).prototype, 'isValid', { value: true, writable: true });
    put(np, 'setWorldPosition', { value() { /* 位置不在本測試範圍 */ } });
    put(np, 'worldPosition', { get: () => ({ x: 0, y: 0, z: 0 }) });
    put(np, 'worldScale', { get: () => ({ x: 1, y: 1, z: 1 }) });
    const step = (sec: number): void => {
        for (const r of running.slice()) {
            if (!running.includes(r)) continue;
            r.t += sec;
            r.target.opacity = r.from + (r.to - r.from) * Math.min(1, r.t / r.dur);
            if (r.t >= r.dur) { running = running.filter((x) => x !== r); r.done?.(); }
        }
    };
    try { fn(step, start); } finally { setActiveBattlePhoneFrame(null); undo.reverse().forEach((u) => u()); }
}

function scene(): { canvas: Node; hud: any; dimmed: any } {
    const canvas = new Node('Canvas');
    const add = (name: string, opacity: number): any => {
        const n = new Node(name);
        canvas.addChild(n);
        const op = n.addComponent(UIOpacity) as any;
        op.opacity = opacity;
        return op;
    };
    return { canvas, hud: add('BattlePhoneOverlay', 255), dimmed: add('BattlePhonePlates', 180) };
}

export function createBattleHudVeilSuite(): TestSuite {
    const suite = new TestSuite('BattleHudVeil');

    for (const gap of [0, 0.05, 0.1, HUD_FADE_BACK_SECONDS]) {
        suite.test(`連續藏／顯示三次，間隔 ${gap} 秒：最後仍回到原本的透明度`, () => withFakeTween((step) => {
            const { canvas, hud, dimmed } = scene();
            const veil = new BattleHudVeil();
            for (let i = 0; i < 3; i++) {
                veil.hide(canvas);
                assert.equals(0, hud.opacity);
                step(0.5);
                veil.show();
                step(gap);
            }
            step(1);
            assert.equals(255, hud.opacity);
            assert.equals(180, dimmed.opacity);
        }));
    }

    suite.test('離場或重打：淡回途中立刻還原，之後不再變動', () => withFakeTween((step) => {
        const { canvas, hud } = scene();
        const veil = new BattleHudVeil();
        veil.hide(canvas);
        veil.show();
        step(0.05);
        veil.show(0);
        assert.equals(255, hud.opacity);
        step(1);
        assert.equals(255, hud.opacity);
    }));

    suite.test('自己正在淡出的橫幅不接手，讓它照常收尾', () => withFakeTween((step, start) => {
        const { canvas, hud } = scene();
        let closed = false;
        start(hud, 0, 0.4, () => { closed = true; });
        step(0.1);
        const veil = new BattleHudVeil();
        veil.hide(canvas);
        step(0.5);
        veil.show();
        step(1);
        assert.isTrue(closed, '橫幅沒收尾');
        assert.equals(0, hud.opacity);
    }));

    suite.test('直拿壓暗：只有一層，連放、跳過、離場後都歸零', () => withFakeTween((step) => {
        const layout = battlePhoneLayout(390, 844, { left: 0, right: 0, top: 47, bottom: 34 })!;
        setActiveBattlePhoneFrame({ layout, unitsPerPx: 3, width: 1170, height: 2532, key: 'test' } as BattlePhoneFrame);
        const { canvas } = scene();
        const veil = new BattleHudVeil();
        const shades = (): any[] => canvas.children.filter((c) => c.name === 'BattleHudVeilShade');
        const alpha = (): number => (shades()[0].getComponent(UIOpacity) as any).opacity;
        for (let i = 0; i < 3; i++) { veil.hide(canvas); assert.equals(153, alpha()); veil.show(); step(0.05); }
        assert.equals(1, shades().length);
        step(1);
        assert.equals(0, alpha());
        veil.hide(canvas);
        veil.show(0);
        assert.equals(0, alpha());
        step(1);
        assert.equals(0, alpha());
    }));

    return suite;
}
