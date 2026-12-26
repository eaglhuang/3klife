/**
 * FloatTextPlayerDestroyed.test.ts - a scene change destroys the host node before (or without)
 * anyone calling destroy(). Runs the real player on fake nodes.
 */
import { Node } from 'cc';
import { FloatTextPlayer } from '../assets/scripts/ui/core/FloatTextPlayer';
import { assert, TestSuite } from './TestRunner';

const dead = new WeakSet<object>();
const parents = new WeakMap<object, unknown>();
const stopped: unknown[] = [];

/** Fake the node, colour and tween API the player needs; returns a restore function. */
function fakeEngine(): () => void {
    const cc = require('cc');
    const restores: Array<() => void> = [];
    const patch = (target: object, key: string, descriptor: PropertyDescriptor): void => {
        const old = Object.getOwnPropertyDescriptor(target, key);
        Object.defineProperty(target, key, { ...descriptor, configurable: true });
        restores.push(() => {
            if (old) Object.defineProperty(target, key, old);
            else Reflect.deleteProperty(target, key);
        });
    };
    const proto = Node.prototype;
    patch(proto, 'parent', {
        get(this: Node) { return parents.get(this) ?? null; },
        set(this: Node, parent: Node | null) {
            parents.set(this, parent);
            if (parent) parent.children.push(this);
        },
    });
    patch(proto, 'isValid', { get(this: Node) { return !dead.has(this); } });
    patch(proto, 'destroy', {
        value(this: Node) {
            assert.isFalse(dead.has(this), 'destroyed twice');
            dead.add(this);
            return true;
        },
    });
    patch(proto, 'setPosition', { value() { /* layout is not under test */ } });
    patch(proto, 'setScale', { value() { /* layout is not under test */ } });
    patch(cc.Color.prototype, 'fromHEX', { value(this: unknown) { return this; }, writable: true });
    // Tweens stay pending, so the floats live until the player removes them.
    const chain = { to: () => chain, delay: () => chain, call: () => chain, start: () => chain };
    patch(cc, 'tween', { value: () => chain, writable: true });
    patch(cc.Tween, 'stopAllByTarget', { value: (target: unknown) => { stopped.push(target); }, writable: true });
    return () => restores.reverse().forEach((restore) => restore());
}

/** What the engine does on a scene change: announce, then the children go down with the host. */
function destroyLikeEngine(node: Node): void {
    node.emit(Node.EventType.NODE_DESTROYED);
    for (const child of node.children) dead.add(child);
    dead.add(node);
}

function build() {
    stopped.length = 0;
    const host = new Node('Host');
    const listeners = new Set<() => void>();
    const player = new FloatTextPlayer({
        parent: host,
        translate: () => (key: string) => key,
        onLocaleChanged: (handler) => { listeners.add(handler); return () => { listeners.delete(handler); }; },
    });
    const spawn = (): void => player.spawn({ value: 5, role: 'gain', at: 0, origin: { x: 0, y: 0 } });
    return { host, player, listeners, spawn };
}

export function createFloatTextPlayerDestroyedSuite(): TestSuite {
    const suite = new TestSuite('FloatTextPlayer destroyed by a scene change');

    suite.test('host destroyed first: listener removed, tweens stopped, later calls are safe', () => {
        const restore = fakeEngine();
        try {
            const { host, player, listeners, spawn } = build();
            spawn();
            assert.equals(1, listeners.size);
            const view = host.children[0];
            stopped.length = 0;
            destroyLikeEngine(host);
            assert.equals(0, listeners.size, 'locale listener must not survive the host');
            assert.isTrue(stopped.indexOf(view) >= 0, 'tweens stopped');
            player.destroy();
            player.destroy();
            spawn();
            assert.lengthEquals(1, host.children);
        } finally {
            restore();
        }
    });

    suite.test('host already invalid without an event: spawn and locale change are no-ops', () => {
        const restore = fakeEngine();
        try {
            const { host, player, listeners, spawn } = build();
            spawn();
            dead.add(host);
            dead.add(host.children[0]);
            listeners.forEach((run) => run());
            assert.equals(0, listeners.size);
            spawn();
            player.destroy();
            assert.lengthEquals(1, host.children);
        } finally {
            restore();
        }
    });

    suite.test('destroy while the host lives removes the nodes once', () => {
        const restore = fakeEngine();
        try {
            const { host, player, listeners, spawn } = build();
            spawn();
            player.destroy();
            player.destroy();
            assert.isTrue(dead.has(host.children[0]));
            assert.equals(0, listeners.size);
        } finally {
            restore();
        }
    });

    return suite;
}
