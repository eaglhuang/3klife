/**
 * StreetPairMenuView.ts — 兩位武將的人際選單（圖示為主：關係圖示＋兩個名字＋選項圖示鈕）。
 * 版面由 StreetPanelLayout 依可用寬高算（直式窄機／一般手機／橫式都不超出、鈕 ≥ 44 CSS px）；
 * 選項只畫 menuActions() 給的項目。效果由呼叫端接好感 API。
 */
import { Color, Label, Node, UITransform } from 'cc';
import { makeBox, makeLabel, placeBox, fitLabel, onTapButton } from './LifeUiKit';
import { PAIR_ACTION_ICON } from '../StreetPairMenuModel';
import { computePairMenuLayout } from '../StreetPanelLayout';
import type { LayoutRect } from '../StreetPanelLayout';
import type { PairAction, PairRelationKind } from '../StreetPairMenuModel';

/** 關係圖示用形狀區分（普通·、知己♥、宿敵⚔），不靠顏色 */
const RELATION_ICON: Readonly<Record<PairRelationKind, string>> = { stranger: '·', friend: '♥', rival: '⚔' };
const ALL_ACTIONS: readonly PairAction[] = ['chat', 'spar', 'quarrel', 'gift', 'propose'];

export class StreetPairMenuView {
    public readonly node: Node;
    private readonly title: Label;
    private readonly relation: Label;
    private readonly closeBtn: Node;
    private readonly closeLabel: Label;
    private readonly btns: Node[] = [];
    private readonly btnLabels: Label[] = [];
    /** 知己／結親圖示鈕：獨立於好感選項，只有 open() 給了圖示才顯示（排在選項之後） */
    private readonly bondBtn: Node;
    private readonly bondLabel: Label;
    private bondIcon: string | undefined;
    private viewW = 1080;
    private viewH = 1920;
    private bottomReserve = 0;

    public constructor(parent: Node, onPick: (action: PairAction) => void, onClose: () => void, onBond: () => void = () => undefined) {
        const panel = makeBox(parent, 'StreetPairMenu', new Color(28, 26, 36, 240));
        panel.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        panel.active = false;
        this.node = panel;
        this.relation = makeLabel(panel, 'Relation', 36, new Color(255, 255, 255, 255));
        this.title = makeLabel(panel, 'Title', 16, new Color(255, 255, 255, 255), 'left');
        this.closeBtn = makeBox(panel, 'Close', new Color(70, 70, 84, 230));
        this.closeLabel = makeLabel(this.closeBtn, 'Text', 28, new Color(255, 255, 255, 255));
        this.closeLabel.string = '×';
        onTapButton(this.closeBtn, onClose);
        for (const a of ALL_ACTIONS) {
            const b = makeBox(panel, `Act_${a}`, new Color(70, 90, 130, 235));
            const lb = makeLabel(b, 'Text', 44, new Color(255, 255, 255, 255));
            lb.string = PAIR_ACTION_ICON[a];
            onTapButton(b, () => onPick(a));
            b.active = false;
            this.btns.push(b);
            this.btnLabels.push(lb);
        }
        this.bondBtn = makeBox(panel, 'Act_bond', new Color(150, 80, 110, 235));
        this.bondLabel = makeLabel(this.bondBtn, 'Text', 44, new Color(255, 255, 255, 255));
        onTapButton(this.bondBtn, onBond);
        this.bondBtn.active = false;
    }

    /** 畫面尺寸變了就呼叫（bottomReserve＝底欄要讓出的高度）；選單開著時立即重排 */
    public layout(viewW: number, viewH: number, bottomReserve: number): void {
        this.viewW = viewW;
        this.viewH = viewH;
        this.bottomReserve = bottomReserve;
        if (this.node.active) this.apply(this.visibleActions);
    }

    private visibleActions: readonly PairAction[] = [];

    private rect(n: Node, r: LayoutRect): void {
        placeBox(n, r.x, r.y, r.w, r.h);
    }

    private apply(actions: readonly PairAction[]): void {
        this.visibleActions = actions;
        const L = computePairMenuLayout(this.viewW, this.viewH, actions.length + (this.bondIcon ? 1 : 0), { bottomReserve: this.bottomReserve });
        placeBox(this.node, 0, L.centerY, L.panelW, L.panelH);
        // 子節點錨點在左下，座標相對面板左下角；面板錨點在中心，所以整體減半寬高
        const ox = -L.panelW / 2;
        const oy = -L.panelH / 2;
        const put = (n: Node, r: LayoutRect): void => { this.rect(n, { x: r.x + ox, y: r.y + oy, w: r.w, h: r.h }); };
        put(this.relation.node, L.relation);
        fitLabel(this.relation, L.relation.w, L.relation.h, 0);
        this.relation.fontSize = L.fontSize * 2;
        this.relation.lineHeight = Math.round(this.relation.fontSize * 1.2);
        put(this.title.node, L.title);
        this.title.fontSize = L.fontSize;
        this.title.lineHeight = Math.round(L.fontSize * 1.2);
        put(this.closeBtn, L.close);
        fitLabel(this.closeLabel, L.close.w, L.close.h, 0);
        this.closeLabel.fontSize = Math.round(L.close.h * 0.7);
        this.closeLabel.lineHeight = Math.round(this.closeLabel.fontSize * 1.2);
        ALL_ACTIONS.forEach((a, i) => {
            const b = this.btns[i];
            const idx = actions.indexOf(a);
            b.active = idx >= 0;
            if (idx < 0) return;
            put(b, L.buttons[idx]);
            fitLabel(this.btnLabels[i], L.btnSize, L.btnSize, 0);
            this.btnLabels[i].fontSize = Math.round(L.btnSize * 0.7);
            this.btnLabels[i].lineHeight = Math.round(this.btnLabels[i].fontSize * 1.2);
        });
        const slot = L.buttons[actions.length];
        this.bondBtn.active = !!this.bondIcon && !!slot;
        if (this.bondBtn.active) {
            this.bondLabel.string = this.bondIcon as string;
            put(this.bondBtn, slot);
            fitLabel(this.bondLabel, L.btnSize, L.btnSize, 0);
            this.bondLabel.fontSize = Math.round(L.btnSize * 0.7);
            this.bondLabel.lineHeight = Math.round(this.bondLabel.fontSize * 1.2);
        }
    }

    /** 開選單：names 是兩位的顯示名；actions 是要顯示的選項（依序排） */
    public open(nameA: string, nameB: string, kind: PairRelationKind, actions: readonly PairAction[], bondIcon?: string): void {
        this.bondIcon = bondIcon;
        this.title.string = `${nameA}・${nameB}`;
        this.relation.string = RELATION_ICON[kind];
        this.node.active = true;
        this.apply(actions);
    }

    public close(): void {
        this.node.active = false;
    }

    public get isOpen(): boolean {
        return this.node.active;
    }
}
