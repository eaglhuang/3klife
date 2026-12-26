// Global tap guard: pure decision logic, no cc import (TapGuard.ts plugs it into the engine).
// Fail-open rule: any internal error or clock anomaly lets the tap through.

export const TAP_REPEAT_MS = 300;
export const TAP_TRANSITION_MS = 250;
export const TAP_BUSY_MAX_MS = 8000;
/** A finger that travelled farther than this (UI units) is a drag or scroll, never guarded. */
export const TAP_DRAG_SLOP = 20;

/** Node names that may be tapped rapidly: pagers and character switching, +/- steppers, speed toggles. */
export const RAPID_TAP_NAME_PATTERNS: readonly RegExp[] = [
    /prev(?!iew)|next/i,
    /minus|plus|stepper/i,
    /speed|accel/i,
    /arrow_?(left|right)/i,
];

export interface TapNode {
    name?: string;
    parent?: TapNode | null;
    activeInHierarchy?: boolean;
    isValid?: boolean;
}

export interface TapEvent {
    type: string;
    getUIStartLocation?(): { x: number; y: number };
    getUILocation?(): { x: number; y: number };
}

/** Visual feedback for the node that started a busy action; returns the undo function. */
export type BusyDecorator = (node: TapNode) => (() => void);

export interface TapGuardOptions {
    now?: () => number;
    setTimer?: (fn: () => void, ms: number) => unknown;
    clearTimer?: (handle: unknown) => void;
}

interface BusyState {
    node: TapNode | null;
    since: number;
    timer: unknown;
    undo: (() => void) | null;
}

const TOUCH_END_TYPE = 'touch-end';
const TOUCH_CANCEL_TYPE = 'touch-cancel';

export class TapGuard {
    /** Master switch; when false every tap passes and runExclusive only runs the action. */
    enabled = true;
    decorateBusy: BusyDecorator | null = null;

    private readonly _now: () => number;
    private readonly _setTimer: (fn: () => void, ms: number) => unknown;
    private readonly _clearTimer: (handle: unknown) => void;
    private readonly _lastByNode = new WeakMap<TapNode, number>();
    private readonly _rapidNodes = new WeakSet<TapNode>();
    private _lastNode: TapNode | null = null;
    private _lastAt = 0;
    private _transitionAt: number | null = null;
    private _sceneHoldAt: number | null = null;
    private _busy: BusyState | null = null;
    private _currentNode: TapNode | null = null;

    constructor(options: TapGuardOptions = {}) {
        this._now = options.now ?? (() => Date.now());
        this._setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
        this._clearTimer = options.clearTimer ?? ((handle) => {
            if (typeof handle === 'number') clearTimeout(handle);
        });
    }

    /** Exempts this node and all of its descendants from the guard. */
    markRapid(node: TapNode): void {
        this._rapidNodes.add(node);
    }

    /** A page or panel was just opened: ignore taps for a short moment. */
    markTransition(): void {
        this._transitionAt = this._now();
    }

    /** A scene switch started: ignore taps until releaseScene (or the hard cap). */
    holdScene(): void {
        this._sceneHoldAt = this._now();
    }

    releaseScene(): void {
        this._sceneHoldAt = null;
        this.markTransition();
    }

    isBusy(): boolean {
        if (this._busy && !this._within(this._busy.since, TAP_BUSY_MAX_MS)) this._finish(this._busy);
        return this._busy !== null;
    }

    /**
     * Wraps the engine's per-node event dispatch. A rejected touch-end is delivered as
     * touch-cancel, so buttons and scroll views still reset their pressed state.
     */
    intercept(node: TapNode, event: TapEvent, forward: () => void): void {
        let isTap = false;
        try {
            if (event.type === TOUCH_END_TYPE) {
                isTap = true;
                if (!this.accept(node, travelled(event))) {
                    event.type = TOUCH_CANCEL_TYPE;
                    isTap = false;
                }
            }
        } catch {
            isTap = event.type === TOUCH_END_TYPE;
        }
        if (!isTap) {
            forward();
            return;
        }
        const previous = this._currentNode;
        this._currentNode = node;
        try {
            forward();
        } finally {
            this._currentNode = previous;
        }
    }

    /** Should this finished touch count as a click? */
    accept(node: TapNode, movedDistance = 0): boolean {
        try {
            if (!this.enabled || movedDistance > TAP_DRAG_SLOP || this._isRapid(node)) return true;
            if (this._sceneHoldAt !== null && this._within(this._sceneHoldAt, TAP_BUSY_MAX_MS)) return false;
            if (this._transitionAt !== null && this._within(this._transitionAt, TAP_TRANSITION_MS)) return false;
            if (this.isBusy() && this._busy?.node === node) return false;
            const last = this._lastByNode.get(node);
            if (last !== undefined && this._within(last, TAP_REPEAT_MS)) return false;
            // The previously tapped button vanished, so the page changed under the finger.
            const previous = this._lastNode;
            if (previous && previous !== node && this._within(this._lastAt, TAP_TRANSITION_MS)
                && (previous.isValid === false || previous.activeInHierarchy === false)) return false;
            const now = this._now();
            this._lastByNode.set(node, now);
            this._lastNode = node;
            this._lastAt = now;
            return true;
        } catch {
            return true;
        }
    }

    /**
     * Runs a spend / draw / claim / deploy action. Only one runs at a time; the tapped node stays
     * locked until the action settles or 8 s pass. Resolves false when rejected because busy.
     */
    async runExclusive(action: () => unknown): Promise<boolean> {
        if (!this.enabled) {
            await action();
            return true;
        }
        if (this.isBusy()) return false;
        const busy: BusyState = { node: this._currentNode, since: this._now(), timer: null, undo: null };
        this._busy = busy;
        try {
            busy.timer = this._setTimer(() => this._finish(busy), TAP_BUSY_MAX_MS);
            if (busy.node && this.decorateBusy) busy.undo = this.decorateBusy(busy.node);
        } catch {
            // Feedback is cosmetic; the action must still run.
        }
        try {
            await action();
        } finally {
            this._finish(busy);
        }
        return true;
    }

    private _finish(busy: BusyState): void {
        if (this._busy !== busy) return;
        this._busy = null;
        try {
            this._clearTimer(busy.timer);
            busy.undo?.();
        } catch {
            // The node may already be destroyed.
        }
    }

    /** A negative elapsed time (clock moved back) counts as expired, so nothing locks forever. */
    private _within(since: number, windowMs: number): boolean {
        const elapsed = this._now() - since;
        return elapsed >= 0 && elapsed < windowMs;
    }

    private _isRapid(node: TapNode): boolean {
        const name = node.name ?? '';
        if (RAPID_TAP_NAME_PATTERNS.some((pattern) => pattern.test(name))) return true;
        for (let current: TapNode | null | undefined = node; current; current = current.parent) {
            if (this._rapidNodes.has(current)) return true;
        }
        return false;
    }
}

function travelled(event: TapEvent): number {
    const start = event.getUIStartLocation?.();
    const end = event.getUILocation?.();
    if (!start || !end) return 0;
    return Math.hypot(end.x - start.x, end.y - start.y);
}

/** Shared instance used by the engine hook and by guarded handlers. */
export const tapGuard = new TapGuard();
