import { _decorator, Color, Component, Graphics, input, Input, Label, Node, sys, UITransform, view, Widget } from 'cc';
import { peekOrientation } from '../core/OrientationManager';
import { currentScreenCssScale } from '../core/ReadableText';
import { todayThreeCardFit, todayThreeDock, todayThreeHeaderHeight, todayThreeRowHeight, type TodayThreeDock, type TodayThreeFit, type TodayThreeFitInput, type TodayThreeTopRow } from '../core/TodayThreeCardFit';
import type { TodayThreeView } from '../../core/systems/TodayThreeTasks';
import type { PanelTranslate } from './BondingAndEpithetPanel';
import { MaterialPlate } from './MaterialPlate';

const { ccclass } = _decorator;

const RADIUS = 12;

/** 節點上移除捕獲階段監聽的簽名 */
interface CaptureListenerHost {
    off(type: string, callback: (...args: never[]) => void, target: unknown, useCapture: boolean): void;
}

export interface TodayThreeCardHandlers {
    /** 點某一項：target 為 'season' 或大廳功能 id */
    onItem: (target: string) => void;
    /** 手動收起／展開 */
    onToggle: (collapsed: boolean) => void;
    /** 橫屏頂列空位；量不到回 null（收合條留在原位置） */
    topRow?: () => TodayThreeTopRow | null;
    /** 點卡外要不要收起：教學、開場、彈窗開著時回 false */
    canDismiss?: () => boolean;
}

/**
 * 大廳「今天三件事」小卡（PROG-2-10752）
 * - 節點在程式內建立（背景用 Graphics 畫圓角矩形，不需要圖檔），只建一次，之後只更新文字與顯示。
 * - 三列是白瓷次鈕（MaterialPlate），整列可按，右端一個小箭頭；材質圖載不到時只剩文字，照樣可按。
 * - 位置與大小由 core/TodayThreeCardFit 依視窗換算（不蓋住任務牆、首年目標列、主鈕與季報信箱），畫布尺寸改變時重排。
 * - 程式建的節點預設在 DEFAULT 層、UI 相機畫不到：整串沿用父節點（大廳）的 layer。
 * - 狀態與規則全在 core/systems/TodayThreeTasks.ts；本元件只負責畫與轉送點擊。
 */
@ccclass('TodayThreeTasksCard')
export class TodayThreeTasksCard extends Component {
    /** 橫屏預設收成一條標題列，玩家點開後這次遊戲期間記住（跨大廳重載；不寫存檔） */
    public static openedInLandscape = false;
    /** 點卡外收起：只記在這次遊戲期間，不寫存檔 */
    public static dismissed = false;

    private _t: PanelTranslate = (key) => key;
    private _handlers: TodayThreeCardHandlers | null = null;
    private _title: Label | null = null;
    private _toggle: Label | null = null;
    private _body: Node | null = null;
    private _rowLabels: Label[] = [];
    private _arrows: Label[] = [];
    private _rowNodes: Node[] = [];
    private _checks: Label[] = [];
    private _ticks: Label[] = [];
    private _dock: TodayThreeDock | null = null;
    private _canvas: { width: number; height: number } | null = null;
    private _bg: Graphics | null = null;
    private _collapsed = false;
    private _view: TodayThreeView | null = null;
    private _fit: TodayThreeFit | null = null;

    /** 建立子節點（只做一次）；之後呼叫 refresh 更新 */
    public mount(t: PanelTranslate, handlers: TodayThreeCardHandlers): void {
        this._t = t;
        this._handlers = handlers;
        const transform = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        transform.setAnchorPoint(0, 1);
        const widget = this.node.getComponent(Widget);
        if (widget) widget.enabled = false;
        this._bg = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);

        this._title = this.makeLabel('title');
        this._toggle = this.makeLabel('toggle');
        // 整條標題列都是開關（手指按得到）
        for (const node of [this._title.node, this._toggle.node]) {
            node.on(Node.EventType.TOUCH_END, () => {
                const collapsed = !this._collapsed;
                if (!collapsed) TodayThreeTasksCard.dismissed = false;
                if (this._fit && !this._fit.portrait) TodayThreeTasksCard.openedInLandscape = !collapsed;
                this._handlers?.onToggle(collapsed);
            });
        }

        this._body = new Node('body');
        this._body.setParent(this.node);
        this._body.setPosition(0, 0, 0);
        for (let i = 0; i < 3; i++) {
            const row = new Node(`row${i}`);
            row.setParent(this._body);
            const rowTransform = row.addComponent(UITransform);
            rowTransform.setAnchorPoint(0, 1);
            // 文字與箭頭放在子節點：材質底圖是列的第一個子節點，字在列本身的話會被底圖蓋住
            const label = this.makeRowLabel(row, 'text');
            label.enableWrapText = true;
            // 勾選框用既有字型的字元，不新增圖檔：框一直在，完成時疊一個勾
            const check = this.makeRowLabel(row, 'check');
            check.string = '□';
            check.horizontalAlign = Label.HorizontalAlign.CENTER;
            const tick = this.makeRowLabel(row, 'tick');
            tick.string = '✓';
            tick.horizontalAlign = Label.HorizontalAlign.CENTER;
            this._checks.push(check);
            this._ticks.push(tick);
            const arrow = this.makeRowLabel(row, 'arrow');
            arrow.string = '›';
            arrow.horizontalAlign = Label.HorizontalAlign.CENTER;
            row.on(Node.EventType.TOUCH_END, () => {
                const item = this._view?.items[i];
                if (item) this._handlers?.onItem(item.target);
            });
            this._rowLabels.push(label);
            this._arrows.push(arrow);
            this._rowNodes.push(row);
        }
        this.applyLayer();
        this.node.parent?.on(Node.EventType.SIZE_CHANGED, this.relayout, this);
        // 點卡外收起：只監聽、不擋事件。大廳上的按鈕走父節點捕獲，空白處走全域輸入
        this.node.parent?.on(Node.EventType.TOUCH_START, this._onOutside, this, true);
        input.on(Input.EventType.TOUCH_START, this._onOutside, this);
        this.relayout();
        // 頂列可能比小卡晚排好、資源列也可能變寬：收合時每半秒重量一次，空位變了才重排
        this.schedule?.(this.recheckDock, 0.5);
    }

    private readonly recheckDock = (): void => {
        const fit = this._fit;
        if (!fit || !this._view || !this._collapsed || !this.node.active) return;
        const next = todayThreeDock(this._handlers?.topRow?.() ?? null, fit, this._cssScale);
        if (JSON.stringify(next) !== JSON.stringify(this._dock)) this.refresh(this._view);
    };

    protected onDestroy(): void {
        this.node.parent?.off(Node.EventType.SIZE_CHANGED, this.relayout, this);
        // 移除時 useCapture 要跟掛上時一致（true）；引擎的 off 收第四個參數
        const parent = this.node.parent as unknown as CaptureListenerHost | null;
        parent?.off(Node.EventType.TOUCH_START, this._onOutside, this, true);
        input.off(Input.EventType.TOUCH_START, this._onOutside, this);
    }

    private _onOutside(event: { getUILocation?: () => { x: number; y: number } }): void {
        if (this._collapsed || !this.node.activeInHierarchy || this._handlers?.canDismiss?.() === false) return;
        const loc = event.getUILocation?.();
        const box = this.node.getComponent(UITransform)?.getBoundingBoxToWorld?.();
        if (!loc || !box) return;
        // getUILocation 是畫布座標，世界框要扣掉畫布原點才同一空間
        const canvas = this.node.parent;
        const ctf = canvas?.getComponent(UITransform);
        const ox = canvas && ctf ? canvas.worldPosition.x - ctf.width * ctf.anchorX : 0;
        const oy = canvas && ctf ? canvas.worldPosition.y - ctf.height * ctf.anchorY : 0;
        const x = box.x - ox, y = box.y - oy;
        if (loc.x >= x && loc.x <= x + box.width && loc.y >= y && loc.y <= y + box.height) return;
        TodayThreeTasksCard.dismissed = true;
        TodayThreeTasksCard.openedInLandscape = false;
        if (this._view) this.refresh(this._view);
    }

    /** 依目前畫布大小與視窗縮放重排；測試可直接給尺寸 */
    public relayout(input?: TodayThreeFitInput): void {
        const env = input && typeof input.canvasWidth === 'number' ? input : this.currentFitInput();
        const fit = todayThreeCardFit(env);
        this._fit = fit;
        this._canvas = { width: env.canvasWidth, height: env.canvasHeight };
        this._cssScale = env.cssScale;
        if (this._view) this.refresh(this._view);
    }

    private _cssScale = 1;

    /** 本節點位置與標題列；收合且頂列有空位時放頂列。回傳卡寬與標題列高 */
    private placeHeader(fit: TodayThreeFit, title: string): { width: number; height: number } {
        const canvas = this._canvas!;
        this._dock = this._collapsed ? todayThreeDock(this._handlers?.topRow?.() ?? null, fit, this._cssScale) : null;
        const left = this._dock?.left ?? fit.left;
        const top = this._dock?.top ?? fit.top;
        // 父節點（大廳）錨點在中央；本節點錨點在左上角
        this.node.setPosition(left - canvas.width / 2, canvas.height / 2 - top, 0);
        const width = this._dock?.width ?? fit.width;
        const { padding } = fit;
        const toggleWidth = fit.narrow || this._dock ? 0 : fit.rowHeight * 2;
        if (this._title) this._title.string = `${title}${toggleWidth === 0 && this._collapsed ? ' ▼' : ''}`;
        if (this._toggle) this._toggle.string = toggleWidth === 0 ? '' : this._collapsed ? this._t('todayThree.expand') : this._t('todayThree.collapse');
        const titleWidth = width - padding * 2 - toggleWidth;
        const height = todayThreeHeaderHeight(fit, this._title?.string ?? '', titleWidth);
        if (this._title) this._title.enableWrapText = true;
        this.place(this._title, padding, 0, titleWidth, height);
        this.place(this._toggle, width - padding - toggleWidth, 0, toggleWidth, height);
        return { width, height };
    }

    private currentFitInput(): TodayThreeFitInput {
        const canvas = this.node.parent?.getComponent(UITransform);
        const visible = view.getVisibleSize();
        const safe = sys.getSafeAreaRect?.();
        return {
            canvasWidth: canvas?.width || visible.width,
            canvasHeight: canvas?.height || visible.height,
            cssScale: currentScreenCssScale(),
            portrait: peekOrientation() === 'portrait',
            safeTop: safe ? Math.max(0, visible.height - safe.y - safe.height) : 0,
        };
    }

    private applyLayer(): void {
        const layer = this.node.parent?.layer ?? this.node.layer;
        const walk = (node: Node): void => {
            node.layer = layer;
            node.children.forEach(walk);
        };
        walk(this.node);
    }

    /** 依 view 更新文字、展開狀態與背景高度；不可見時整塊隱藏 */
    public refresh(view: TodayThreeView): void {
        this._view = view;
        this.node.active = view.visible;
        const fit = this._fit;
        if (!view.visible || !this._bg || !fit) return;
        this.applyLayer();
        // 存檔的收起照舊；橫屏沒點開過也先收著（不蓋住大廳中央的人物）
        this._collapsed = view.collapsed || TodayThreeTasksCard.dismissed || (!fit.portrait && !TodayThreeTasksCard.openedInLandscape);
        const t = this._t;
        const header = this.placeHeader(fit, `${t('todayThree.title')}  ${view.doneCount}/${view.total}`);
        const rows = this._collapsed ? 0 : view.items.length;
        if (this._body) this._body.active = !this._collapsed;
        view.items.forEach((item, index) => {
            const row = this._rowNodes[index];
            const label = this._rowLabels[index];
            if (!row || !label) return;
            row.active = !this._collapsed;
            label.string = t(item.nameKey);
            this._ticks[index].node.active = item.done;
        });
        this.redraw(fit, header, this.layoutRows(fit, rows, header.height));
    }

    /** 排三列（高度跟著文字行數），回傳列區總高 */
    private layoutRows(fit: TodayThreeFit, rows: number, headerHeight: number): number {
        const { padding, rowGap, arrowWidth, checkWidth } = fit;
        const rowWidth = fit.width - padding * 2;
        let y = 0;
        for (let i = 0; i < rows; i++) {
            const row = this._rowNodes[i];
            if (!row) break;
            const label = this._rowLabels[i];
            const height = todayThreeRowHeight(fit, label.string);
            row.getComponent(UITransform)?.setContentSize(rowWidth, height);
            row.setPosition(padding, -headerHeight - y, 0);
            this.place(this._checks[i], 0, 0, checkWidth + padding, height);
            this.place(this._ticks[i], 0, 0, checkWidth + padding, height);
            this.place(label, checkWidth + padding, 0, rowWidth - checkWidth - padding - arrowWidth, height);
            this.place(this._arrows[i], rowWidth - arrowWidth, 0, arrowWidth, height);
            MaterialPlate.attach(row, { kind: 'sub', material: 'porcelain' });
            y += height + rowGap;
        }
        return y > 0 ? y - rowGap : 0;
    }

    private redraw(fit: TodayThreeFit, header: { width: number; height: number }, rowsHeight: number): void {
        const height = header.height + (rowsHeight > 0 ? rowsHeight + fit.padding : 0);
        this.node.getComponent(UITransform)?.setContentSize(header.width, height);
        const g = this._bg;
        if (!g) return;
        g.clear();
        g.fillColor = new Color(255, 248, 230, 240);
        g.roundRect(0, -height, header.width, height, RADIUS);
        g.fill();
    }

    private place(label: Label | null, x: number, y: number, width: number, height: number): void {
        if (!label || !this._fit) return;
        label.node.getComponent(UITransform)?.setContentSize(width, height);
        label.node.setPosition(x, y, 0);
        label.fontSize = this._fit.font;
        label.lineHeight = this._fit.lineHeight;
    }

    private makeRowLabel(row: Node, name: string): Label {
        const node = new Node(name);
        node.setParent(row);
        node.addComponent(UITransform).setAnchorPoint(0, 1);
        const label = node.addComponent(Label);
        label.overflow = Label.Overflow.SHRINK;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.color = new Color().fromHEX('#3B2410');
        return label;
    }

    private makeLabel(name: string): Label {
        const node = new Node(name);
        node.setParent(this.node);
        const transform = node.addComponent(UITransform);
        transform.setAnchorPoint(0, 1);
        const label = node.addComponent(Label);
        label.overflow = Label.Overflow.SHRINK;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        // 標題深藍
        label.color = new Color().fromHEX('#1F3A6E');
        return label;
    }
}
