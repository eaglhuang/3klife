// @spec-source → 主戰場UI規格書.md §4.5 敵方思考中（doc_ui_0001，PROG-2-1891）
/**
 * EnemyThinkingComposite — 敵方回合「敵軍行動中…」細帶提示
 *
 * 以 `enemy-thinking-screen` 三層 spec 建構；setVisible(true) 後透明度呼吸、句尾點數循環，
 * setVisible(false) 停止動畫並隱藏。不擋點擊（敵方回合本來就不能操作）。
 *
 * 文字不再每幀整串重設：基底字（ThinkingText）、加速標示各一個 Label 固定不動；
 * 三個點各是一個 Label 節點，依經過秒數切 active。橫排由 Layout 置中，點數增減時整排自動重新置中。
 *
 * Unity 對照：Overlay Canvas 上的 Loading 指示器，用 DOTween 做 CanvasGroup alpha 往返。
 */
import { _decorator, instantiate, Label, Layout, Node, Tween, tween, UIOpacity, UITransform, Widget } from 'cc';
import { CompositePanel } from '../core/CompositePanel';
import { UITemplateBinder } from '../core/UITemplateBinder';
import { ENEMY_THINKING_BREATH, ENEMY_THINKING_DOT_STEP_SEC, enemyThinkingSpeedNote } from '../../core/systems/EnemyThinkingView';
import { ENEMY_TURN_PLAYBACK_SCALE } from '../../core/systems/BattleTimeScale';
import { services } from '../../core/managers/ServiceLoader';

const { ccclass } = _decorator;

const ENEMY_THINKING_KEY = 'battle.enemy_thinking';
const DOT_COUNT = 3;
const ROW_HEIGHT = 44;

/** 依目前語系取「敵軍行動中」基底字；鍵缺譯時回到繁中原文。翻譯若自帶尾端 …／... 則去掉，點由節點負責 */
function localizedThinkingBase(): string {
    const translated = services().i18n?.t(ENEMY_THINKING_KEY);
    const base = translated && translated !== ENEMY_THINKING_KEY ? translated : '敵軍行動中';
    return base.replace(/[….]+\s*$/u, '');
}

/** 經過秒數對應的點數（1～3 循環），與 enemyThinkingText 同一節奏 */
function dotCountAt(elapsedSec: number): number {
    const t = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0;
    return (Math.floor(t / ENEMY_THINKING_DOT_STEP_SEC) % DOT_COUNT) + 1;
}

@ccclass('EnemyThinkingComposite')
export class EnemyThinkingComposite extends CompositePanel {
    private _isMounted = false;
    private _visible = false;
    private _label: Label | null = null;
    private _note: Label | null = null;
    private _dots: Node[] = [];
    private _layout: Layout | null = null;
    private _dotCount = 0;
    private _tween: Tween<UIOpacity> | null = null;
    private _elapsedSec = 0;

    protected onDestroy(): void {
        this._stop();
        this.unmount();
        this._isMounted = false;
    }

    public async setVisible(visible: boolean): Promise<void> {
        this._visible = visible;
        if (!visible) {
            this._stop();
            this.node.active = false;
            return;
        }
        if (!this._isMounted) {
            await this.mount('enemy-thinking-screen');
            this._isMounted = true;
            // 掛載等待期間可能已收到隱藏要求
            if (!this._visible) {
                this.node.active = false;
                return;
            }
        }
        if (this.node.parent) this.node.setSiblingIndex(this.node.parent.children.length - 1);
        this.node.active = true;
        this._start();
    }

    protected override _onAfterBuildReady(binder: UITemplateBinder): void {
        const label = binder.getLabel('ThinkingText');
        this._label = label;
        this._buildRow(label);
    }

    /** 把 ThinkingText 收進橫排 Layout，並複製出三個點節點與一個加速標示節點（每次掛載重建） */
    private _buildRow(base: Label): void {
        const parent = base.node.parent;
        if (!parent) return;
        base.overflow = Label.Overflow.NONE;
        base.node.getComponent(Widget)?.destroy();

        const row = new Node('ThinkingRow');
        row.layer = base.node.layer;
        row.addComponent(UITransform).setContentSize(0, ROW_HEIGHT);
        const layout = row.addComponent(Layout);
        layout.type = Layout.Type.HORIZONTAL;
        layout.resizeMode = Layout.ResizeMode.CONTAINER;
        layout.spacingX = 0;
        this._layout = layout;
        const rowWidget = row.addComponent(Widget);
        rowWidget.isAlignHorizontalCenter = true;
        rowWidget.horizontalCenter = 0;
        rowWidget.isAlignVerticalCenter = true;
        rowWidget.verticalCenter = 0;
        parent.addChild(row);

        base.node.removeFromParent();
        row.addChild(base.node);

        this._dots = [];
        for (let i = 0; i < DOT_COUNT; i++) {
            const dot = instantiate(base.node);
            dot.name = `ThinkingDot${i + 1}`;
            dot.getComponent(Label)!.string = '.';
            row.addChild(dot);
            dot.active = false;
            this._dots.push(dot);
        }
        const noteNode = instantiate(base.node);
        noteNode.name = 'ThinkingSpeedNote';
        noteNode.getComponent(Label)!.string = '';
        row.addChild(noteNode);
        this._note = noteNode.getComponent(Label);
        this._dotCount = 0;
    }

    protected update(dt: number): void {
        if (!this._visible || !this._label || this._dots.length === 0) return;
        this._elapsedSec += dt;
        this._setDotCount(dotCountAt(this._elapsedSec));
    }

    private _setDotCount(n: number): void {
        if (n === this._dotCount) return;
        this._dotCount = n;
        this._dots.forEach((dot, i) => { dot.active = i < n; });
        this._layout?.updateLayout();
    }

    /** 文字只在內容真的改變時才寫入（寫入即重畫），開始播放時呼叫一次 */
    private _refreshTexts(): void {
        if (!this._label || !this._note) return;
        const base = localizedThinkingBase();
        const note = enemyThinkingSpeedNote(ENEMY_TURN_PLAYBACK_SCALE);
        let changed = false;
        if (this._label.string !== base) { this._label.string = base; changed = true; }
        if (this._note.string !== note) { this._note.string = note; changed = true; }
        if (changed) {
            this._label.updateRenderData(true);
            this._note.updateRenderData(true);
            this._layout?.updateLayout();
        }
    }

    private _start(): void {
        this._stop();
        this._elapsedSec = 0;
        this._refreshTexts();
        this._setDotCount(dotCountAt(0));
        const opacity = this.node.getComponent(UIOpacity) ?? this.node.addComponent(UIOpacity);
        const { minOpacity, maxOpacity, halfPeriodSec } = ENEMY_THINKING_BREATH;
        opacity.opacity = maxOpacity;
        this._tween = tween(opacity)
            .to(halfPeriodSec, { opacity: minOpacity })
            .to(halfPeriodSec, { opacity: maxOpacity })
            .union()
            .repeatForever()
            .start();
    }

    /** 停止呼吸並把點數狀態歸零（下次 _start 會從一個點重新開始） */
    private _stop(): void {
        this._tween?.stop();
        this._tween = null;
        this._elapsedSec = 0;
        for (const dot of this._dots) {
            if (dot.isValid) dot.active = false;
        }
        this._dotCount = 0;
    }
}
