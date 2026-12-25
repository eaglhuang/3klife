/**
 * SeasonEventModalHost — lets SeasonEventPopupController run on the shared modal queue.
 *
 * The controller still decides everything (which event, resolving, staying open on a shortfall).
 * It only sees a host whose `node.active` means "wants to be on screen"; the host waits for its
 * turn in the queue and forwards the tapped option to the controller.
 */
import type { EventModalJob } from '../../core/systems/EventModalCoordinator';
import type { MentorHoldingsHostLike } from './MentorHoldingsController';
import type { EventModalModel } from './SeasonEventModalModel';

export interface EventModalSurface {
    readonly active: boolean;
    /** Resolves with the tapped option, or null when dismissed */
    show(model: EventModalModel): Promise<0 | 1 | null>;
    refresh(model: EventModalModel): void;
    dismiss(): void;
}

export interface SeasonEventModalHostDeps {
    readonly surface: EventModalSurface;
    enqueue(job: EventModalJob): void;
    respond(optionIndex: 0 | 1): Promise<void>;
    onError?(error: unknown): void;
}

export class SeasonEventModalHost implements MentorHoldingsHostLike, EventModalJob {
    public readonly binder = null;
    public readonly node: { active: boolean };
    private _wanted = false;
    private _queued = false;
    private _cancelled = false;
    private _model: EventModalModel | null = null;

    constructor(private readonly _deps: SeasonEventModalHostDeps) {
        const self = this;
        this.node = {
            get active(): boolean { return self._wanted; },
            set active(value: boolean) { self._setWanted(value); },
        };
    }

    /** Called by the controller's apply() with the event it is about to open */
    public render(model: EventModalModel): void {
        this._model = model;
        if (this._deps.surface.active) this._deps.surface.refresh(model);
    }

    public async present(): Promise<void> {
        this._cancelled = false;
        try {
            while (this._wanted && !this._cancelled && this._model) {
                const picked = await this._deps.surface.show(this._model);
                if (picked === null) return;
                // A failed resolve keeps the window up for another try
                await this._deps.respond(picked).catch((error) => this._deps.onError?.(error));
            }
        } finally {
            this._queued = false;
        }
    }

    public isShowing(): boolean {
        return this._deps.surface.active;
    }

    public cancel(): void {
        this._cancelled = true;
        this._queued = false;
        this._deps.surface.dismiss();
    }

    private _setWanted(value: boolean): void {
        this._wanted = value;
        if (!value) {
            if (this._deps.surface.active) this._deps.surface.dismiss();
            return;
        }
        if (this._queued) return;
        this._queued = true;
        this._deps.enqueue(this);
    }
}
