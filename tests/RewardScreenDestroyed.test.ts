/**
 * RewardScreenDestroyed.test.ts — a scene change destroys the reward screen's node before its owner
 * calls destroy(). Runs the real view on fake nodes: nothing may throw, hang or keep the stage busy.
 */
import { Node } from 'cc';
import { rewardNotice, rewardStage } from '../assets/scripts/core/reward/RewardScreenLogic';
import { TestSuite, assert } from './TestRunner';

/** Adds the node API the view needs, and returns a function that puts the shared prototype back */
function fakeEngineNodes(): () => void {
    const proto = Node.prototype;
    const added: Record<string, PropertyDescriptor> = {
        addChild: { value(this: Node, child: Node) { Reflect.set(child, 'parent', this); this.children.push(child); } },
        once: { value(this: Node, event: string, handler: () => void, target: unknown) { this.on(event, handler, target); } },
        setSiblingIndex: { value() { /* order is irrelevant here */ } },
        setPosition: { value() { /* layout is not under test */ } },
        destroy: { value(this: Node) { assert.isTrue(Reflect.get(this, 'isValid') !== false, 'destroyed twice'); return true; } },
        destroyAllChildren: { value(this: Node) { this.children.length = 0; } },
    };
    const saved = Object.keys(added).map((key) => ({ key, old: Object.getOwnPropertyDescriptor(proto, key) }));
    for (const key of Object.keys(added)) Object.defineProperty(proto, key, { ...added[key], configurable: true, writable: true });
    return () => {
        for (const { key, old } of saved) {
            if (old) Object.defineProperty(proto, key, old);
            else Reflect.deleteProperty(proto, key);
        }
    };
}

/** What the engine does on a scene change: announce it, then tear the children down first */
function destroyLikeEngine(node: Node): void {
    const kill = (target: Node): void => {
        target.emit(Node.EventType.NODE_DESTROYED);
        for (const child of target.children) kill(child);
        Reflect.set(target, 'children', null);
        Reflect.set(target, 'isValid', false);
        Reflect.set(target, 'destroyAllChildren', () => { throw new TypeError('destroyAllChildren on a destroyed node'); });
    };
    kill(node);
}

/** Tweens that only run when the test says so, and are dropped by stopAllByTarget */
function fakeTweens(): { pending: Array<{ target: unknown; run: () => void }>; restore(): void } {
    const cc = require('cc');
    const oldTween = cc.tween;
    const oldStop = cc.Tween.stopAllByTarget;
    const pending: Array<{ target: unknown; run: () => void }> = [];
    cc.tween = (target: unknown) => {
        const chain = {
            to: () => chain, delay: () => chain, union: () => chain, repeatForever: () => chain, start: () => chain,
            call: (run: () => void) => { pending.push({ target, run }); return chain; },
        };
        return chain;
    };
    cc.Tween.stopAllByTarget = (target: unknown) => {
        for (let i = pending.length - 1; i >= 0; i--) if (pending[i].target === target) pending.splice(i, 1);
    };
    return { pending, restore: () => { cc.tween = oldTween; cc.Tween.stopAllByTarget = oldStop; } };
}

function buildScreen() {
    const cc = require('cc');
    cc.Mask.Type = cc.Mask.Type ?? { GRAPHICS_STENCIL: 0 };
    const { RewardScreen } = require('../assets/scripts/ui/core/RewardScreen');
    const parent = new Node('Lobby');
    Reflect.set(parent, 'isValid', true);
    const counts = { refreshes: 0 };
    const target = new Node('GoldLabel');
    Reflect.set(target, 'isValid', true);
    Reflect.set(target, 'worldPosition', { x: 0, y: 0, z: 0 });
    const screen = new RewardScreen(parent, {
        tr: (_key: string, zhTW: string) => zhTW,
        onLocaleChanged: () => () => undefined,
        flyTarget: () => target,
        refreshBar: () => { counts.refreshes++; },
    });
    for (const node of [screen.node, ...screen.node.children]) Reflect.set(node, 'isValid', true);
    return { screen, counts };
}

/** The next scene's screen must get its turn */
function assertStageFree(): void {
    let opened = false;
    const next = { alive: () => true };
    rewardStage.take(next, () => { opened = true; });
    rewardStage.leave(next);
    assert.isTrue(opened, 'reward stage is still busy');
}

export function createRewardScreenDestroyedSuite(): TestSuite {
    const suite = new TestSuite('RewardScreen destroyed by a scene change');

    suite.test('close after the node is gone is safe, resolves the waiter and frees the stage', async () => {
        const restore = fakeEngineNodes();
        const blocker = { alive: () => true };
        try {
            const { screen, counts } = buildScreen();
            // Another screen holds the stage, so this reward only waits and draws nothing
            rewardStage.take(blocker, () => undefined);
            const shown: Promise<void> = screen.show(rewardNotice('outing', { morale: 3 }));
            const refreshesWhileAlive = counts.refreshes;

            destroyLikeEngine(screen.node);
            screen.destroy();
            screen.close();
            await shown;
            await screen.show(rewardNotice('outing', { morale: 1 }));
            await screen.fly(rewardNotice('outing', { morale: 1 }));
            screen.reserve(rewardNotice('outing', { morale: 1 }));

            assert.isFalse(screen.isBusy);
            assert.equals(10, screen.hold.shown('morale', 10));
            assert.equals(refreshesWhileAlive, counts.refreshes, 'the dying top bar must not be redrawn');
            rewardStage.leave(blocker);
            assertStageFree();
        } finally {
            rewardStage.leave(blocker);
            restore();
        }
    });

    suite.test('closing twice is harmless', async () => {
        const restore = fakeEngineNodes();
        const blocker = { alive: () => true };
        try {
            const { screen, counts } = buildScreen();
            rewardStage.take(blocker, () => undefined);
            const shown: Promise<void> = screen.show(rewardNotice('outing', { morale: 3 }));
            screen.close();
            const afterFirst = counts.refreshes;
            screen.close();
            await shown;
            assert.equals(afterFirst, counts.refreshes);
            assert.isFalse(screen.isBusy);
            rewardStage.leave(blocker);
            assertStageFree();
        } finally {
            rewardStage.leave(blocker);
            restore();
        }
    });

    suite.test('a scene change while numbers are flying stops them and resolves the waiter', async () => {
        const restore = fakeEngineNodes();
        const tweens = fakeTweens();
        try {
            const { screen } = buildScreen();
            const cc = require('cc');
            Reflect.set(screen.node.getComponent(cc.UITransform), 'convertToNodeSpaceAR', (p: unknown) => p);
            // Drawing is not under test
            Reflect.set(screen, '_fadeIn', () => undefined);
            Reflect.set(screen, '_label', (name: string, parent: Node) => {
                const node = new Node(name);
                Reflect.set(parent, 'children', parent.children.concat(node));
                return { node };
            });
            const flown: Promise<void> = screen.fly(rewardNotice('outing', { morale: 3 }));
            const queued = tweens.pending.map((t) => t.run);
            assert.isTrue(queued.length > 0 && screen.isBusy, 'the flight must still be running');

            destroyLikeEngine(screen.node);
            await flown;
            assert.equals(0, tweens.pending.length, 'timers must be stopped with the node');
            // Callbacks the engine had already picked up this frame must not throw either
            queued.forEach((run) => run());
            screen.destroy();
            assert.isFalse(screen.isBusy);
            assert.equals(10, screen.hold.shown('morale', 10));
            assertStageFree();
        } finally {
            tweens.restore();
            restore();
        }
    });

    return suite;
}
