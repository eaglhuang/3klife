/**
 * LifeBeautyContestPanel — 生活圈「美女大會」名次面板（Cocos 畫面端）
 *
 * 名次表由 ui/life/LifeBeautyContestModel.ts（純邏輯）算好，這裡只負責節點與文字：
 *  - 名次表一次建好 CONTEST_BOARD_VISIBLE 列（分兩欄），重新整理只改文字與顏色；
 *  - 版面以父節點比例（0～1）定位；文字全走 i18n（t 由外部注入）；
 *  - 目前沒有投票規則，面板不提供投票。
 */
import { _decorator, Color, Component, Label, Node, UITransform } from 'cc';
import { CONTEST_BOARD_VISIBLE } from '../LifeBeautyContestModel';
import type { ContestBoard, ContestBoardRow } from '../LifeBeautyContestModel';
import { fitLabel, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const C_SCRIM = new Color(0, 0, 0, 150);
const C_PANEL = new Color(28, 32, 44, 250);
const C_ROW = new Color(44, 50, 66, 255);
const C_CLOSE = new Color(150, 70, 60, 255);
const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(190, 200, 220, 255);
const C_GOLD = new Color(255, 214, 120, 255);

const COLUMNS = 2;
const ROWS_PER_COL = CONTEST_BOARD_VISIBLE / COLUMNS;

const { ccclass } = _decorator;

@ccclass('LifeBeautyContestPanel')
export class LifeBeautyContestPanel extends Component {
    private t: Translate = (k) => k;
    private onClose: () => void = () => undefined;
    private titleLb!: Label;
    private subLb!: Label;
    private hiddenLb!: Label;
    private rowBoxes: Node[] = [];
    private rowLbs: Label[] = [];

    /** 開面板：節點掛在 parent 底下，關閉時整個銷毀。 */
    public static open(parent: Node, t: Translate, board: ContestBoard, onClose: () => void = () => undefined): LifeBeautyContestPanel {
        const root = newUiNode('LifeBeautyContestPanel', parent);
        const pui = parent.getComponent(UITransform);
        const w = pui ? pui.width : 1280;
        const h = pui ? pui.height : 720;
        root.getComponent(UITransform)!.setContentSize(w, h);
        root.setPosition(-w * (pui ? pui.anchorX : 0), -h * (pui ? pui.anchorY : 0), 0);
        const panel = root.addComponent(LifeBeautyContestPanel);
        panel.init(t, () => { if (root.isValid) root.destroy(); onClose(); }, board);
        return panel;
    }

    private init(t: Translate, onClose: () => void, board: ContestBoard): void {
        this.t = t;
        this.onClose = onClose;
        this.build();
        this.refresh(board);
    }

    private place(n: Node, fx: number, fy: number, fw: number, fh: number): void {
        const pw = n.parent!.getComponent(UITransform)!;
        placeBox(n, fx * pw.width, fy * pw.height, fw * pw.width, fh * pw.height);
    }

    private build(): void {
        const root = this.node;
        const scrim = makeBox(root, 'Scrim', C_SCRIM);
        this.place(scrim, 0, 0, 1, 1);
        const panel = makeBox(root, 'Panel', C_PANEL);
        this.place(panel, 0.1, 0.06, 0.8, 0.88);

        this.titleLb = makeLabel(panel, 'Title', 36, C_GOLD);
        this.place(this.titleLb.node, 0.05, 0.9, 0.9, 0.08);
        this.subLb = makeLabel(panel, 'Sub', 22, C_SUB);
        this.place(this.subLb.node, 0.05, 0.84, 0.9, 0.05);

        const colW = 0.44;
        for (let col = 0; col < COLUMNS; col++) {
            for (let r = 0; r < ROWS_PER_COL; r++) {
                const box = makeBox(panel, `Row_${col}_${r}`, C_ROW);
                const fx = 0.03 + col * (colW + 0.02);
                const fy = 0.8 - (r + 1) * 0.05;
                this.place(box, fx, fy, colW, 0.044);
                const lb = makeLabel(box, 'Text', 20, C_TEXT, 'left');
                this.place(lb.node, 0.02, 0, 0.96, 1);
                this.rowBoxes.push(box);
                this.rowLbs.push(lb);
            }
        }
        this.hiddenLb = makeLabel(panel, 'Hidden', 20, C_SUB);
        this.place(this.hiddenLb.node, 0.05, 0.1, 0.9, 0.05);

        const close = makeBox(panel, 'Close', C_CLOSE);
        this.place(close, 0.36, 0.02, 0.28, 0.06);
        const closeLb = makeLabel(close, 'Text', 26, C_TEXT);
        this.place(closeLb.node, 0, 0, 1, 1);
        closeLb.string = this.t('life.beauty.close');
        close.on(Node.EventType.TOUCH_END, () => this.onClose());
    }

    /** 依名次表重排文字；超出可見列數的只提示總人數。 */
    public refresh(board: ContestBoard): void {
        this.titleLb.string = this.t('life.beauty.title');
        this.subLb.string = this.t('life.beauty.summary')
            .replace('{season}', String(board.season))
            .replace('{total}', String(board.totalEntrants))
            .replace('{player}', String(board.playerEntries));
        for (let i = 0; i < this.rowLbs.length; i++) {
            const row = board.visibleRows[i];
            const lb = this.rowLbs[i];
            this.rowBoxes[i].active = !!row;
            if (!row) { lb.string = ''; continue; }
            lb.string = this.rowText(row);
            lb.color = row.rank <= 3 ? C_GOLD : C_TEXT;
            fitLabel(lb, this.rowBoxes[i].getComponent(UITransform)!.width, this.rowBoxes[i].getComponent(UITransform)!.height, 8);
        }
        this.hiddenLb.string = board.hiddenCount > 0
            ? this.t('life.beauty.hidden').replace('{count}', String(board.hiddenCount))
            : '';
    }

    private rowText(row: ContestBoardRow): string {
        const side = this.t(`life.beauty.side.${row.side}`);
        const stage = this.t(`life.beauty.${row.stage}`);
        const fame = row.fame > 0 ? `  +${row.fame}` : '';
        return `${row.rank}. ${row.name}  [${side}]  ${row.score.toFixed(1)}  ${stage}${fame}`;
    }
}
