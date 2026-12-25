/**
 * FloatTextPlayer — thin Cocos player for FloatTextModel.
 *
 * Usage: create once per host node, call spawn() with a FloatTextRequest.
 * Planning (merge, stack, cap, timing) lives in FloatTextModel.ts.
 * Live labels are re-translated when the locale changes.
 * The player releases itself when the host node is destroyed (scene change).
 */
import { Color, Font, Label, Node, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { popNode } from './RewardMotion';
import {
    ActiveFloat, buildFloatText, estimateFloatWidth, FLOAT_ROLE_HEX, FLOAT_STACK, FLOAT_TEXT_MOTION,
    FloatTextRequest, FloatTranslate, planFloatText,
} from './FloatTextModel';

export interface FloatTextPlayerOptions {
    /** Node the floats are added to; origins are in this node's local space. */
    readonly parent: Node;
    /** Current locale's translator, e.g. () => services().i18n.t.bind(services().i18n). */
    readonly translate: () => FloatTranslate;
    /** Returns an unsubscribe function, e.g. services().i18n.onLocaleChanged. */
    readonly onLocaleChanged: (handler: () => void) => () => void;
    /** Optional body font for the current locale. */
    readonly getFont?: () => Font | null;
}

interface FloatView {
    readonly node: Node;
    readonly label: Label;
    readonly opacity: UIOpacity;
    readonly transform: UITransform;
}

export class FloatTextPlayer {
    private readonly _opts: FloatTextPlayerOptions;
    private readonly _views = new Map<number, FloatView>();
    private _active: ActiveFloat[] = [];
    private _unsubLocale: (() => void) | null;
    private _gone = false;

    constructor(options: FloatTextPlayerOptions) {
        this._opts = options;
        this._unsubLocale = options.onLocaleChanged(() => this._rerenderAll());
        options.parent.on(Node.EventType.NODE_DESTROYED, this._onParentDestroyed, this);
    }

    /** Show a float. `req.at` is the caller's clock in seconds. */
    public spawn(req: FloatTextRequest): void {
        if (!this._usable()) return;
        const plan = planFloatText(this._active, req, req.at);
        this._active = [...plan.active];
        plan.evicted.forEach((gone) => this._destroyView(gone.id));
        this._pruneViews();

        const kept = this._views.get(plan.spawned.id);
        const view = kept?.node.isValid ? kept : this._createView(plan.spawned.id);
        this._render(view, plan.spawned);
        this._play(view, plan.spawned);
    }

    /** Safe to call more than once, and after the host node is already gone. */
    public destroy(): void {
        if (this._gone) return;
        if (this._opts.parent.isValid) this._opts.parent.off(Node.EventType.NODE_DESTROYED, this._onParentDestroyed, this);
        this._release(true);
    }

    private _onParentDestroyed(): void {
        // The engine destroys the children with the host: only stop tweens and listeners.
        if (!this._gone) this._release(false);
    }

    private _release(destroyNodes: boolean): void {
        this._gone = true;
        this._unsubLocale?.();
        this._unsubLocale = null;
        this._views.forEach((view) => {
            Tween.stopAllByTarget(view.node);
            Tween.stopAllByTarget(view.opacity);
            if (destroyNodes && view.node.isValid) view.node.destroy();
        });
        this._views.clear();
        this._active = [];
    }

    private _usable(): boolean {
        if (!this._gone && !this._opts.parent.isValid) this._release(false);
        return !this._gone;
    }

    private _createView(id: number): FloatView {
        const node = new Node(`FloatText${id}`);
        node.parent = this._opts.parent;
        const transform = node.addComponent(UITransform);
        const label = node.addComponent(Label);
        label.fontSize = FLOAT_TEXT_MOTION.fontSize;
        label.isBold = true;
        label.enableWrapText = false;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        const opacity = node.addComponent(UIOpacity);
        const view: FloatView = { node, label, opacity, transform };
        this._views.set(id, view);
        return view;
    }

    private _render(view: FloatView, item: ActiveFloat): void {
        const font = this._opts.getFont?.() ?? null;
        if (font !== null) view.label.font = font;
        const text = buildFloatText(item, this._opts.translate());
        view.label.string = text;
        view.label.color = new Color().fromHEX(FLOAT_ROLE_HEX[item.role]);
        const lineH = FLOAT_TEXT_MOTION.fontSize * 1.6;
        view.transform.setContentSize(estimateFloatWidth(text, FLOAT_TEXT_MOTION.fontSize), lineH);
    }

    private _play(view: FloatView, item: ActiveFloat): void {
        const { node, opacity } = view;
        Tween.stopAllByTarget(node);
        Tween.stopAllByTarget(opacity);
        const startX = item.origin.x;
        const startY = item.origin.y + item.slot * FLOAT_STACK.lineStep;
        node.setPosition(startX, startY, 0);
        opacity.opacity = 255;
        popNode(node, 0.6, 1.12);
        tween(node)
            .to(FLOAT_TEXT_MOTION.duration, { position: new Vec3(startX, startY + FLOAT_TEXT_MOTION.rise, 0) }, { easing: 'quadOut' })
            .call(() => this._finish(item.id))
            .start();
        tween(opacity)
            .delay(FLOAT_TEXT_MOTION.fadeStart)
            .to(FLOAT_TEXT_MOTION.fadeDuration, { opacity: 0 })
            .start();
    }

    private _finish(id: number): void {
        this._active = this._active.filter((f) => f.id !== id);
        this._destroyView(id);
    }

    private _destroyView(id: number): void {
        const view = this._views.get(id);
        if (view === undefined) return;
        Tween.stopAllByTarget(view.node);
        Tween.stopAllByTarget(view.opacity);
        if (view.node.isValid) view.node.destroy();
        this._views.delete(id);
    }

    /** Drop views whose item left the live list (expired or evicted). */
    private _pruneViews(): void {
        const live = new Set(this._active.map((f) => f.id));
        const stale: number[] = [];
        this._views.forEach((_view, id) => { if (!live.has(id)) stale.push(id); });
        stale.forEach((id) => this._destroyView(id));
    }

    /** Re-translate every live float after a locale switch. */
    private _rerenderAll(): void {
        if (!this._usable()) return;
        this._active.forEach((item) => {
            const view = this._views.get(item.id);
            if (view !== undefined && view.node.isValid) this._render(view, item);
        });
    }
}
