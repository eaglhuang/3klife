// @spec-source → 打工店「派人來打工」選人頁
/**
 * LifeWorkSendPage — 選一位家臣去打工：大按鈕、頭像配名字、技能與心情；返回在右上。
 * 能不能派由呼叫端決定（blocked 有字＝不能派，直接寫原因）。
 */
import { Label, Node } from 'cc';
import { gridWindow } from '../LifeWorksListModel';
import { newUiNode } from './LifeUiKit';
import { C_CARD, C_EDGE, C_PAPER, C_INK, C_TEXT, C_TITLE, LifePageBase } from './LifePageBase';
import type { Translate } from './LifePanelView';

export interface WorkSendRow {
    id: string;
    name: string;
    head: string | null;
    skill: string;
    mood: string;
    /** 不能派的原因；null＝可以派 */
    blocked: string | null;
}

export interface WorkSendView {
    title: string;
    back: string;
    empty: string;
    more: string;
    go: string;
    rows: readonly WorkSendRow[];
}

export class LifeWorkSendPage extends LifePageBase {
    private topRow = 0;

    private constructor(parent: Node, w: number, h: number, t: Translate, private readonly view: WorkSendView,
        private readonly onPick: (id: string) => void, private readonly onBack: () => void) {
        super(parent, 'LifeWorkSendPage', w, h, t);
        this.render();
    }

    public static open(parent: Node, w: number, h: number, t: Translate, view: WorkSendView,
        onPick: (id: string) => void, onBack: () => void): LifeWorkSendPage {
        return new LifeWorkSendPage(parent, w, h, t, view, onPick, onBack);
    }

    public close(): void {
        this.destroyPage();
    }

    private render(): void {
        this.content?.destroy();
        this.content = newUiNode('Content', this.root);
        const { w, h } = this;
        const portrait = h > w;
        const gap = Math.min(w, h) * 0.025;
        const bh = Math.min(w, h) * 0.13;
        const bw = bh * 2;
        const top = h / 2 - gap - bh;
        this.button('Back', this.view.back, w / 2 - gap - bw, top, bw, bh, false, this.onBack);
        const title: Label = this.text('Title', this.view.title, -w / 2 + gap, top, w - bw - gap * 3, bh, bh * 0.42, C_TITLE, 'left');
        title.enableWrapText = false;

        const list = this.view.rows;
        if (list.length === 0) {
            this.text('Empty', this.view.empty, -w / 2 + gap, -bh, w - gap * 2, bh * 2, bh * 0.36, C_TEXT);
            return;
        }
        const cols = portrait ? 1 : 2;
        const areaTop = top - gap;
        const moreH = bh;
        const areaH = areaTop - (-h / 2 + gap * 2 + moreH);
        const rows = Math.max(1, Math.floor(areaH / (Math.min(w, h) * 0.24)));
        const win = gridWindow(list.length, cols, rows, this.topRow);
        this.topRow = win.topRow;
        const cw = (w - gap * (cols + 1)) / cols;
        const ch = areaH / rows - gap;
        list.slice(win.start, win.end).forEach((p, i) => {
            const x = -w / 2 + gap + (i % cols) * (cw + gap);
            const y = areaTop - (Math.floor(i / cols) + 1) * (ch + gap) + gap;
            this.box(`Row_${p.id}`, x, y, cw, ch, p.blocked ? C_CARD : C_PAPER, C_EDGE);
            const ink = p.blocked ? C_TEXT : C_INK;
            const face = ch * 0.84;
            this.picture(p.head, x + gap, y + (ch - face) / 2, face);
            const goW = p.blocked ? 0 : Math.min(cw * 0.22, bh * 1.8);
            const tx = x + gap * 2 + face;
            const tw = cw - face - goW - gap * 4;
            this.text(`N_${p.id}`, p.name, tx, y + ch * 0.64, tw, ch * 0.3, ch * 0.22, ink, 'left');
            this.text(`S_${p.id}`, p.skill, tx, y + ch * 0.36, tw, ch * 0.26, ch * 0.16, ink, 'left');
            this.text(`M_${p.id}`, p.blocked ?? p.mood, tx, y + ch * 0.08, tw, ch * 0.26, ch * 0.16, ink, 'left');
            if (!p.blocked) this.button(`Go_${p.id}`, this.view.go, x + cw - gap - goW, y + ch * 0.15, goW, ch * 0.7, true, () => this.onPick(p.id));
        });
        if (list.length > cols * rows) {
            this.button('More', this.view.more, -w / 2 + gap, -h / 2 + gap, w * 0.4, moreH, false,
                () => { this.topRow = win.end >= list.length ? 0 : this.topRow + rows; this.render(); });
        }
    }
}
