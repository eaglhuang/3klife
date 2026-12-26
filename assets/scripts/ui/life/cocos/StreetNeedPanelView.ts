/**
 * StreetNeedPanelView.ts — 點街頭武將小彈窗旁的四需求條（圖示＋長條＋數字）。寬度與彈窗同寬（由呼叫端傳入），
 * 面板是彈窗的子節點，彈窗關掉它也一起關。只負責畫與更新；資料與列由 StreetNeedPanelModel 算。
 * 名稱走 StreetNeedLabel（i18n 後備）。
 */
import { Color, Label, Node, UITransform } from 'cc';
import { makeBox, makeLabel, placeBox, fitLabel, setBoxColor } from './LifeUiKit';
import { needLabel } from './StreetNeedLabel';
import { buildNeedRows } from '../StreetNeedPanelModel';
import { computeNeedPanelLayout, placeNeedPanel, dockNeedPanel, unitsPerCss } from '../StreetPanelLayout';
import type { NeedPanelLayout } from '../StreetPanelLayout';
import type { NeedValues, StreetNeedConfig } from '../StreetNeedBook';

const FILL_OK = new Color(110, 190, 120, 255);
const FILL_LOW = new Color(220, 90, 80, 255);
/** 低需求形狀記號（三角形，不靠紅色也看得出來） */
const LOW_MARK = '▼';

interface Cell { holder: Node; icon: Label; name: Label; value: Label; fill: Node; bg: Node; mark: Label }

export class StreetNeedPanelView {
    public readonly node: Node;
    private readonly cells: Cell[] = [];
    private lay: NeedPanelLayout;
    private lastRows: ReturnType<typeof buildNeedRows> = [];

    public constructor(parent: Node, private readonly cfg: StreetNeedConfig, private readonly t: (key: string) => string) {
        const panel = makeBox(parent, 'StreetNeedPanel', new Color(28, 26, 36, 235));
        panel.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
        this.node = panel;
        this.lay = computeNeedPanelLayout(1080, 1920);
        for (let i = 0; i < 4; i++) this.cells.push(this.buildCell(panel, i));
        this.applyLayout();
    }

    private buildCell(panel: Node, i: number): Cell {
        const holder = new Node(`Need${i}`);
        holder.layer = panel.layer;
        const ut = holder.addComponent(UITransform);
        ut.setAnchorPoint(0, 0);
        panel.addChild(holder);
        const icon = makeLabel(holder, 'Icon', 24, new Color(255, 230, 150, 255));
        const bg = makeBox(holder, 'BarBg', new Color(70, 70, 84, 255));
        const fill = makeBox(bg, 'Fill', FILL_OK);
        const name = makeLabel(bg, 'Name', 14, new Color(255, 255, 255, 255), 'left');
        const value = makeLabel(holder, 'Value', 14, new Color(255, 255, 255, 255), 'left');
        const mark = makeLabel(holder, 'LowMark', 14, new Color(255, 200, 60, 255));
        mark.string = LOW_MARK;
        mark.node.active = false;
        return { holder, icon, name, value, fill, bg, mark };
    }

    private place(lb: Label, r: { x: number; y: number; w: number; h: number }, size: number): void {
        lb.fontSize = size;
        lb.lineHeight = Math.round(size * 1.2);
        lb.node.setPosition(r.x, r.y, 0);
        lb.node.getComponent(UITransform)!.setContentSize(r.w, r.h);
    }

    private applyLayout(): void {
        const L = this.lay;
        placeBox(this.node, this.node.position.x, this.node.position.y, L.panelW, L.panelH);
        this.cells.forEach((c, i) => {
            const g = L.cells[i];
            c.holder.setPosition(g.cell.x - L.panelW / 2, g.cell.y - L.panelH / 2, 0);
            c.holder.getComponent(UITransform)!.setContentSize(g.cell.w, g.cell.h);
            // 子節點座標＝相對 holder 左下角
            this.place(c.icon, { x: g.icon.x - g.cell.x, y: 0, w: g.icon.w, h: g.icon.h }, L.iconSize);
            placeBox(c.bg, g.bar.x - g.cell.x, g.bar.y - g.cell.y, g.bar.w, g.bar.h);
            fitLabel(c.name, g.bar.w, g.bar.h, 4);
            c.name.fontSize = L.fontSize;
            c.name.lineHeight = Math.round(L.fontSize * 1.2);
            c.name.node.active = L.showName;
            this.place(c.value, { x: g.value.x - g.cell.x, y: 0, w: g.value.w, h: g.value.h }, L.fontSize);
            this.place(c.mark, { x: g.mark.x - g.cell.x, y: 0, w: g.mark.w, h: g.mark.h }, L.fontSize);
        });
        if (this.lastRows.length > 0) this.paint();
    }

    /**
     * 依可用寬高重算版面並定位（彈窗在畫面中心，面板座標相對於彈窗＝畫面中心）。
     * 寬度與彈窗同寬；位置依 placeNeedPanel：下、上、左、右依序試，都放不下就隱藏面板。回傳是否有顯示。
     */
    public layout(viewW: number, viewH: number, popupHalfW: number, popupHalfH: number, bottomReserve: number): boolean {
        const gap = Math.ceil(4 * unitsPerCss(viewW, viewH));
        const p = placeNeedPanel(viewW, viewH, { cx: 0, cy: 0, hw: popupHalfW, hh: popupHalfH }, {
            bottomReserve, gap, maxW: popupHalfW * 2,
        });
        if (!p) {
            this.node.active = false;
            return false;
        }
        this.lay = p.layout;
        this.applyLayout();
        this.node.setPosition(p.x, p.y, 0);
        this.node.active = true;
        return true;
    }

    /** 依右下各鈕與事件列定位（見 dockNeedPanel）；回傳是否有顯示 */
    public dock(viewW: number, viewH: number, bottomReserve: number, maxW: number, obstacles: ReadonlyArray<{ x: number; y: number; w: number; h: number }>): boolean {
        const p = dockNeedPanel(viewW, viewH, { bottomReserve, maxW, obstacles });
        if (!p) {
            this.node.active = false;
            return false;
        }
        this.lay = p.layout;
        this.applyLayout();
        this.node.setPosition(p.x, p.y, 0);
        this.node.active = true;
        return true;
    }

    private paint(): void {
        const BAR_W = (i: number): number => this.lay.cells[i].bar.w;
        this.lastRows.forEach((r, i) => {
            const c = this.cells[i];
            if (!c) return;
            c.icon.string = r.icon;
            c.name.string = needLabel(this.t, r.labelKey, r.need);
            c.value.string = String(r.value);
            const w = Math.max(r.value > 0 ? 2 : 0, Math.round(BAR_W(i) * r.ratio));
            c.fill.getComponent(UITransform)!.setContentSize(w, this.lay.cells[i].bar.h);
            setBoxColor(c.fill, r.low ? FILL_LOW : FILL_OK);
            c.mark.node.active = r.low;
        });
    }

    /** 重畫某位武將的四需求 */
    public show(values: Readonly<NeedValues>): void {
        this.lastRows = buildNeedRows(values, this.cfg);
        this.paint();
    }
}
