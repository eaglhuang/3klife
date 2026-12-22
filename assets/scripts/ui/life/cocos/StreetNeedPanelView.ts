/**
 * StreetNeedPanelView.ts — 點街頭武將小彈窗下方的四需求條（圖示＋長條＋數字，2x2，寬 560 與彈窗同寬）
 * 只負責畫與更新；資料與列由 StreetNeedPanelModel 算。名稱走 StreetNeedLabel（i18n 後備）。
 */
import { Color, Label, Node, UITransform } from 'cc';
import { makeBox, makeLabel, placeBox, fitLabel, setBoxColor } from './LifeUiKit';
import { needLabel } from './StreetNeedLabel';
import { buildNeedRows } from '../StreetNeedPanelModel';
import type { NeedValues, StreetNeedConfig } from '../StreetNeedBook';

const PANEL_W = 560;
const CELL_W = 268;
const CELL_H = 44;
const BAR_X = 40;
const BAR_W = 150;
const BAR_H = 22;
const FILL_OK = new Color(110, 190, 120, 255);
const FILL_LOW = new Color(220, 90, 80, 255);

interface Cell { icon: Label; name: Label; value: Label; fill: Node }

export class StreetNeedPanelView {
    public readonly node: Node;
    private readonly cells: Cell[] = [];

    public constructor(parent: Node, private readonly cfg: StreetNeedConfig, private readonly t: (key: string) => string) {
        const panel = makeBox(parent, 'StreetNeedPanel', new Color(28, 26, 36, 235));
        placeBox(panel, 0, 0, PANEL_W, CELL_H * 2 + 20);
        panel.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        this.node = panel;
        for (let i = 0; i < 4; i++) this.cells.push(this.buildCell(panel, i));
    }

    private buildCell(panel: Node, i: number): Cell {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = -PANEL_W / 2 + 10 + col * (CELL_W + 4);
        const cy = CELL_H / 2 - row * CELL_H;
        const holder = new Node(`Need${i}`);
        holder.layer = panel.layer;
        const ut = holder.addComponent(UITransform);
        ut.setContentSize(CELL_W, CELL_H);
        ut.setAnchorPoint(0, 0);
        panel.addChild(holder);
        holder.setPosition(cx, cy - CELL_H / 2, 0);
        const icon = this.place(makeLabel(holder, 'Icon', 30, new Color(255, 230, 150, 255)), 0, 36, CELL_H);
        const bg = makeBox(holder, 'BarBg', new Color(70, 70, 84, 255));
        placeBox(bg, BAR_X, (CELL_H - BAR_H) / 2, BAR_W, BAR_H);
        const fill = makeBox(bg, 'Fill', FILL_OK);
        placeBox(fill, 0, 0, BAR_W, BAR_H);
        const name = makeLabel(bg, 'Name', 16, new Color(255, 255, 255, 255), 'left');
        fitLabel(name, BAR_W, BAR_H, 4);
        const value = this.place(makeLabel(holder, 'Value', 24, new Color(255, 255, 255, 255), 'left'), BAR_X + BAR_W + 6, 60, CELL_H);
        return { icon, name, value, fill };
    }

    private place(lb: Label, x: number, w: number, h: number): Label {
        lb.node.setPosition(x, 0, 0);
        lb.node.getComponent(UITransform)!.setContentSize(w, h);
        return lb;
    }

    /** 重畫某位武將的四需求 */
    public show(values: Readonly<NeedValues>): void {
        const rows = buildNeedRows(values, this.cfg);
        rows.forEach((r, i) => {
            const c = this.cells[i];
            if (!c) return;
            c.icon.string = r.icon;
            c.name.string = needLabel(this.t, r.labelKey, r.need);
            c.value.string = String(r.value);
            const w = Math.max(r.value > 0 ? 2 : 0, Math.round(BAR_W * r.ratio));
            c.fill.getComponent(UITransform)!.setContentSize(w, BAR_H);
            setBoxColor(c.fill, r.low ? FILL_LOW : FILL_OK);
        });
    }
}
