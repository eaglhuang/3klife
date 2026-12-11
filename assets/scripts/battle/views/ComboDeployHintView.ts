// @spec-source → 羈絆戰場效果整併方案規格書 doc_spec_1358 §2.2；戰場相鄰合攻聯動與情誼共鳴規格書 doc_spec_0323；PROG-2-11201
/**
 * ComboDeployHintView — 戰場部署時的組合提示：第一次可操作時列出本場可用組合，選虎符卡時列出它的搭檔。
 * 只顯示、不攔截點擊、不改任何戰鬥狀態；單一牌子建一次重用。
 *
 * Unity 對照：HUD 上的一塊非互動 Toast，訂閱選卡事件後改文字。
 */
import { _decorator, Color, Component, Graphics, Label, Node, UITransform } from 'cc';
import { EVENT_NAMES, Faction } from '../../core/config/Constants';
import { services } from '../../core/managers/ServiceLoader';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import { comboBattleLine, combosOfTally, readyCombos, type ComboContext, type ComboEntry } from '../../core/systems/ComboRoster';
import { UI_EVENTS } from '../../ui/core/UIEvents';
import type { BattleController } from '../controllers/BattleController';
import { COMBO_ULTIMATE_PAIRS } from '../shared/ComboUltimate';

const { ccclass } = _decorator;

const NODE_NAME = 'ComboDeployHint';
const MAX_LINES = 3;
/** 牌子寬、中心高度占畫面的比例（避開上方 HUD 與下方部署列提示） */
const WIDTH_RATIO = 0.36;
const CENTER_Y_RATIO = 0.22;
const DESIGN_W = 620;
const LINE_H = 34;
const SHOW_SEC = 6;
const POLL_SEC = 0.5;
const TEXT = new Color(255, 246, 220, 255);
const PLATE = new Color(38, 32, 24, 228);
const BORDER = new Color(226, 196, 126, 255);

export interface ComboDeployHintHost {
    getController(): BattleController | null;
}

@ccclass('ComboDeployHintView')
export class ComboDeployHintView extends Component {
    private host: ComboDeployHintHost | null = null;
    private canvas: Node | null = null;
    private plate: Node | null = null;
    private background: Graphics | null = null;
    private label: Label | null = null;
    private readonly names = new Map<string, string>();
    private readonly unsubs: Array<() => void> = [];

    public static mount(canvas: Node, host: ComboDeployHintHost): void {
        if (canvas.getChildByName(NODE_NAME)) return;
        const node = new Node(NODE_NAME);
        node.layer = canvas.layer;
        node.addComponent(UITransform);
        canvas.addChild(node);
        node.addComponent(ComboDeployHintView).setup(canvas, host);
    }

    protected onDestroy(): void {
        for (const off of this.unsubs) off();
        this.unsubs.length = 0;
    }

    private setup(canvas: Node, host: ComboDeployHintHost): void {
        this.canvas = canvas;
        this.host = host;
        const plate = new Node('Plate');
        plate.layer = this.node.layer;
        this.node.addChild(plate);
        plate.addComponent(UITransform);
        this.background = plate.addComponent(Graphics);
        const text = new Node('Text');
        text.layer = plate.layer;
        plate.addChild(text);
        text.addComponent(UITransform);
        this.label = text.addComponent(Label);
        this.label.fontSize = 24;
        this.label.lineHeight = LINE_H;
        this.label.horizontalAlign = Label.HorizontalAlign.CENTER;
        this.label.verticalAlign = Label.VerticalAlign.CENTER;
        this.label.overflow = Label.Overflow.SHRINK;
        this.label.color = TEXT;
        plate.active = false;
        this.plate = plate;

        const event = services().event;
        const pick = (payload: { data: { instanceUid?: string } }): void => this.showTally(payload.data.instanceUid);
        this.unsubs.push(
            event.on(UI_EVENTS.CardSelected, pick),
            event.on(UI_EVENTS.CardDragStart, pick),
            event.on(UI_EVENTS.CardShortTapped, () => this.hide()),
            event.on(EVENT_NAMES.UnitDeployed, (payload: { faction: Faction }) => {
                if (payload.faction === Faction.Player) this.hide();
            }),
            event.on(EVENT_NAMES.TurnPhaseChanged, () => this.hide()),
            event.on(EVENT_NAMES.BattleEnded, () => this.hide()),
        );
        services().resource.loadJson<GeneralConfig[]>('data/generals').then(
            (list) => {
                if (!this.isValid) return;
                for (const g of list) this.names.set(g.id, g.name);
                this.schedule(this.showSummary, POLL_SEC);
            },
            () => { /* 沒有武將名就不顯示提示 */ },
        );
    }

    /** 第一次輪到玩家操作時列一次本場可用組合 */
    private showSummary = (): void => {
        const ctrl = this.host?.getController();
        if (!ctrl?.canUsePlayerSkills()) return;
        this.unschedule(this.showSummary);
        const combos = readyCombos(this.context(ctrl));
        if (combos.length > 0) this.show(services().i18n.t('combo.battle.title'), combos, new Set(), null);
    };

    private showTally(instanceUid: string | undefined): void {
        this.unschedule(this.showSummary);
        const ctrl = this.host?.getController();
        const source = instanceUid ? services().session.tallyCards[instanceUid]?.templateId : undefined;
        const combos = ctrl && source && this.names.size > 0 ? combosOfTally(this.context(ctrl), source) : [];
        if (!ctrl || !source || combos.length === 0) {
            this.hide();
            return;
        }
        const onField = new Set<string>();
        ctrl.state.units.forEach((unit) => {
            if (unit.faction !== Faction.Player || unit.isDead() || !unit.tallyId) return;
            const id = ctrl.tallyInfoOf(unit.tallyId)?.sourceTemplateId;
            if (id) onField.add(id);
        });
        this.show(null, combos, onField, source);
    }

    private context(ctrl: BattleController): ComboContext {
        return {
            commanderId: ctrl.state.getGeneral(Faction.Player)?.id ?? null,
            // sortieLineupIds＝主將在前，其後是手牌虎符的來源武將
            handSources: new Set(ctrl.sortieLineupIds.slice(1)),
            pairs: ctrl.historicalPairs,
            dynamic: ctrl.dynamicRelations,
            ultimates: COMBO_ULTIMATE_PAIRS,
        };
    }

    private show(title: string | null, combos: ComboEntry[], onField: ReadonlySet<string>, selected: string | null): void {
        const size = this.canvas?.getComponent(UITransform)?.contentSize;
        if (!this.plate || !this.label || !this.background || !size) return;
        const t = (key: string, ...args: string[]): string => services().i18n.t(key, ...args);
        const nameOf = (id: string): string => this.names.get(id) ?? id;
        const lines = combos.slice(0, MAX_LINES).map((entry) => comboBattleLine(entry, t, nameOf, onField, selected));
        if (combos.length > MAX_LINES) lines.push(t('combo.battle.more', String(combos.length - MAX_LINES)));
        if (title) lines.unshift(title);
        const height = lines.length * LINE_H + 16;
        this.label.string = lines.join('\n');
        this.label.node.getComponent(UITransform)!.setContentSize(DESIGN_W - 24, height - 8);
        const g = this.background;
        g.clear();
        g.fillColor = PLATE;
        g.roundRect(-DESIGN_W / 2, -height / 2, DESIGN_W, height, 10);
        g.fill();
        g.strokeColor = BORDER;
        g.lineWidth = 2;
        g.roundRect(-DESIGN_W / 2, -height / 2, DESIGN_W, height, 10);
        g.stroke();
        const scale = (size.width * WIDTH_RATIO) / DESIGN_W;
        this.plate.setScale(scale, scale, 1);
        this.plate.setPosition(0, size.height * CENTER_Y_RATIO);
        this.node.setSiblingIndex(this.node.parent!.children.length - 1);
        this.plate.active = true;
        this.unschedule(this.hide);
        this.scheduleOnce(this.hide, SHOW_SEC);
    }

    private hide = (): void => {
        this.unschedule(this.hide);
        if (this.plate) this.plate.active = false;
    };
}
