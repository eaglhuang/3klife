/**
 * LifeFindButton — 共用「找人」鈕（所有生活層畫面同一個外觀與位置規則）
 *
 * 外觀照 LifeProtoScene.buildStreetExtras 的 LifeFindEntry：底色 78,54,38,245、字色 255,240,210、文字鍵 life.panel.tab.find。
 * 位置與大小見 ../LifeFindButtonLayout（右下角、直式較大、避開 avoid 矩形）。
 * 點擊會阻止事件往下傳，避免底下的場景或遮罩一起吃到。
 */
import { Color, EventTouch, Node } from 'cc';
import { fitButtonLabel, makeBox, makeLabel, placeBox } from './LifeUiKit';
import { layoutFindButton, type Rect } from '../LifeFindButtonLayout';

export interface LifeFindButtonOptions {
    /** 翻譯函式（文字鍵 life.panel.tab.find） */
    t: (key: string) => string;
    onTap: () => void;
    /** 要避開的矩形（左下角座標，x 為左緣），例如底部操作列、小地圖 */
    avoid?: Rect[];
}

export interface LifeFindButtonHandle {
    /** 按鈕節點（場景用來排層級、算避讓矩形） */
    readonly node: Node;
    setVisible(visible: boolean): void;
    /** 移到同層最上面（蓋在開著的頁面上） */
    toFront(): void;
    relayout(w: number, h: number, avoid?: Rect[]): void;
    destroy(): void;
}

const BODY = new Color(78, 54, 38, 245);
const TEXT = new Color(255, 240, 210, 255);
const FIND_TEXT_KEY = 'life.panel.tab.find';
/** 字級下限（實際字級＝不小於這個，也不小於按鈕高的 30%） */
const FIND_FONT_BASE = 26;

export class LifeFindButton {
    public static mount(parent: Node, w: number, h: number, opts: LifeFindButtonOptions): LifeFindButtonHandle {
        const node = makeBox(parent, 'LifeFindButton', BODY);
        const label = makeLabel(node, 'Text', FIND_FONT_BASE, TEXT);
        label.string = opts.t(FIND_TEXT_KEY);
        let avoid: Rect[] = opts.avoid ?? [];
        let visible = true;

        const relayout = (nw: number, nh: number, nextAvoid?: Rect[]): void => {
            if (nextAvoid) avoid = nextAvoid;
            if (!node.isValid) return;
            const box = layoutFindButton(nw, nh, avoid);
            placeBox(node, box.x, box.y, box.w, box.h);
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
            destroy(): void {
                if (node.isValid) node.destroy();
            },
        };
    }
}
