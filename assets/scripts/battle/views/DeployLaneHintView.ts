// @spec-source → 戰場策略相剋與即時將階晉升功能規格書.md (doc_spec_0309) §2.1、§3；PROG-2-11151
/**
 * DeployLaneHintView — 選兵卡後，在部署列的空格上顯示同一路正面敵軍的兵種符號與「剋敵／被剋／均勢」；
 * 拖到某格時在上方顯示兵種戰術剋制說明。只顯示、不攔截點擊、不改任何戰鬥狀態。
 *
 * 5 個路籤與 1 個說明框只建一次、之後重用；位置由棋盤格投影，大小跟格寬成比例（不寫死畫面像素）。
 * 判定在 shared/DeployLaneHint.ts（純邏輯）。
 *
 * 拖曳懸停直接聽來源卡片的移動事件：卡片節點吃掉觸控後，全域 input 收不到移動。
 * 棋盤懸停格高亮由 DeployComposite 負責，這裡只管說明框。
 * 左上角兵種資訊窗與路籤重疊時，請資訊窗縮短高度（PROG-2-11190），路籤不離開自己那一格。
 *
 * Unity 對照：World-to-Screen 的 HUD 標記池（5 個固定 prefab 實例），Presenter 定時刷新。
 */
import { _decorator, Camera, Canvas, Color, Component, EventTouch, Graphics, Label, LabelOutline, Node, UITransform, Vec3 } from 'cc';
import { EVENT_NAMES, Faction, GAME_CONFIG, TerrainType, TroopType } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import { activeBattlePhoneFrame } from '../../ui/core/BattlePhoneFrame';
import { UI_EVENTS } from '../../ui/core/UIEvents';
import { TroopTypeBadge } from '../../ui/shared/TroopTypeBadge';
import type { BattleController } from '../controllers/BattleController';
import { resolveBattleTacticBehavior } from '../shared/BattleTacticBehavior';
import { deployCellHint } from '../shared/DeployCellHint';
import { evaluateDeployLanes, layoutLaneCallout, panelBottomLimit, type HintChipBox, type HintPanelSpan, type LaneEnemy, type LaneHint, type LaneVerdict } from '../shared/DeployLaneHint';

const { ccclass } = _decorator;

const NODE_NAME = 'DeployLaneHint';
const DEPLOY_DEPTH = 0;
const REFRESH_SEC = 0.25;
/** 路籤的設計尺寸；實際大小用節點縮放對齊格寬 */
const CHIP_W = 136;
const CHIP_H = 46;
const BADGE_SIZE = 40;
/** 路籤寬占格寬的比例 */
const CHIP_CELL_RATIO = 0.86;
const CALLOUT_W = 460;
const CALLOUT_H = 48;
/** 說明框寬占格寬的比例 */
const CALLOUT_CELL_RATIO = 2.6;
/** 資訊窗底緣與路籤頂緣的間隙（格寬倍數） */
const PANEL_GAP = 0.08;
/** 說明框與路籤帶之間的間距（格寬倍數） */
const CALLOUT_GAP_CELL_RATIO = 0.12;

const VERDICT_FILL: Record<LaneVerdict, Color> = {
    advantage: new Color(24, 96, 46, 230),
    disadvantage: new Color(138, 36, 28, 230),
    even: new Color(52, 48, 40, 220),
};
const BORDER = new Color(226, 196, 126, 255);
const TEXT = new Color(255, 246, 220, 255);
const OUTLINE = new Color(20, 12, 4, 255);

export interface DeployLaneHintHost {
    getController(): BattleController | null;
    getCellWorldPosition(lane: number, depth: number): Vec3 | null;
    getBoardCamera(): Camera | null;
    /** 螢幕座標落在哪一格（與放開部署同一套判定） */
    raycastCell(screenX: number, screenY: number): { lane: number; depth: number } | null;
    /** 兵種資訊窗的畫面範圍（世界座標）；沒開時回 null */
    getInfoPanelSpan(): HintPanelSpan | null;
    /** 資訊窗底緣下限（世界座標 y）；null＝還原 */
    setInfoPanelBottomLimit(worldY: number | null): void;
}

interface Chip {
    node: Node;
    background: Graphics;
    badge: TroopTypeBadge;
    label: Label;
    verdict: LaneVerdict | null;
}

@ccclass('DeployLaneHintView')
export class DeployLaneHintView extends Component {
    private host: DeployLaneHintHost | null = null;
    private canvas: Node | null = null;
    private readonly chips: Chip[] = [];
    private callout: Node | null = null;
    private calloutLabel: Label | null = null;
    private troop: TroopType | null = null;
    private hover: { lane: number; depth: number } | null = null;
    private dragSource: Node | null = null;
    private hints: LaneHint[] = [];
    private readonly unsubs: Array<() => void> = [];
    private readonly screenBuffer = new Vec3();
    private readonly pointBuffer = new Vec3();

    /** 掛在 Canvas 下（同名只掛一次）；排在單位頭頂層之上、HUD 面板之下 */
    public static mount(canvas: Node, host: DeployLaneHintHost): DeployLaneHintView {
        const existing = canvas.getChildByName(NODE_NAME)?.getComponent(DeployLaneHintView);
        if (existing) return existing;
        const node = new Node(NODE_NAME);
        node.layer = canvas.layer;
        node.addComponent(UITransform);
        canvas.addChild(node);
        const overlay = canvas.getChildByName('UnitOverlayRoot');
        if (overlay) node.setSiblingIndex(overlay.getSiblingIndex() + 1);
        const view = node.addComponent(DeployLaneHintView);
        view.setup(canvas, host);
        return view;
    }

    /** 拖曳懸停格；null 代表離開棋盤或拖曳結束 */
    private setHover(cell: { lane: number; depth: number } | null): void {
        if (cell?.lane === this.hover?.lane && cell?.depth === this.hover?.depth) return;
        this.hover = cell;
        this.renderCallout();
    }

    private watchDrag(source: Node | null): void {
        this.unwatchDrag();
        if (!source?.isValid) return;
        this.dragSource = source;
        source.on(Node.EventType.TOUCH_MOVE, this.onDragMove, this);
        source.on(Node.EventType.TOUCH_END, this.onDragStop, this);
        source.on(Node.EventType.TOUCH_CANCEL, this.onDragStop, this);
    }

    private unwatchDrag(): void {
        const source = this.dragSource;
        this.dragSource = null;
        if (!source?.isValid) return;
        source.off(Node.EventType.TOUCH_MOVE, this.onDragMove, this);
        source.off(Node.EventType.TOUCH_END, this.onDragStop, this);
        source.off(Node.EventType.TOUCH_CANCEL, this.onDragStop, this);
    }

    private onDragMove(ev: EventTouch): void {
        const point = ev.getLocation();
        const cell = this.host?.raycastCell(point.x, point.y) ?? null;
        this.setHover(cell);
    }

    private onDragStop(): void {
        this.unwatchDrag();
        this.setHover(null);
    }

    protected onDestroy(): void {
        this.unwatchDrag();
        for (const off of this.unsubs) off();
        this.unsubs.length = 0;
    }

    private setup(canvas: Node, host: DeployLaneHintHost): void {
        this.canvas = canvas;
        this.host = host;
        for (let lane = 0; lane < GAME_CONFIG.GRID_LANES; lane++) this.chips.push(this.buildChip(lane));
        this.buildCallout();
        const event = services().event;
        const pick = (payload: { data: { unitType: string } }): void => this.select(payload.data.unitType as TroopType);
        this.unsubs.push(
            event.on(UI_EVENTS.CardSelected, pick),
            event.on(UI_EVENTS.CardDragStart, (payload: { ev: EventTouch; data: { unitType: string } }) => {
                pick(payload);
                this.watchDrag(payload.ev?.target as Node | null);
            }),
            event.on(UI_EVENTS.CardShortTapped, () => this.clear()),
            event.on(EVENT_NAMES.UnitDeployed, (payload: { faction: Faction }) => {
                if (payload.faction === Faction.Player) this.clear();
            }),
            event.on(EVENT_NAMES.TurnPhaseChanged, () => this.clear()),
            event.on(EVENT_NAMES.BattleEnded, () => this.clear()),
        );
    }

    private select(troop: TroopType): void {
        this.troop = troop;
        this.unschedule(this.refresh);
        this.schedule(this.refresh, REFRESH_SEC);
        this.refresh();
    }

    private clear(): void {
        this.troop = null;
        this.hover = null;
        this.hints = [];
        this.unschedule(this.refresh);
        this.hideAll();
    }

    private hideAll(): void {
        for (const chip of this.chips) chip.node.active = false;
        if (this.callout) this.callout.active = false;
        this.host?.setInfoPanelBottomLimit(null);
    }

    /** 資訊窗開著時，依它正下方最高的路籤限制底緣；沒開就維持上次的值 */
    private keepPanelAboveChips(cellWidth: number): void {
        const span = this.host?.getInfoPanelSpan();
        if (!span) return;
        const boxes: HintChipBox[] = [];
        for (const chip of this.chips) {
            if (!chip.node.active) continue;
            const { x, y } = chip.node.worldPosition;
            const scale = chip.node.worldScale.y;
            boxes.push({ x, top: y + (CHIP_H / 2) * scale + cellWidth * PANEL_GAP, halfWidth: (CHIP_W / 2) * scale });
        }
        this.host?.setInfoPanelBottomLimit(panelBottomLimit(span, boxes));
    }

    private refresh = (): void => {
        const ctrl = this.host?.getController();
        if (!ctrl || !this.troop) return;
        // 結算中、本回合名額用完、或正在放主將時不顯示
        if (!ctrl.canUsePlayerSkills() || ctrl.isWaitingDuelPlacement || ctrl.getPlayerDeployProgress().reached) {
            this.hideAll();
            return;
        }
        const state = ctrl.state;
        const hidden = resolveBattleTacticBehavior(state.battleTactic).isFactionHiddenFrom(Faction.Player, Faction.Enemy, state);
        const enemies: LaneEnemy[] = [];
        if (!hidden) {
            state.units.forEach((unit) => {
                if (unit.faction !== Faction.Enemy || unit.isDead()) return;
                enemies.push({ lane: unit.lane, depth: unit.depth, type: unit.type, shielded: unit.isShieldWallActive });
            });
        }
        this.hints = evaluateDeployLanes({
            troop: this.troop,
            lanes: this.chips.length,
            enemies,
            terrainAt: (lane, depth) => state.getCell(lane, depth)?.terrain ?? TerrainType.Plain,
            tacticsEnabled: GAME_CONFIG.troopCounterTacticsEnabled && !ctrl.tutorialBattle,
            deployDepth: DEPLOY_DEPTH,
        });
        const cellWidth = this.cellUiWidth();
        for (const hint of this.hints) this.renderChip(hint, cellWidth, deployCellHint(state, hint.lane, DEPLOY_DEPTH) === 'open');
        this.renderCallout();
        this.keepPanelAboveChips(cellWidth);
    };

    /** 手機直拿拖曳戰場時，路籤每幀跟著格子走（平常 0.25 秒更新一次就夠） */
    protected lateUpdate(): void {
        if (!this.troop || activeBattlePhoneFrame()?.layout.orientation !== 'portrait') return;
        for (let lane = 0; lane < this.chips.length; lane++) {
            const chip = this.chips[lane];
            const point = chip.node.active ? this.cellPoint(lane) : null;
            if (point) chip.node.setPosition(point);
        }
    }

    private renderChip(hint: LaneHint, cellWidth: number, open: boolean): void {
        const chip = this.chips[hint.lane];
        const point = open && hint.verdict ? this.cellPoint(hint.lane) : null;
        chip.node.active = !!point && cellWidth > 0;
        if (!point || !hint.verdict) return;
        chip.node.setPosition(point);
        const scale = (cellWidth * CHIP_CELL_RATIO) / CHIP_W;
        chip.node.setScale(scale, scale, 1);
        chip.badge.setType(hint.enemyType);
        const text = services().i18n.t(`battle.deployHint.${hint.verdict}`);
        if (chip.label.string !== text) chip.label.string = text;
        if (chip.verdict !== hint.verdict) {
            chip.verdict = hint.verdict;
            drawPlate(chip.background, CHIP_W, CHIP_H, VERDICT_FILL[hint.verdict]);
        }
    }

    private renderCallout(): void {
        if (!this.callout || !this.calloutLabel) return;
        const hover = this.hover;
        const mechanic = hover && hover.depth === DEPLOY_DEPTH && this.troop ? this.hints[hover.lane]?.mechanic : null;
        const cellWidth = mechanic ? this.cellUiWidth() : 0;
        const point = mechanic && hover ? this.cellPoint(hover.lane) : null;
        this.callout.active = !!point && cellWidth > 0;
        if (!point || !mechanic || cellWidth <= 0) return;
        const canvasSize = this.canvas?.getComponent(UITransform);
        const layout = layoutLaneCallout({
            anchorX: point.x,
            anchorY: point.y,
            cellWidth,
            designWidth: CALLOUT_W,
            designHeight: CALLOUT_H,
            widthCellRatio: CALLOUT_CELL_RATIO,
            chipHalfHeight: (CHIP_H * cellWidth * CHIP_CELL_RATIO) / CHIP_W / 2,
            gapCellRatio: CALLOUT_GAP_CELL_RATIO,
            halfViewWidth: (canvasSize?.width ?? 0) / 2,
            halfViewHeight: (canvasSize?.height ?? 0) / 2,
        });
        this.callout.setPosition(layout.x, layout.y, 0);
        this.callout.setScale(layout.scale, layout.scale, 1);
        this.calloutLabel.string = services().i18n.t(`battle.deployHint.mech.${mechanic}`);
    }

    /** 相鄰兩路格心在畫面上的距離 */
    private cellUiWidth(): number {
        const first = this.cellPoint(0);
        if (!first) return 0;
        const x = first.x;
        const y = first.y;
        const second = this.cellPoint(1);
        return second ? Math.hypot(second.x - x, second.y - y) : 0;
    }

    /** 部署格中心（本節點本地座標）；回傳共用緩衝。投影方式同 UnitRenderer.overlayPoint */
    private cellPoint(lane: number): Vec3 | null {
        const world = this.host?.getCellWorldPosition(lane, DEPLOY_DEPTH);
        const camera = this.host?.getBoardCamera();
        const uiCamera = this.canvas?.getComponent(Canvas)?.cameraComponent;
        const transform = this.node.getComponent(UITransform);
        if (!world || !camera || !uiCamera || !transform) return null;
        camera.worldToScreen(world, this.screenBuffer);
        this.screenBuffer.z = 0;
        uiCamera.screenToWorld(this.screenBuffer, this.pointBuffer);
        transform.convertToNodeSpaceAR(this.pointBuffer, this.pointBuffer);
        this.pointBuffer.z = 0;
        return this.pointBuffer;
    }

    private buildChip(lane: number): Chip {
        const node = this.child(this.node, `Lane${lane}`, CHIP_W, CHIP_H);
        const background = node.addComponent(Graphics);
        const badgeNode = this.child(node, 'Badge', BADGE_SIZE, BADGE_SIZE);
        badgeNode.setPosition(-CHIP_W / 2 + BADGE_SIZE / 2 + 4, 0, 0);
        const textWidth = CHIP_W - BADGE_SIZE - 14;
        const label = this.buildLabel(node, textWidth, CHIP_H - 6, 28);
        label.node.setPosition(CHIP_W / 2 - textWidth / 2 - 5, 0, 0);
        node.active = false;
        return { node, background, badge: TroopTypeBadge.mount(badgeNode, { size: BADGE_SIZE }), label, verdict: null };
    }

    private buildCallout(): void {
        const node = this.child(this.node, 'Mechanic', CALLOUT_W, CALLOUT_H);
        drawPlate(node.addComponent(Graphics), CALLOUT_W, CALLOUT_H, VERDICT_FILL.even);
        this.calloutLabel = this.buildLabel(node, CALLOUT_W - 20, CALLOUT_H - 6, 28);
        node.active = false;
        this.callout = node;
    }

    private buildLabel(parent: Node, width: number, height: number, fontSize: number): Label {
        const node = this.child(parent, 'Text', width, height);
        const label = node.addComponent(Label);
        label.string = '';
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 4;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.color = TEXT;
        const outline = node.addComponent(LabelOutline);
        outline.color = OUTLINE;
        outline.width = 2;
        return label;
    }

    private child(parent: Node, name: string, width: number, height: number): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        parent.addChild(node);
        node.addComponent(UITransform).setContentSize(width, height);
        return node;
    }
}

function drawPlate(graphics: Graphics, width: number, height: number, fill: Color): void {
    graphics.clear();
    graphics.fillColor = fill;
    graphics.roundRect(-width / 2, -height / 2, width, height, 10);
    graphics.fill();
    graphics.strokeColor = BORDER;
    graphics.lineWidth = 2;
    graphics.roundRect(-width / 2, -height / 2, width, height, 10);
    graphics.stroke();
}
