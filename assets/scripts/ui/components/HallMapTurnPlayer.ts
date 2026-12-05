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
import type { HallMapCue } from '../../core/systems/HallMapWorldEventCue';

const { ccclass, property } = _decorator;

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
    /** 事件推近時顯示的「略過」鈕（至少 44px，由畫面建立） */
    public skipButton: Node | null = null;
    /** 每站推近開始時呼叫；PROG-2-10482／10483 的外交、軍事演出從這裡掛勾（預留 hook） */
    public onCueBegin: ((cue: HallMapCue) => void) | null = null;

    private _layout: HallMapLayout | null = null;
    private _canvas: HallMapCanvasSize = { width: 1920, height: 1080 };
    private _timers: Array<() => void> = [];
    /** 事件推近佇列：一件播完（推近→停留）才進下一件，全部播完拉回 mini */
    private _cueQueue: HallMapCue[] = [];
    private _cueRunning = false;
    private _cueRun: (() => void) | null = null;
    private _currentCue: HallMapCue | null = null;
    /** 換季聚焦序列播放中：事件推近等它結束再開始 */
    private _seasonBusy = false;

    public configure(layout: HallMapLayout, canvas: HallMapCanvasSize): void {
        this._layout = layout;
        this._canvas = canvas;
    }

    /** 直接切換模式（例如開其他 UI 時 hidden、關掉後 mini），會中斷正在播的序列。 */
    public setMode(mode: HallMapMode, instant = false): void {
        this._clearCues();
        this._cancelTimers();
        this._apply(mode, null, instant);
    }

    /** 播放換季聚焦序列；每一站在 startSec 時切過去。 */
    public playTurn(steps: readonly HallMapTurnStep[]): void {
        this._cancelTimers();
        // 換季序列插進來時，正在推近的事件退回佇列最前面，等換季播完再接著播
        if (this._cueRunning) {
            if (this._currentCue) this._cueQueue.unshift(this._currentCue);
            this._currentCue = null;
            this._unscheduleCue();
            this._cueRun = () => this._nextCue();
            this.scheduleOnce(this._cueRun, 0.25);
        }
        for (const step of steps) {
            const run = () => {
                this._apply(step.mode, step, false);
            };
            this.scheduleOnce(run, step.startSec);
            this._timers.push(run);
        }
        this._seasonBusy = true;
        const end = () => { this._seasonBusy = false; };
        const last = steps[steps.length - 1];
        this.scheduleOnce(end, (last?.startSec ?? 0) + (this._layout?.transitionSec ?? 0));
        this._timers.push(end);
    }

    /**
     * 加入事件推近佇列（PROG-2-10481）：逐件推近到事發州、停留 dwellSec 後才換下一件；
     * 全部播完拉回 mini。換季聚焦播放中會先等它結束。
     */
    public enqueueCues(cues: readonly HallMapCue[]): void {
        if (!this._layout || cues.length === 0) return;
        this._cueQueue.push(...cues);
        if (this._cueRunning) return;
        this._cueRunning = true;
        this._nextCue();
    }

    /** 略過：清空佇列並立刻拉回 mini */
    public skipCues(): void {
        const wasRunning = this._cueRunning;
        this._clearCues();
        if (wasRunning && !this._seasonBusy) this._apply('mini', null, false);
    }

    protected onDestroy(): void {
        this._clearCues();
        this._cancelTimers();
    }

    private _nextCue(): void {
        this._unscheduleCue();
        if (!this._layout) return;
        if (this._seasonBusy) {
            this._cueRun = () => this._nextCue();
            this.scheduleOnce(this._cueRun, 0.25);
            return;
        }
        const cue = this._cueQueue.shift();
        this._currentCue = cue ?? null;
        if (!cue) {
            this._cueRunning = false;
            this._setSkipVisible(false);
            this._apply('mini', null, false);
            return;
        }
        this._setSkipVisible(true);
        this._apply('focus', cue.step, false);
        this.onCueBegin?.(cue);
        this._cueRun = () => this._nextCue();
        this.scheduleOnce(this._cueRun, this._layout.transitionSec + this._layout.seasonTurn.dwellSec);
    }

    private _clearCues(): void {
        this._unscheduleCue();
        this._cueQueue = [];
        this._currentCue = null;
        this._cueRunning = false;
        this._setSkipVisible(false);
    }

    private _unscheduleCue(): void {
        if (this._cueRun) this.unschedule(this._cueRun);
        this._cueRun = null;
    }

    private _setSkipVisible(visible: boolean): void {
        if (this.skipButton) this.skipButton.active = visible;
    }

    private _cancelTimers(): void {
        for (const run of this._timers) this.unschedule(run);
        this._timers = [];
        this._seasonBusy = false;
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
