// @spec-source → 軍師智力軍事動向偵知分段與情報頻寬演算法規格書.md（doc_spec_0589）§5 戰中敵方下一手預告；PROG-2-11205
/**
 * EnemyIntentView — 戰中「敵方下一手預告」小條（唯讀提示，不收觸控）
 *
 * 只在戰場內、我方回合顯示推估（我方部署後依新局面重估）；敵軍出兵或戰鬥結束就收起。視野受限的關卡不預告。
 * 節點只建一次、之後重用；位置與色票在 data/enemy-intent.json。
 *
 * Unity 對照：HUD 上一個訂閱事件的小 Banner Presenter。
 */
import { Color, Graphics, Label, Node, UITransform } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { EVENT_NAMES, Faction, GAME_CONFIG } from '../../core/config/Constants';
import type { BattleController } from '../controllers/BattleController';
import {
    DEFAULT_ENEMY_INTENT_CONFIG,
    enemyIntentChipRect,
    enemyIntentChipText,
    enemyIntentCompactText,
    enemyIntentShortText,
    enemyIntentText,
    forecastEnemyLanes,
    parseEnemyIntentConfig,
    pickEnemyIntentAdvisor,
    type EnemyIntentConfig,
} from '../shared/EnemyIntentForecast';
import { battleTr } from '../../core/managers/BattleTr';
import { battleGeneralDisplayName } from '../shared/BattleLogLabel';
import { activeBattlePhoneFrame } from '../../ui/core/BattlePhoneFrame';
import { currentScreenCssScale } from '../../ui/core/ReadableText';

export class EnemyIntentView {
    private _config: EnemyIntentConfig = DEFAULT_ENEMY_INTENT_CONFIG;
    private readonly _unsubscribes: Array<() => void> = [];
    private _node: Node | null = null;
    private _label: Label | null = null;
    private _planned: { turn: number; lanes: readonly number[] } | null = null;
    private _loggedTurn = 0;
    private _shortText = '';
    private _compactText = '';
    private _fullText = '';
    /** 畫布尺寸變動（轉向）時重算小條位置 */
    private readonly _onCanvasResize = (): void => { this._render(); };

    constructor(
        private readonly _canvas: Node,
        private readonly _aboveNode: Node | null,
        private readonly _getCtrl: () => BattleController | null,
    ) {
        const events = services().event;
        this._unsubscribes.push(
            events.on(EVENT_NAMES.UnitDeployed, (data: { faction?: Faction }) => {
                if (this._planned && data?.faction === Faction.Player) this._getCtrl()?.publishEnemyIntent();
            }),
            events.on(EVENT_NAMES.EnemyIntentChanged, (data: { turn: number; lanes: readonly number[] } | null) => {
                this._planned = data;
                if (!data) this._loggedTurn = 0;
                this._render();
            }),
            // 諸葛亮・錦囊妙計：放完當下就重估並亮出預告
            events.on(EVENT_NAMES.GeneralSkillUsed, (data: { faction?: Faction; ultimateId?: string }) => {
                if (data?.faction === Faction.Player && data.ultimateId === 'ult-zhuge-liang-1') this._getCtrl()?.publishEnemyIntent();
            }),
            events.on(EVENT_NAMES.BattleEnded, () => { this._planned = null; this._render(); }),
        );
        // 測試可能傳入沒有 on／off 的假節點，用可選呼叫保護
        this._canvas.on?.(Node.EventType.SIZE_CHANGED, this._onCanvasResize, this);
        void services().resource.loadJson<unknown>('data/enemy-intent', { tags: ['battle'] })
            .then((raw) => { this._config = parseEnemyIntentConfig(raw); this._render(); })
            .catch(() => undefined);
    }

    /** 手機版用：短句（常駐）與完整句（戰況面板）；沒有預告時皆為空字串 */
    /** 這次預告是誰推的 */
    private _signer: { generalId: string; name: string; int: number } | null = null;

    public get texts(): { short: string; full: string; compact: string; signer?: { generalId: string; name: string; int: number } } {
        return { short: this._shortText, full: this._fullText, compact: this._compactText, ...(this._signer ? { signer: this._signer } : {}) };
    }

    public dispose(): void {
        for (const unsubscribe of this._unsubscribes.splice(0)) unsubscribe();
        if (this._canvas.isValid) this._canvas.off?.(Node.EventType.SIZE_CHANGED, this._onCanvasResize, this);
        if (this._node?.isValid) this._node.destroy();
        this._node = null;
        this._label = null;
    }

    private _render(): void {
        this._shortText = '';
        this._compactText = '';
        this._signer = null;
        const text = this._text();
        this._fullText = text;
        if (!text) {
            if (this._node?.isValid) this._node.active = false;
            return;
        }
        this._build();
        const canvasSize = this._canvas.getComponent(UITransform)?.contentSize;
        if (!canvasSize) return;
        const style = this._config.chip;
        const rect = enemyIntentChipRect(style, canvasSize.width, canvasSize.height);
        const type = enemyIntentChipText(style, rect.height, currentScreenCssScale());
        // 頂緣固定，高度貼合字級
        rect.height = type.height;
        const node = this._node!;
        // 手機版改放在血條那格的第二行，這個小條不顯示
        node.active = !activeBattlePhoneFrame();
        // 位置由畫布比例算出（錨點在畫布中央，y 向上為正）；不用 Widget，避免和其他 HUD 的錨點規則疊加
        node.setPosition(rect.x + rect.width / 2 - canvasSize.width / 2, canvasSize.height / 2 - rect.y - rect.height / 2, 0);
        node.getComponent(UITransform)!.setContentSize(rect.width, rect.height);
        const g = node.getComponent(Graphics)!;
        g.clear();
        const fill = new Color().fromHEX(style.fill);
        fill.a = style.fillAlpha;
        g.fillColor = fill;
        g.roundRect(-rect.width / 2, -rect.height / 2, rect.width, rect.height, 10);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = new Color().fromHEX(style.ring);
        g.roundRect(-rect.width / 2, -rect.height / 2, rect.width, rect.height, 10);
        g.stroke();
        const label = this._label!;
        label.fontSize = type.fontSize;
        label.lineHeight = type.lineHeight;
        label.color = new Color().fromHEX(style.tint);
        label.node.getComponent(UITransform)!.setContentSize(rect.width - 8, rect.height);
        label.string = text;
        if (this._loggedTurn !== this._planned!.turn) {
            this._loggedTurn = this._planned!.turn;
            services().event.emit(EVENT_NAMES.BattleSkillNotice, text);
        }
    }

    private _text(): string {
        const ctrl = this._getCtrl();
        const planned = this._planned;
        const general = ctrl?.state.getGeneral(Faction.Player);
        // 視野受限（夜襲）的關卡看不到敵方後排，不預告
        const revealed = !!ctrl?.state.ougi.revealIntent.has(Faction.Player);
        if (!ctrl || !planned || !general || (ctrl.state.visionRadius !== null && !revealed)) return '';
        const staff = services().session.getSortieSupportSummary(general.id).strategist;
        const lead = { name: battleGeneralDisplayName(general.id, general.name, battleTr), int: general.int };
        const aide = staff ? { name: battleGeneralDisplayName(staff.id, staff.name, battleTr), int: staff.int ?? staff.stats?.int ?? 0 } : null;
        const advisor = pickEnemyIntentAdvisor([lead, aide]);
        if (!advisor) return '';
        this._signer = { generalId: advisor === aide ? staff!.id : general.id, name: advisor.name, int: advisor.int };
        const depth = GAME_CONFIG.GRID_DEPTH - 1;
        const candidateLanes: number[] = [];
        for (let lane = 0; lane < GAME_CONFIG.GRID_LANES; lane++) {
            if (!ctrl.state.getCell(lane, depth)?.occupantId) candidateLanes.push(lane);
        }
        const forecast = forecastEnemyLanes({
            plannedLanes: planned.lanes,
            candidateLanes,
            advisorInt: revealed ? this._config.master.minInt : advisor.int,
            turn: planned.turn,
            salt: ctrl.state.getGeneral(Faction.Enemy)?.id ?? '',
        }, this._config);
        this._shortText = enemyIntentShortText(forecast, battleTr);
        this._compactText = enemyIntentCompactText(forecast, battleTr);
        if (revealed && forecast.lanes.length > 0) {
            const names = forecast.lanes.map((lane) => battleTr('battle.lane.label', '第 {0} 路', lane + 1)).join(battleTr('battle.lane.join', '、'));
            return battleTr('battle.intent.ougi', '錦囊妙計：敵軍下回合出兵看{0}（仍可能改手）', names);
        }
        return enemyIntentText(forecast, advisor.name, battleTr);
    }

    private _build(): void {
        if (this._node?.isValid) return;
        const node = new Node('EnemyIntentChip');
        node.layer = this._canvas.layer;
        this._canvas.addChild(node);
        // 疊在軍師智謀條之上、提示與彈窗之下
        if (this._aboveNode?.parent === this._canvas) node.setSiblingIndex(this._aboveNode.getSiblingIndex() + 1);
        node.addComponent(UITransform);
        node.addComponent(Graphics);
        const textNode = new Node('Text');
        textNode.layer = node.layer;
        node.addChild(textNode);
        textNode.addComponent(UITransform);
        const label = textNode.addComponent(Label);
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        this._node = node;
        this._label = label;
    }
}
