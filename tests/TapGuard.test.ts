/**
 * TapGuard.test.ts — global double-tap guard (PROG tap-guard 1224)
 */
import { assert, TestSuite } from './TestRunner';
import { TapEvent, TapGuard, TapNode } from '../assets/scripts/core/systems/TapGuardCore';

function rig() {
    const clock = { now: 1000 };
    const timers: Array<{ at: number; fn: () => void; live: boolean }> = [];
    const guard = new TapGuard({
        now: () => clock.now,
        setTimer: (fn, ms) => timers.push({ at: clock.now + ms, fn, live: true }) - 1,
        clearTimer: (handle) => { if (typeof handle === 'number' && timers[handle]) timers[handle].live = false; },
    });
    const advance = (ms: number): void => {
        clock.now += ms;
        for (const t of timers) if (t.live && t.at <= clock.now) { t.live = false; t.fn(); }
    };
    return { guard, clock, advance };
}

function node(name: string, parent: TapNode | null = null): TapNode {
    return { name, parent, activeInHierarchy: true, isValid: true };
}

/** Delivers a touch-end and reports the type the button listeners would receive. */
function tap(guard: TapGuard, target: TapNode, onClick: () => void = () => undefined, moved = 0): string {
    const event: TapEvent = {
        type: 'touch-end',
        getUIStartLocation: () => ({ x: 0, y: 0 }),
        getUILocation: () => ({ x: 0, y: moved }),
    };
    guard.intercept(target, event, () => { if (event.type === 'touch-end') onClick(); });
    return event.type;
}

export function createTapGuardSuite(): TestSuite {
    const suite = new TestSuite('TapGuard (global double-tap guard)');

    suite.test('double tap spends once, and works again after 300ms', () => {
        const { guard, advance } = rig();
        const buy = node('btnShopYes');
        let spent = 0;
        tap(guard, buy, () => spent++);
        advance(100);
        assert.equals('touch-cancel', tap(guard, buy, () => spent++));
        assert.equals(1, spent);
        advance(250);
        tap(guard, buy, () => spent++);
        assert.equals(2, spent);
    });

    suite.test('double tap claims once while the action is in flight; only one action at a time', async () => {
        const { guard, advance } = rig();
        const claim = node('btnClaimPass');
        const other = node('btnDraw');
        let claims = 0;
        let draws = 0;
        let settle: () => void = () => undefined;
        const handler = () => { void guard.runExclusive(() => { claims++; return new Promise<void>((r) => { settle = r; }); }); };
        tap(guard, claim, handler);
        advance(1000);
        assert.equals('touch-cancel', tap(guard, claim, handler));
        assert.equals(false, await guard.runExclusive(() => { draws++; }));
        tap(guard, other);
        assert.equals(1, claims);
        assert.equals(0, draws);
        settle();
        await Promise.resolve();
        await Promise.resolve();
        assert.equals(false, guard.isBusy());
        advance(400);
        tap(guard, claim, handler);
        assert.equals(2, claims);
    });

    suite.test('failure releases the lock', async () => {
        const { guard } = rig();
        let message = '';
        await guard.runExclusive(async () => { throw new Error('boom'); }).catch((e: Error) => { message = e.message; });
        assert.equals('boom', message);
        assert.equals(false, guard.isBusy());
    });

    suite.test('a hung action is released after 8s, and its node is restored', () => {
        const { guard, advance } = rig();
        const draw = node('btnDraw');
        let dimmed = 0;
        guard.decorateBusy = () => { dimmed++; return () => { dimmed--; }; };
        const handler = () => { void guard.runExclusive(() => new Promise<void>(() => undefined)); };
        tap(guard, draw, handler);
        advance(7999);
        assert.equals(true, guard.isBusy());
        assert.equals(1, dimmed);
        advance(1);
        assert.equals(false, guard.isBusy());
        assert.equals(0, dimmed);
        assert.equals('touch-end', tap(guard, draw));
    });

    suite.test('allow list and marked subtrees can be tapped rapidly', () => {
        const { guard } = rig();
        const panel = node('PracticePanel');
        guard.markRapid(panel);
        const rapid = [node('SpeedBtn'), node('BtnSpeed'), node('btnNextGeneral'), node('BtnStoryPrev'),
            node('Plus'), node('Minus'), node('Strike', panel)];
        for (const target of rapid) {
            assert.equals('touch-end', tap(guard, target), target.name);
            assert.equals('touch-end', tap(guard, target), target.name);
        }
        const preview = node('BtnPreview');
        tap(guard, preview);
        assert.equals('touch-cancel', tap(guard, preview), '"Preview" is not a pager');
    });

    suite.test('drags and scrolls are never touched', () => {
        const { guard } = rig();
        const card = node('card');
        tap(guard, card);
        assert.equals('touch-end', tap(guard, card, undefined, 60));
        guard.holdScene();
        assert.equals('touch-end', tap(guard, card, undefined, 60));
    });

    suite.test('taps are ignored for 250ms after a page switch', () => {
        const { guard, advance } = rig();
        guard.markTransition();
        advance(249);
        assert.equals('touch-cancel', tap(guard, node('a')));
        advance(1);
        assert.equals('touch-end', tap(guard, node('a')));
    });

    suite.test('a vanished button counts as a page switch', () => {
        const { guard, advance } = rig();
        const open = node('btnOpen');
        tap(guard, open, () => { open.activeInHierarchy = false; });
        advance(100);
        assert.equals('touch-cancel', tap(guard, node('btnOnNewPage')));
    });

    suite.test('scene switch holds until launch, never longer than 8s', () => {
        const { guard, advance } = rig();
        guard.holdScene();
        advance(3000);
        assert.equals('touch-cancel', tap(guard, node('a')));
        guard.releaseScene();
        advance(250);
        assert.equals('touch-end', tap(guard, node('a')));
        guard.holdScene();
        advance(8000);
        assert.equals('touch-end', tap(guard, node('b')));
    });

    suite.test('an internal error lets the tap through', () => {
        const guard = new TapGuard({ now: () => { throw new Error('clock'); } });
        const a = node('a');
        assert.equals('touch-end', tap(guard, a));
        assert.equals('touch-end', tap(guard, a));
        const broken = new TapGuard();
        let clicks = 0;
        const event: TapEvent = { type: 'touch-end', getUIStartLocation: () => { throw new Error('x'); } };
        broken.intercept(a, event, () => clicks++);
        assert.equals(1, clicks);
        assert.equals('touch-end', event.type);
    });

    suite.test('clock moving backwards never locks a button', () => {
        const { guard, clock } = rig();
        const a = node('a');
        tap(guard, a);
        clock.now -= 60000;
        assert.equals('touch-end', tap(guard, a));
    });

    suite.test('global off switch passes everything', async () => {
        const { guard } = rig();
        guard.enabled = false;
        const a = node('a');
        tap(guard, a);
        assert.equals('touch-end', tap(guard, a));
        let runs = 0;
        void guard.runExclusive(() => new Promise<void>(() => { runs++; }));
        void guard.runExclusive(() => new Promise<void>(() => { runs++; }));
        assert.equals(2, runs);
    });

    return suite;
}
