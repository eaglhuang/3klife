/**
 * EventModalCoordinator — runs EventModalQueue: one modal on screen at a time. No cc dependency.
 *
 * A job that fails, or stays invisible for too long, is released so the queue can never stick.
 * A visible modal is never timed out: the player may think as long as they like.
 */
import { EventModalQueue, type EventModalKind } from './EventModalQueue';

export interface EventModalJob {
    /** Puts the modal on screen; resolves once the player is done with it */
    present(): Promise<void>;
    isShowing(): boolean;
    /** Removes the modal; must be safe to call at any time */
    cancel(): void;
}

/** How long a current job may be invisible before it is dropped */
export const EVENT_MODAL_STALL_MS = 8000;

interface Ticket<P> {
    readonly data: P;
    readonly settle: () => void;
}

export interface EventModalCoordinatorDeps<P> {
    /** Builds the job for one queue entry; several payloads mean they were merged */
    jobFor(kind: EventModalKind, payloads: readonly P[]): EventModalJob;
    onError?(error: unknown): void;
    /** 別的窗（俘虜處置等）開著：先不開下一則，等 tick 看到它關了再開。沒給就永遠不擋 */
    isBlocked?(): boolean;
}

export class EventModalCoordinator<P> {
    private readonly _queue = new EventModalQueue<Ticket<P>>();
    private _running: { readonly job: EventModalJob; readonly tickets: readonly Ticket<P>[] } | null = null;
    private _idleWaiters: Array<() => void> = [];
    private _pumpPlanned = false;
    private _stalledMs = 0;
    private _disposed = false;

    constructor(private readonly _deps: EventModalCoordinatorDeps<P>) {}

    public isIdle(): boolean {
        return this._queue.isIdle();
    }

    /** 有東西在排隊、但被別的窗擋著還沒上場 */
    public isHeld(): boolean {
        return !this._running && !this.isIdle() && this._deps.isBlocked?.() === true;
    }

    /** Resolves when this payload's modal is gone */
    public enqueue(kind: EventModalKind, season: number | null, data: P): Promise<void> {
        if (this._disposed) return Promise.resolve();
        const done = new Promise<void>((settle) => { this._queue.enqueue(kind, season, { data, settle }); });
        this._planPump();
        return done;
    }

    public whenIdle(): Promise<void> {
        if (this.isIdle()) return Promise.resolve();
        return new Promise<void>((resolve) => { this._idleWaiters.push(resolve); });
    }

    public tick(deltaMs: number): void {
        const running = this._running;
        if (!running) {
            this._pump();
            return;
        }
        this._stalledMs = running.job.isShowing() ? 0 : this._stalledMs + Math.max(0, deltaMs);
        if (this._stalledMs < EVENT_MODAL_STALL_MS) return;
        this._cancel(running.job);
        this._finish(running.job);
    }

    /** Owner is going away: drop everything and release every waiter */
    public dispose(): void {
        if (this._disposed) return;
        this._disposed = true;
        const running = this._running;
        this._running = null;
        const tickets: Ticket<P>[] = running ? [...running.tickets] : [];
        if (running) this._cancel(running.job);
        this._queue.done();
        for (let entry = this._queue.next(); entry; entry = this._queue.next()) {
            tickets.push(...entry.payloads);
            this._queue.done();
        }
        tickets.forEach((ticket) => ticket.settle());
        this._releaseIdle();
    }

    /** Deferred, so everything raised by the same event is queued (and merged) before the first opens */
    private _planPump(): void {
        if (this._pumpPlanned) return;
        this._pumpPlanned = true;
        void Promise.resolve().then(() => {
            this._pumpPlanned = false;
            this._pump();
        });
    }

    private _pump(): void {
        if (this._disposed || this._deps.isBlocked?.()) return;
        const entry = this._queue.next();
        if (!entry) return;
        this._stalledMs = 0;
        let job: EventModalJob;
        let presented: Promise<void>;
        try {
            job = this._deps.jobFor(entry.kind, entry.payloads.map((ticket) => ticket.data));
            this._running = { job, tickets: entry.payloads };
            presented = job.present();
        } catch (error) {
            this._deps.onError?.(error);
            this._running = null;
            this._queue.done();
            entry.payloads.forEach((ticket) => ticket.settle());
            this._releaseIdle();
            this._planPump();
            return;
        }
        void presented.then(() => this._finish(job), (error) => {
            this._deps.onError?.(error);
            if (this._running?.job === job) this._cancel(job);
            this._finish(job);
        });
    }

    private _cancel(job: EventModalJob): void {
        try {
            job.cancel();
        } catch (error) {
            this._deps.onError?.(error);
        }
    }

    /** A job already released (stall, dispose) is ignored when its promise settles late */
    private _finish(job: EventModalJob): void {
        const running = this._running;
        if (!running || running.job !== job) return;
        this._running = null;
        this._queue.done();
        running.tickets.forEach((ticket) => ticket.settle());
        this._releaseIdle();
        this._planPump();
    }

    private _releaseIdle(): void {
        if (!this.isIdle()) return;
        const waiters = this._idleWaiters;
        this._idleWaiters = [];
        waiters.forEach((resolve) => resolve());
    }
}
