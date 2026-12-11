// @spec-source → UI-2-0123／UI-2-0126（幕府大廳勢力圖：平時縮小、事件聚焦、開 UI 時關閉）
/**
 * HallMapTurnPlayer — 大廳勢力圖的播放元件（薄殼）。
 *
 * 只負責把 HallMapStagePose 算好的姿態 tween 到節點上；要播哪幾站、停多久、放多大，
 * 全部由 planHallMapTurn 與 hall-map-layout.json 決定，這裡不做任何判斷。
 *
 * 節點結構（由大廳 screen 建好後指定）：
 *   viewport（UITransform＋Mask，掛在畫布下）→ content（地圖圖層，中心錨點）
 *   ping（事件標記，掛在畫布下）→ pingGlyph（字章 Label）、pingLabel（標籤 Label）
 *
 * Unity 對照：像一個只播 Timeline 的 PlayableDirector，劇本（steps）由外部系統產生。
 */
import { _decorator, Component, Label, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import type { HallMapLayout, HallMapMode, HallMapTurnStep } from '../../core/systems/HallMapFocusPlanner';
import { hallMapStagePose, HallMapCanvasSize, HallMapStagePose } from '../../core/systems/HallMapStagePose';
import { WorldStageController } from '../../core/systems/WorldStageController';
import { isWorldStageFx } from '../../core/systems/WorldStageKindStyle';
import { HallMapFxLayer } from './HallMapFxLayer';

const { ccclass, property } = _decorator;

/** 每一站包一層 id，讓 WorldStageController 排隊、計時、跳過。 */
interface HallMapQueueItem {
    readonly id: string;
    readonly step: HallMapTurnStep;
}

@ccclass('HallMapTurnPlayer')
export class HallMapTurnPlayer extends Component {
    @property(Node) viewport: Node | null = null;
    @property(Node) content: Node | null = null;
    @property(Node) ping: Node | null = null;
    @property(Label) pingGlyph: Label | null = null;
    @property(Label) pingLabel: Label | null = null;
    /** 季節色層：蓋在勢力圖上，位置大小跟著視窗 */
    public tint: Node | null = null;
    /** 只在放大聚焦時顯示的節點（設計稿 mini 模式不顯示階段標籤） */
    public focusOnly: Node[] = [];

    /** 事件效果的預設色（事件本身有 fxColor 時優先；未設定用淡米色）。 */
    public fxColor = '#F2E8C9';
    /** 演出開始／結束時通知（binder 用來顯示或隱藏「跳過」「全部略過」）。 */
    public onPlayingChanged: ((playing: boolean) => void) | null = null;

    private _layout: HallMapLayout | null = null;
    private _canvas: HallMapCanvasSize = { width: 1920, height: 1080 };
    private _queue = new WorldStageController<HallMapQueueItem>({
        durationMs: (item, index) => this._stepDurationMs(item.step, index),
    });
    private _steps: readonly HallMapTurnStep[] = [];
    private _fx: HallMapFxLayer | null = null;
    private _unsubscribe: (() => void) | null = null;

    public configure(layout: HallMapLayout, canvas: HallMapCanvasSize): void {
        this._layout = layout;
        this._canvas = canvas;
    }

    protected onLoad(): void {
        this._unsubscribe = this._queue.subscribe({
            onEventStart: (item, index) => this._onStepStart(item.step, index),
            onEventEnd: () => this._fx?.stop(),
            onFinish: () => {
                // 不論自然播完或全部略過，最後都停在最後一站的姿態。
                const last = this._steps[this._steps.length - 1];
                if (last) this._apply(last.mode, last, true);
                this.onPlayingChanged?.(false);
            },
        });
    }

    /** 直接切換模式（例如開其他 UI 時 hidden、關掉後 mini），會中斷正在播的序列。 */
    public setMode(mode: HallMapMode, instant = false): void {
        this._queue.skipAll();
        this._apply(mode, null, instant);
    }

    /** 播放換季聚焦序列；每一站依 startSec 順序播放，每站停留 1.5～2.5 秒（時長由 _stepDurationMs 決定）。 */
    public playTurn(steps: readonly HallMapTurnStep[]): void {
        this._queue.skipAll();
        this._steps = steps.slice();
        this._queue.load(steps.map((step, i) => ({ id: String(i), step })));
        this.onPlayingChanged?.(this.isPlaying);
    }

    /** 點「跳過」：跳過目前這一站，接下一站。 */
    public skip(): void {
        this._queue.skip();
    }

    /** 點「全部略過」：直接停在最後一站。 */
    public skipAll(): void {
        this._queue.skipAll();
    }

    public get isPlaying(): boolean {
        return this._queue.status === 'playing';
    }

    protected onDestroy(): void {
        this._unsubscribe?.();
        this._fx?.stop();
    }

    protected update(dt: number): void {
        if (this._queue.status === 'playing') this._queue.update(dt * 1000);
    }

    private _stepDurationMs(step: HallMapTurnStep, index: number): number {
        // 每站停 1.5～2.5 秒；取「到下一站的間隔」再夾在範圍內，最後一站用 2 秒。
        const next = this._steps[index + 1];
        const gap = next ? (next.startSec - step.startSec) * 1000 : 2000;
        return Math.min(2500, Math.max(1500, gap));
    }

    private _onStepStart(step: HallMapTurnStep, index: number): void {
        this._apply(step.mode, step, false);
        const fx = step.event?.fx;
        if (fx && isWorldStageFx(fx)) {
            this._fxLayer().play(fx, step.event?.fxColor ?? this.fxColor, this._stepDurationMs(step, index) / 1000, step.line ?? null);
        }
    }

    private _fxLayer(): HallMapFxLayer {
        if (!this._fx) this._fx = new HallMapFxLayer(this.ping ?? this.node);
        return this._fx;
    }

    private _apply(mode: HallMapMode, step: HallMapTurnStep | null, instant: boolean): void {
        if (!this._layout) return;
        const pose = hallMapStagePose(mode, step?.focus ?? null, this._layout, this._canvas);
        const sec = instant ? 0 : this._layout.transitionSec;
        this._tweenRect(this.viewport, pose.viewport, sec);
        this._tweenRect(this.tint, pose.viewport, sec);
        this._tweenRect(this.content, pose.content, sec);
        if (this.viewport) this.viewport.active = pose.viewport.visible;
        if (this.tint) this.tint.active = pose.viewport.visible;
        for (const node of this.focusOnly) node.active = mode === 'focus';
        this._applyPing(pose, step);
    }

    private _tweenRect(node: Node | null, r: { x: number; y: number; width: number; height: number }, sec: number): void {
        if (!node) return;
        const ui = node.getComponent(UITransform);
        Tween.stopAllByTarget(node);
        if (sec <= 0) {
            node.setPosition(r.x, r.y, 0);
            ui?.setContentSize(r.width, r.height);
            return;
        }
        tween(node).to(sec, { position: new Vec3(r.x, r.y, 0) }, { easing: 'sineInOut' }).start();
        if (ui) {
            Tween.stopAllByTarget(ui);
            tween(ui).to(sec, { width: r.width, height: r.height }, { easing: 'sineInOut' }).start();
        }
    }

    private _applyPing(pose: HallMapStagePose, step: HallMapTurnStep | null): void {
        if (!this.ping) return;
        this.ping.active = pose.ping.visible;
        if (!pose.ping.visible) return;
        this.ping.setPosition(pose.ping.x, pose.ping.y, 0);
        if (this.pingGlyph) this.pingGlyph.string = step?.event?.glyph ?? '';
        if (this.pingLabel) {
            this.pingLabel.string = step?.event?.label ?? '';
            // 標籤放在標記左邊或右邊，避免超出地圖。
            const x = Math.abs(this.pingLabel.node.position.x);
            this.pingLabel.node.setPosition(pose.ping.labelSide === 'left' ? -x : x, this.pingLabel.node.position.y, 0);
        }
        // 事件章落下：從上方縮小落入，再回原位。
        const glyphNode = this.pingGlyph?.node;
        if (glyphNode) {
            Tween.stopAllByTarget(glyphNode);
            const base = glyphNode.position.clone();
            glyphNode.setPosition(base.x, base.y + 60, 0);
            glyphNode.setScale(0.3, 0.3, 1);
            tween(glyphNode)
                .to(0.5, { position: base, scale: new Vec3(1, 1, 1) }, { easing: 'backOut' })
                .start();
        }
    }
}
