/**
 * LifeFindButton — 共用「找人」鈕（所有生活層畫面同一個外觀與位置規則）
 *
 * 外觀：生活模擬風圓潤藍綠膠囊鈕，顏色讀共用色票 D 套（青綠主色、白邊、墨色底影），左側畫白色放大鏡，右側文字鍵 life.panel.tab.find。
 * 位置與大小見 ../LifeFindButtonLayout（右下角、直式較大、避開 avoid 矩形）。
 * 點擊會阻止事件往下傳，避免底下的場景或遮罩一起吃到。
 */
import { EventTouch, Graphics, Node } from 'cc';
import { fitButtonLabel, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { lifeColor } from './LifeLayerUi';
import { layoutFindButton, type Rect } from '../LifeFindButtonLayout';

export interface LifeFindButtonOptions {
    /** 翻譯函式（文字鍵 life.panel.tab.find） */
    t: (key: string) => string;
    onTap: () => void;
    /** 要避開的矩形（左下角座標，x 為左緣），例如底部操作列、小地圖 */
    avoid?: Rect[];
    /** 底部保留比例（0～1，依高度）：整條底部操作列讓出，找人鈕會落在它上方靠右 */
    bottomReserve?: number;
}

export interface LifeFindButtonHandle {
    /** 按鈕節點（場景用來排層級、算避讓矩形） */
    readonly node: Node;
    setVisible(visible: boolean): void;
    /** 移到同層最上面（蓋在開著的頁面上） */
    toFront(): void;
    relayout(w: number, h: number, avoid?: Rect[]): void;
    /** 固定放在指定矩形（頁面頂列）；null＝回到右下角自動避讓 */
    pin(rect: Rect | null): void;
    destroy(): void;
}

const FIND_TEXT_KEY = 'life.panel.tab.find';
/** 字級下限（實際字級＝不小於這個，也不小於按鈕高的 30%） */
const FIND_FONT_BASE = 26;

/** 畫膠囊鈕（節點左下角為原點）：墨色底影、青綠主體、白色內細邊 */
function drawFindPill(g: Graphics, w: number, h: number): void {
    g.clear();
    const r = h / 2;
    g.fillColor = lifeColor('lifeTealDeep', 120);
    g.roundRect(0, -h * 0.06, w, h, r);
    g.fill();
    g.fillColor = lifeColor('lifeTeal');
    g.roundRect(0, 0, w, h, r);
    g.fill();
    const edge = Math.max(2, h * 0.04);
    g.strokeColor = lifeColor('lifeWhite', 230);
    g.lineWidth = edge;
    g.roundRect(edge / 2 + h * 0.03, edge / 2 + h * 0.03, w - edge - h * 0.06, h - edge - h * 0.06, r);
    g.stroke();
}

/** 左側白色放大鏡（獨立的 Icon 子節點，白瓷套上時由 MaterialPlate keep 保留） */
function drawFindIcon(g: Graphics, w: number, h: number): void {
    g.clear();
    const cx = w * 0.16;
    const cy = h * 0.5;
    const rr = h * 0.17;
    g.strokeColor = lifeColor('lifeWhite');
    g.lineWidth = Math.max(2, h * 0.07);
    g.circle(cx, cy, rr);
    g.stroke();
    g.moveTo(cx + rr * 0.7, cy - rr * 0.7);
    g.lineTo(cx + rr * 1.7, cy - rr * 1.7);
    g.stroke();
}

export class LifeFindButton {
    public static mount(parent: Node, w: number, h: number, opts: LifeFindButtonOptions): LifeFindButtonHandle {
        const node = newUiNode('LifeFindButton', parent);
        const art = newUiNode('Art', node);
        const g = art.addComponent(Graphics);
        const iconNode = newUiNode('Icon', node);
        const iconG = iconNode.addComponent(Graphics);
        const label = makeLabel(node, 'Text', FIND_FONT_BASE, lifeColor('lifeWhite'));
        label.string = opts.t(FIND_TEXT_KEY);
        let avoid: Rect[] = opts.avoid ?? [];
        let visible = true;
        const reserve = opts.bottomReserve ?? 0;
        let pinned: Rect | null = null;

        const relayout = (nw: number, nh: number, nextAvoid?: Rect[]): void => {
            if (nextAvoid) avoid = nextAvoid;
            if (!node.isValid) return;
            const bottomStrip: Rect[] = reserve > 0 ? [{ x: -nw / 2, y: -nh / 2, w: nw, h: nh * reserve }] : [];
            const box = pinned ? { ...pinned, fits: true } : layoutFindButton(nw, nh, [...avoid, ...bottomStrip]);
            placeBox(node, box.x, box.y, box.w, box.h);
            placeBox(art, 0, 0, box.w, box.h);
            drawFindPill(g, box.w, box.h);
            placeBox(iconNode, 0, 0, box.w, box.h);
            drawFindIcon(iconG, box.w, box.h);
            fitButtonLabel(label, box.w, box.h, FIND_FONT_BASE); // 尺寸變了字級跟著變
            const shown = box.fits && visible;
            if (node.active !== shown) node.active = shown;
        };

        const stop = (e: EventTouch): void => { e.propagationStopped = true; };
        node.on(Node.EventType.TOUCH_START, (e: EventTouch) => stop(e));
        node.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            stop(e);
            opts.onTap();
        });

        relayout(w, h);

        return {
            node,
            toFront(): void {
                if (!node.isValid || !node.parent) return;
                const last = node.parent.children.length - 1;
                if (node.getSiblingIndex() !== last) node.setSiblingIndex(last);
            },
            setVisible(v: boolean): void {
                visible = v;
                relayout(w, h);
            },
            relayout(nw: number, nh: number, nextAvoid?: Rect[]): void {
                w = nw;
                h = nh;
                relayout(nw, nh, nextAvoid);
            },
            pin(rect: Rect | null): void {
                pinned = rect;
                relayout(w, h);
            },
            destroy(): void {
                if (node.isValid) node.destroy();
            },
        };
    }
}
