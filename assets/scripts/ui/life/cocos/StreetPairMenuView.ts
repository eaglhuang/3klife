/**
 * StreetPairMenuView.ts — 兩位武將的人際選單（圖示為主：關係圖示＋兩個名字＋選項圖示鈕）。
 * 寬 360，直式手機放得下；選項只畫 menuActions() 給的項目。效果由呼叫端接好感 API。
 */
import { Color, Label, Node, UITransform } from 'cc';
import { makeBox, makeLabel, placeBox, fitLabel, onTapButton } from './LifeUiKit';
import { PAIR_ACTION_ICON } from '../StreetPairMenuModel';
import type { PairAction, PairRelationKind } from '../StreetPairMenuModel';

const W = 360;
const H = 200;
const BTN = 88;
const RELATION_ICON: Readonly<Record<PairRelationKind, string>> = { stranger: '·', friend: '♥', rival: '⚔' };

export class StreetPairMenuView {
    public readonly node: Node;
    private readonly title: Label;
    private readonly relation: Label;
    private readonly btns: Node[] = [];
    /** 知己／結親圖示鈕：獨立於好感選項，只有 open() 給了圖示才顯示 */
    private readonly bondBtn: Node;
    private readonly bondLabel: Label;

    public constructor(parent: Node, onPick: (action: PairAction) => void, onClose: () => void, onBond: () => void = () => undefined) {
        const panel = makeBox(parent, 'StreetPairMenu', new Color(28, 26, 36, 240));
        placeBox(panel, 0, 0, W, H);
        panel.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        panel.active = false;
        this.node = panel;
        this.relation = this.row(panel, 'Relation', 36, 56, 44);
        this.title = this.row(panel, 'Title', 36, 210, 30);
        this.title.node.parent!.setPosition(-W / 2 + 66, H / 2 - 40, 0);
        this.relation.node.parent!.setPosition(-W / 2 + 6, H / 2 - 40, 0);
        const close = makeBox(panel, 'Close', new Color(70, 70, 84, 230));
        placeBox(close, W / 2 - 46, H / 2 - 46, 40, 40);
        const cl = makeLabel(close, 'Text', 28, new Color(255, 255, 255, 255));
        fitLabel(cl, 40, 40, 0);
        cl.string = '×';
        onTapButton(close, onClose);
        const actions: PairAction[] = ['chat', 'spar', 'quarrel', 'gift'];
        for (const a of actions) {
            const b = makeBox(panel, `Act_${a}`, new Color(70, 90, 130, 235));
            placeBox(b, 0, -H / 2 + 14, BTN, BTN);
            const lb = makeLabel(b, 'Text', 44, new Color(255, 255, 255, 255));
            fitLabel(lb, BTN, BTN, 0);
            lb.string = PAIR_ACTION_ICON[a];
            onTapButton(b, () => onPick(a));
            b.active = false;
            this.btns.push(b);
        }
        const bb = makeBox(panel, 'Act_bond', new Color(150, 80, 110, 235));
        placeBox(bb, 0, -H / 2 + 14, BTN, BTN);
        this.bondLabel = makeLabel(bb, 'Text', 44, new Color(255, 255, 255, 255));
        fitLabel(this.bondLabel, BTN, BTN, 0);
        onTapButton(bb, onBond);
        bb.active = false;
        this.bondBtn = bb;
    }

    private row(panel: Node, name: string, h: number, w: number, size: number): Label {
        const holder = new Node(name);
        holder.layer = panel.layer;
        const ut = holder.addComponent(UITransform);
        ut.setContentSize(w, h);
        ut.setAnchorPoint(0, 0);
        panel.addChild(holder);
        const lb = makeLabel(holder, 'Text', size > 36 ? 40 : 28, new Color(255, 255, 255, 255), 'left');
        fitLabel(lb, w, h, 0);
        return lb;
    }

    /** 開選單：names 是兩位的顯示名；actions 是要顯示的選項（依序置中排） */
    public open(nameA: string, nameB: string, kind: PairRelationKind, actions: readonly PairAction[], bondIcon?: string): void {
        this.title.string = `${nameA}・${nameB}`;
        this.relation.string = RELATION_ICON[kind];
        const all: PairAction[] = ['chat', 'spar', 'quarrel', 'gift'];
        const gap = 14;
        const count = actions.length + (bondIcon ? 1 : 0);
        // 超過 3 顆時縮小鈕，360 寬放得下
        const size = Math.min(BTN, Math.floor((W - 24 - gap * Math.max(0, count - 1)) / Math.max(1, count)));
        const total = count * size + Math.max(0, count - 1) * gap;
        const put = (b: Node, idx: number): void => {
            b.active = true;
            b.getComponent(UITransform)!.setContentSize(size, size);
            b.setPosition(-total / 2 + idx * (size + gap), -H / 2 + 14, 0);
            const text = b.getChildByName('Text');
            if (text) text.getComponent(UITransform)!.setContentSize(size, size);
        };
        all.forEach((a, i) => {
            const b = this.btns[i];
            const idx = actions.indexOf(a);
            b.active = false;
            if (idx >= 0) put(b, idx);
        });
        this.bondBtn.active = false;
        if (bondIcon) {
            this.bondLabel.string = bondIcon;
            put(this.bondBtn, actions.length);
        }
        this.node.active = true;
    }

    public close(): void {
        this.node.active = false;
    }

    public get isOpen(): boolean {
        return this.node.active;
    }
}
