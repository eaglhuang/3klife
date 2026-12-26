/**
 * EventModalCoordinator.test.ts — one modal at a time, never stuck; the season event adapter
 * keeps the controller's behaviour; the modal layout keeps text at 16 css px or more.
 */
import { assert, TestSuite } from './TestRunner';
import {
    EVENT_MODAL_STALL_MS,
    EventModalCoordinator,
    type EventModalJob,
} from '../assets/scripts/core/systems/EventModalCoordinator';
import { eventModalLayout } from '../assets/scripts/ui/core/EventModalLayout';
import { SeasonEventModalHost, type EventModalSurface } from '../assets/scripts/ui/core/SeasonEventModalHost';
import { SeasonEventPopupController, seasonEventView } from '../assets/scripts/ui/core/SeasonEventPopupController';
import { seasonEventModalModel, type EventModalModel } from '../assets/scripts/ui/core/SeasonEventModalModel';
import type { SeasonEventInstance } from '../assets/scripts/core/systems/SeasonPersonalityEvents';

const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

class FakeJob implements EventModalJob {
    public showing = false;
    public presented = 0;
    public cancelled = 0;
    private _resolve: (() => void) | null = null;
    present(): Promise<void> {
        this.presented++;
        this.showing = true;
        return new Promise((resolve) => { this._resolve = resolve; });
    }
    isShowing(): boolean { return this.showing; }
    cancel(): void { this.cancelled++; this.close(); }
    close(): void { this.showing = false; this._resolve?.(); }
}

function setup() {
    const jobs = new Map<string, FakeJob>();
    const merged: string[][] = [];
    const coordinator = new EventModalCoordinator<string>({
        jobFor: (_kind, payloads) => {
            merged.push([...payloads]);
            const job = new FakeJob();
            jobs.set(payloads[0], job);
            return job;
        },
    });
    const job = (name: string): FakeJob => {
        const found = jobs.get(name);
        if (!found) throw new Error(`no job ${name}`);
        return found;
    };
    return { coordinator, jobs, merged, job };
}

function fakeSurface() {
    const shown: EventModalModel[] = [];
    let resolve: ((index: 0 | 1 | null) => void) | null = null;
    const finish = (index: 0 | 1 | null): void => { const r = resolve; resolve = null; r?.(index); };
    const surface: EventModalSurface = {
        get active() { return resolve !== null; },
        show: (model) => { shown.push(model); return new Promise((r) => { resolve = r; }); },
        refresh: (model) => { shown.push(model); },
        dismiss: () => { finish(null); },
    };
    return { surface, shown, tap: finish };
}

export function createEventModalCoordinatorSuite(): TestSuite {
    const suite = new TestSuite('EventModalCoordinator（事件彈窗一次一個）');

    suite.test('one at a time by priority; same-season outcomes raised together merge', async () => {
        const { coordinator, jobs, merged, job } = setup();
        void coordinator.enqueue('season-event', 4, 'event');
        void coordinator.enqueue('domestic-outcome', 4, 'farm');
        void coordinator.enqueue('reward', null, 'reward');
        void coordinator.enqueue('domestic-outcome', 4, 'trade');
        await settle();
        assert.equals(1, jobs.size);
        assert.equals('farm,trade', merged[0].join(','));
        job('farm').close();
        await settle();
        assert.equals(2, jobs.size);
        job('reward').close();
        await settle();
        assert.equals(1, job('event').presented);
    });

    suite.test('a visible modal is never timed out; an invisible one is released', async () => {
        const { coordinator, job } = setup();
        let firstDone = false;
        void coordinator.enqueue('reward', null, 'a').then(() => { firstDone = true; });
        void coordinator.enqueue('reward', null, 'b');
        await settle();
        coordinator.tick(EVENT_MODAL_STALL_MS * 10);
        assert.equals(0, job('a').cancelled);
        job('a').showing = false;
        coordinator.tick(EVENT_MODAL_STALL_MS);
        await settle();
        assert.equals(1, job('a').cancelled);
        assert.isTrue(firstDone);
        assert.equals(1, job('b').presented);
    });

    suite.test('nothing cuts in while another window is open; after it closes they play in order', async () => {
        let windowOpen = true;
        const shown: FakeJob[] = [];
        const order: string[] = [];
        const coordinator = new EventModalCoordinator<string>({
            isBlocked: () => windowOpen,
            jobFor: (_kind, payloads) => {
                const job = new FakeJob();
                shown.push(job);
                order.push(payloads[0]);
                return job;
            },
        });
        let done = 0;
        void coordinator.enqueue('season-event', 4, 'event').then(() => { done++; });
        void coordinator.enqueue('reward', null, 'reward').then(() => { done++; });
        await settle();
        coordinator.tick(EVENT_MODAL_STALL_MS * 10);
        assert.equals(0, shown.length);
        assert.isTrue(coordinator.isHeld());
        assert.equals(0, done);

        windowOpen = false;
        coordinator.tick(16);
        assert.equals('reward', order.join(','));
        // A window opening over a running modal neither cancels it nor lets the next one in
        windowOpen = true;
        coordinator.tick(16);
        assert.equals(0, shown[0].cancelled);
        shown[0].close();
        await settle();
        assert.equals(1, shown.length);

        windowOpen = false;
        coordinator.tick(16);
        shown[1].close();
        await settle();
        assert.equals('reward,event', order.join(','));
        assert.equals(2, done);
        assert.isTrue(coordinator.isIdle());
    });

    suite.test('dispose while held releases every waiter', async () => {
        const coordinator = new EventModalCoordinator<string>({ isBlocked: () => true, jobFor: () => new FakeJob() });
        let done = false;
        void coordinator.enqueue('reward', null, 'a').then(() => { done = true; });
        await settle();
        coordinator.dispose();
        await settle();
        assert.isTrue(done);
    });

    suite.test('a job that throws does not block the queue', async () => {
        const shown: string[] = [];
        const coordinator = new EventModalCoordinator<string>({
            jobFor: (_kind, payloads) => {
                if (payloads[0] === 'bad') throw new Error('boom');
                const job = new FakeJob();
                shown.push(payloads[0]);
                return job;
            },
        });
        void coordinator.enqueue('reward', null, 'bad');
        void coordinator.enqueue('reward', null, 'good');
        await settle();
        await settle();
        assert.equals('good', shown.join(','));
    });

    suite.test('dispose releases every waiter and cancels the open modal', async () => {
        const { coordinator, job } = setup();
        const done: string[] = [];
        void coordinator.enqueue('reward', null, 'a').then(() => { done.push('a'); });
        void coordinator.enqueue('reward', null, 'b').then(() => { done.push('b'); });
        await settle();
        void coordinator.whenIdle().then(() => { done.push('idle'); });
        coordinator.dispose();
        await settle();
        assert.equals(1, job('a').cancelled);
        assert.equals('a,b,idle', done.sort().join(','));
        assert.isTrue(coordinator.isIdle());
    });

    suite.test('season event: waits its turn, same option reaches resolve once, shortfall keeps the window', async () => {
        const pending: SeasonEventInstance[] = [
            { eventId: 'FEAST_REQUEST', generalId: 'zhang-fei', generalName: '張飛' },
            { eventId: 'LEVEE_REPAIR', generalId: 'zhuge-liang', generalName: '諸葛亮' },
        ];
        const { surface, shown, tap } = fakeSurface();
        const blocker = new FakeJob();
        const coordinator = new EventModalCoordinator<EventModalJob>({ jobFor: (_kind, jobs) => jobs[0] });
        const resolved: number[] = [];
        let afford = false;
        const popup: SeasonEventPopupController<SeasonEventModalHost> = new SeasonEventPopupController<SeasonEventModalHost>({
            mountHost: async () => new SeasonEventModalHost({
                surface,
                respond: (index) => popup.respond(index),
                enqueue: (job) => { void coordinator.enqueue('season-event', 0, job); },
            }),
            apply: (host, view) => { host.render(seasonEventModalModel(pending[0], view, (_key, zhTW, ...args) => zhTW.split('{0}').join(args[0] ?? ''))); },
            next: () => pending[0] ?? null,
            resolve: async (index) => {
                resolved.push(index);
                if (!afford) return { ok: false, reason: 'shortfall', resource: '黃金' };
                pending.shift();
                return { ok: true, line: 'done' };
            },
            toast: () => undefined,
        });
        await popup.mount();
        void coordinator.enqueue('reward', null, blocker);
        popup.tryOpen();
        popup.tryOpen();
        await settle();
        assert.equals(0, shown.length, 'waits behind the reward');
        assert.equals(0, resolved.length);
        blocker.close();
        await settle();
        assert.equals(1, shown.length);
        tap(0);
        await settle();
        assert.equals(2, shown.length, 'shortfall keeps the same window');
        afford = true;
        tap(0);
        await settle();
        assert.equals('zhuge-liang', shown[shown.length - 1].generalId);
        tap(1);
        await settle();
        assert.equals('0,0,1', resolved.join(','));
        assert.isTrue(coordinator.isIdle());
    });

    suite.test('season event withdrawn while open releases the queue without resolving', async () => {
        const instance: SeasonEventInstance = { eventId: 'FEAST_REQUEST', generalId: 'zhang-fei', generalName: '張飛' };
        const { surface } = fakeSurface();
        const coordinator = new EventModalCoordinator<EventModalJob>({ jobFor: (_kind, jobs) => jobs[0] });
        const host = new SeasonEventModalHost({
            surface,
            respond: async () => { throw new Error('must not resolve'); },
            enqueue: (job) => { void coordinator.enqueue('season-event', 0, job); },
        });
        host.render(seasonEventModalModel(instance, seasonEventView(instance), (_key, zhTW) => zhTW));
        host.node.active = true;
        await settle();
        host.node.active = false;
        await settle();
        assert.isTrue(coordinator.isIdle());
    });

    suite.test('modal content spells out cost and result', () => {
        const instance: SeasonEventInstance = { eventId: 'FEAST_REQUEST', generalId: 'zhang-fei', generalName: '張飛' };
        const model = seasonEventModalModel(instance, seasonEventView(instance), (_key, zhTW, ...args) => zhTW.split('{0}').join(args[0] ?? ''));
        assert.equals('花費黃金 50', model.options[0].cost);
        assert.equals('忠誠 +10，弟兄們喝得開心', model.options[0].benefit);
        assert.equals('不花資源', model.options[1].cost);
        assert.equals('gold', model.options[0].icon);
    });

    suite.test('layout: at least one css px per layout px, and the card fits phones', () => {
        const hosts: ReadonlyArray<readonly [number, number, number]> = [
            [1080, 2337, 390 / 1080], [1920, 1080, 844 / 1920], [1920, 1080, 1],
        ];
        for (const [w, h, cssPerUnit] of hosts) {
            const layout = eventModalLayout(w, h, cssPerUnit);
            assert.isTrue(layout.scale * cssPerUnit >= 0.999, 'text would drop below 16 css px');
            assert.isTrue(layout.card.w * layout.scale <= w && layout.card.h * layout.scale <= h, `card overflows ${w}x${h}`);
        }
    });

    return suite;
}
