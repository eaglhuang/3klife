// @spec-source → 招式解說卡（2026-12-25 使用者定案）
/**
 * SkillExplainCard — 招式解說卡小版（共用元件）：小棋盤標出施放者、命中、影響三色，旁邊是招名、一句白話、威力與消耗。
 * 內容由呼叫端給 SkillExplain，這裡只負責畫；整張卡可點，交給呼叫端開完整說明。
 *
 * Unity 對照：吃 ViewModel 的 UI Prefab，換資料就重畫。
 */
import { Color, Graphics, Label, Node, Sprite, UITransform, type SpriteFrame } from 'cc';
import { battleTr } from '../../core/managers/BattleTr';
import { services } from '../../core/managers/ServiceLoader';
import type { ExplainText, RangeCell, RangeDiagram, RangeRole, RangeUnit, SkillExplain } from '../../core/systems/SkillExplain';
import { borrowGeneralAvatar } from '../core/GeneralAvatarLoader';
import { borrowInto } from '../core/AvatarBorrows';
import { dressMarblePanel } from '../core/MarblePanelSkin';
import { MaterialPlate } from './MaterialPlate';
import { explainCardLayout, projectBoard, type BoardProjection, type ExplainCardLayout, type ExplainRect } from '../core/SkillExplainLayout';

export interface SkillExplainContent {
    generalId: string;
    ultimate: SkillExplain | null;
    tactic: SkillExplain | null;
    /** 一鍵最佳陣容的推薦理由；有才多一個分頁 */
    reason: string | null;
}

type TabId = 'ultimate' | 'tactic' | 'reason';

const TAB_TEXT: Readonly<Record<TabId, ExplainText>> = {
    ultimate: { key: 'battle.explain.tab.ultimate', zh: '奧義' },
    tactic: { key: 'battle.explain.tab.tactic', zh: '戰法' },
    reason: { key: 'battle.explain.tab.reason', zh: '理由' },
};
const HEAD_ART = { ally: 'ui/skill-explain/head_ally', foe: 'ui/skill-explain/head_foe' } as const;
const ROLE_COLOR: Readonly<Record<RangeRole, Color>> = {
    caster: new Color(120, 190, 255, 255),
    hit: new Color(255, 224, 40, 255),
    affect: new Color(96, 226, 190, 255),
};
const WELL_FILL = new Color(9, 23, 60, 255);
const OWN_CELL = [new Color(44, 74, 134, 255), new Color(52, 84, 146, 255)];
const FOE_CELL = [new Color(58, 62, 104, 255), new Color(66, 70, 114, 255)];
const GRID_LINE = new Color(150, 176, 220, 90);
const MARK_LINE = new Color(255, 255, 255, 230);
const EDGE_COLOR = new Color(92, 78, 56, 255);
/** 大理石底上的深金標題、墨色內文；深色小框裡用亮金 */
const TITLE = new Color(122, 77, 16, 255);
const INK = new Color(44, 38, 34, 255);
const GOLD = new Color(255, 226, 150, 255);
const SOFT = new Color(255, 246, 222, 255);
const OUTLINE = new Color(8, 20, 54, 255);

const say = (text: ExplainText): string => battleTr(text.key, text.zh, ...(text.args ?? []));

export class SkillExplainCard {
    readonly node: Node;
    private _content: SkillExplainContent | null = null;
    private _tab: TabId = 'ultimate';
    private _width = 0;
    private _height = 0;
    /** 每次重畫加一；非同步載回來的圖若已過期就丟掉 */
    private _paint = 0;

    constructor(host: Node, private readonly _onOpen?: () => void) {
        this.node = new Node('SkillExplainCard');
        this.node.layer = host.layer;
        this.node.parent = host;
        this.node.addComponent(UITransform);
        this.node.on(Node.EventType.TOUCH_END, () => { this._onOpen?.(); });
    }

    get tab(): TabId { return this._tab; }

    /** 換武將或換內容；剛出現推薦理由時先翻到理由，換了武將就翻回招式 */
    setContent(content: SkillExplainContent, width: number, height: number): void {
        const last = this._content;
        if (content.reason && content.reason !== last?.reason) this._tab = 'reason';
        else if (last && last.generalId !== content.generalId && this._tab === 'reason') this._tab = 'ultimate';
        this._content = content;
        const tabs = this._tabs();
        if (tabs.indexOf(this._tab) < 0) this._tab = tabs[0] ?? 'ultimate';
        this._width = width;
        this._height = height;
        this._render();
    }

    private _tabs(): TabId[] {
        const c = this._content;
        return c ? (['ultimate', 'tactic', 'reason'] as const).filter((id) => !!c[id]) : [];
    }

    private _select(tab: TabId): void {
        if (tab === this._tab) return;
        this._tab = tab;
        this._render();
    }

    private _render(): void {
        const content = this._content;
        this._paint += 1;
        for (const child of [...this.node.children]) child.destroy();
        this.node.removeAllChildren();
        const tabs = this._tabs();
        this.node.active = tabs.length > 0;
        if (!content || !tabs.length) return;
        this.node.getComponent(UITransform)!.setContentSize(this._width, this._height);
        const others = tabs.filter((id) => id !== this._tab);
        const layout = explainCardLayout(this._width, this._height, others.length);
        if (this._tab === 'reason') this._text('Reason', layout.body, content.reason ?? '', layout.font.line, INK);
        else this._skill(content[this._tab]!, content.generalId, layout);
        others.forEach((id, i) => { this._tabButton(id, layout.tabs[i], layout.font.tab); });
        void dressMarblePanel(this.node);
    }

    private _skill(skill: SkillExplain, generalId: string, layout: ExplainCardLayout): void {
        const { board, font } = layout;
        this._panel(board, WELL_FILL, 18);
        this._board(skill.diagram, board, generalId);
        this._legend(skill.diagram, layout.legend, font.legend);
        this._text('SkillName', layout.title, layout.compact ? skill.name : `${say(TAB_TEXT[skill.kind])}・${skill.name}`, font.title, TITLE, true);
        this._text('SkillLine', layout.line, skill.line, font.line, INK);
        this._chip('Power', layout.power, layout.compact ? say(skill.power) : `${say({ key: 'battle.explain.power.label', zh: '威力' })} ${say(skill.power)}`, font.chip);
        this._chip('Cost', layout.cost, say(skill.cost), font.chip);
    }

    // ── 棋盤 ──

    private _board(diagram: RangeDiagram, box: ExplainRect, generalId: string): void {
        const view = projectBoard(diagram, box);
        const g = this._graphics('Board');
        this._drawCells(g, diagram, view);
        const top = this._graphics('Moves');
        for (const move of diagram.moves) this._drawArrow(top, view, move.lane, move.from, move.to, ROLE_COLOR[move.role]);
        // 後排先放，前排的頭像才會蓋在上面
        const units = [...diagram.units].sort((a, b) => b.depth - a.depth || a.lane - b.lane);
        const marks = new Set(diagram.cells.map((c) => `${c.lane},${c.depth}`));
        for (const unit of units) this._head(unit, view, generalId, marks.has(`${unit.lane},${unit.depth}`));
        top.node.setSiblingIndex(this.node.children.length - 1);
    }

    private _drawCells(g: Graphics, diagram: RangeDiagram, view: BoardProjection): void {
        const marks = new Map(diagram.cells.map((c: RangeCell) => [`${c.lane},${c.depth}`, c.role]));
        const { lanes, depths } = diagram;
        const drop = view.edge;
        const front = [view.at(0, 0), view.at(lanes, 0), view.at(lanes, depths)];
        g.fillColor = EDGE_COLOR;
        g.moveTo(...this._xy(front[0])); g.lineTo(...this._xy(front[1])); g.lineTo(...this._xy(front[2]));
        for (const p of [front[2], front[1], front[0]]) g.lineTo(...this._xy({ x: p.x, y: p.y + drop }));
        g.close(); g.fill();
        // 有標記的格子最後畫，白框才不會被旁邊的格子蓋掉
        const cells = Array.from({ length: lanes * depths }, (_, i) => ({ lane: i % lanes, depth: Math.floor(i / lanes) }))
            .sort((a, b) => Number(marks.has(`${a.lane},${a.depth}`)) - Number(marks.has(`${b.lane},${b.depth}`)));
        for (const { lane, depth } of cells) {
            const role = marks.get(`${lane},${depth}`);
            g.fillColor = role ? ROLE_COLOR[role] : (depth < depths / 2 ? OWN_CELL : FOE_CELL)[(lane + depth) % 2];
            g.strokeColor = role ? MARK_LINE : GRID_LINE;
            g.lineWidth = role ? 2.5 : 1;
            g.moveTo(...this._xy(view.at(lane, depth)));
            for (const [l, d] of [[lane + 1, depth], [lane + 1, depth + 1], [lane, depth + 1]]) g.lineTo(...this._xy(view.at(l, d)));
            g.close(); g.fill(); g.stroke();
        }
    }

    private _drawArrow(g: Graphics, view: BoardProjection, lane: number, from: number, to: number, color: Color): void {
        const [ax, ay] = this._xy(view.at(lane + 0.5, from + 0.9));
        const [bx, by] = this._xy(view.at(lane + 0.5, to + 0.6));
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const ux = (bx - ax) / len;
        const uy = (by - ay) / len;
        const head = view.cell * 0.34;
        for (const [stroke, width, grow] of [[OUTLINE, view.cell * 0.2 + 4, 3], [color, view.cell * 0.2, 0]] as const) {
            g.strokeColor = stroke; g.fillColor = stroke; g.lineWidth = width;
            g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
            const size = head + grow;
            g.moveTo(bx + ux * size * 1.5, by + uy * size * 1.5);
            g.lineTo(bx - uy * size - ux * grow, by + ux * size - uy * grow);
            g.lineTo(bx + uy * size - ux * grow, by - ux * size - uy * grow);
            g.close(); g.fill();
        }
    }

    private _head(unit: RangeUnit, view: BoardProjection, generalId: string, marked: boolean): void {
        const mine = unit.general && unit.side === 'ally';
        // 站在標記格上的部隊縮小一點，格子的顏色才看得到
        const size = view.cell * (unit.general ? 1.25 : marked ? 0.68 : 0.8);
        const at = view.at(unit.lane + 0.5, unit.depth + 0.5);
        const node = this._child(`Head_${unit.id}`, { x: at.x - size / 2, y: at.y - size * 0.8, w: size, h: size });
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.color = new Color(255, 255, 255, unit.fallen ? 150 : 255);
        const stamp = this._paint;
        const load: Promise<SpriteFrame | null> = mine
            ? borrowInto(node, () => borrowGeneralAvatar(generalId))
            : services().resource.loadSpriteFrame(HEAD_ART[unit.side]).catch(() => null);
        void load.then((frame) => { if (frame && node.isValid && stamp === this._paint) sprite.spriteFrame = frame; });
    }

    private _legend(diagram: RangeDiagram, box: ExplainRect, font: number): void {
        const parts = (['hit', 'affect'] as const).filter((role) => !!diagram.legend[role]);
        const g = this._graphics('LegendDots');
        const dot = box.h * 0.5;
        const words = parts.map((role) => say(diagram.legend[role]!));
        const total = words.reduce((sum, word) => sum + word.length + 1, 0);
        let used = 0;
        parts.forEach((role, i) => {
            // 字多的分到寬一點，兩邊都不必縮字
            const step = box.w * (words[i].length + 1) / total;
            const x = box.x + 4 + used;
            used += step;
            const [left, top] = this._xy({ x, y: box.y + (box.h - dot) / 2 });
            g.fillColor = ROLE_COLOR[role]; g.strokeColor = MARK_LINE; g.lineWidth = 2;
            g.roundRect(left, top - dot, dot, dot, 6); g.fill(); g.stroke();
            this._text(`Legend_${role}`, { x: x + dot + 6, y: box.y, w: step - dot - 12, h: box.h }, words[i], font, INK);
        });
    }

    // ── 小元件 ──

    private _tabButton(id: TabId, box: ExplainRect, font: number): void {
        const node = this._child(`Tab_${id}`, box);
        node.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
            event.propagationStopped = true;
            this._select(id);
        });
        const text = this._label(node, 'Text', box.w * 0.86, box.h * 0.8, say(TAB_TEXT[id]), font, SOFT);
        text.horizontalAlign = Label.HorizontalAlign.CENTER;
        MaterialPlate.attach(node, { kind: 'sub', material: 'porcelain' });
    }

    private _chip(name: string, box: ExplainRect, text: string, font: number): void {
        this._panel(box, WELL_FILL, box.h / 2, GOLD);
        const label = this._text(name, { x: box.x + 8, y: box.y, w: box.w - 16, h: box.h }, text, font, GOLD);
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
    }

    private _panel(box: ExplainRect, fill: Color, radius: number, line?: Color): void {
        const g = this._graphics('Panel');
        const [x, y] = this._xy({ x: box.x, y: box.y + box.h });
        g.fillColor = fill;
        g.roundRect(x, y, box.w, box.h, radius);
        g.fill();
        if (!line) return;
        g.strokeColor = line;
        g.lineWidth = 2;
        g.stroke();
    }

    private _text(name: string, box: ExplainRect, text: string, font: number, color: Color, bold = false): Label {
        const label = this._label(this._child(name, box), 'Text', box.w, box.h, text, font, color);
        label.isBold = bold;
        return label;
    }

    private _label(parent: Node, name: string, w: number, h: number, text: string, font: number, color: Color): Label {
        const node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform).setContentSize(w, h);
        const label = node.addComponent(Label);
        label.string = text;
        label.fontSize = font;
        label.lineHeight = Math.round(font * 1.24);
        label.color = color;
        label.enableWrapText = true;
        label.overflow = Label.Overflow.SHRINK;
        label.horizontalAlign = Label.HorizontalAlign.LEFT;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        return label;
    }

    private _child(name: string, box: ExplainRect): Node {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.parent = this.node;
        node.addComponent(UITransform).setContentSize(box.w, box.h);
        const [x, y] = this._xy({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
        node.setPosition(x, y, 0);
        return node;
    }

    private _graphics(name: string): Graphics {
        const node = new Node(name);
        node.layer = this.node.layer;
        node.parent = this.node;
        node.addComponent(UITransform);
        return node.addComponent(Graphics);
    }

    /** 左上原點、y 向下 → 節點中心原點、y 向上 */
    private _xy(p: { x: number; y: number }): [number, number] {
        return [p.x - this._width / 2, this._height / 2 - p.y];
    }
}
