/**
 * LifeCityPeopleList — 找人鈕點開的在城名單：頭像＋名字、兩欄、可上下滑、右上關閉、點人回呼
 *
 * 頭像走 GeneralArtView 一張一張載，節點銷毀就歸還（不做圖集）。
 */
import { Color, EventMouse, EventTouch, Graphics, Mask, Node, UITransform } from 'cc';
import { GeneralArtView } from '../../components/GeneralArtView';
import { uiPress } from '../../kit/UiKitNodes';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';

export interface CityPerson { readonly id: string; readonly name: string; readonly artId: string; readonly badge?: string; readonly mark: boolean }

export interface CityPeopleView {
    readonly w: number;
    readonly h: number;
    readonly title: string;
    readonly people: readonly CityPerson[];
    /** 底部鈕（開地圖找人頁）；不給就不放 */
    readonly footer?: { readonly text: string; readonly onTap: () => void };
    readonly onPick: (id: string) => void;
    readonly onClose: () => void;
}

const PAPER = new Color(246, 239, 222, 252);
const EDGE = new Color(196, 154, 82, 255);
const INK = new Color(66, 46, 24, 255);
const MARK = new Color(214, 72, 96, 255);
const FACE_BG = new Color(226, 200, 132, 255);
const WHITE = new Color(255, 255, 255, 255);
const DRAG_SLOP = 12;

export class LifeCityPeopleList {
    public readonly root: Node;
    private closed = false;
    private unbindWheel: () => void = () => undefined;

    public constructor(parent: Node, private readonly view: CityPeopleView) {
        const { w, h, people } = view;
        const portrait = h > w;
        this.root = newUiNode('LifeCityPeople', parent);
        // 名單外的點擊：吃掉並關閉
        const shade = newUiNode('Shade', this.root);
        placeBox(shade, -w / 2, -h / 2, w, h);
        this.tap(shade, () => this.close());

        const u = Math.min(w, h) / 390;
        const pw = portrait ? w * 0.84 : Math.min(w * 0.46, 420 * u);
        const head = 48 * u;
        const rowH = 50 * u;
        const foot = view.footer ? 52 * u : 8 * u;
        const rows = Math.ceil(people.length / 2);
        const top = h / 2 - (portrait ? 110 : 56) * u;
        const listH = Math.max(rowH, Math.min(rows * rowH, top + h / 2 - head - foot - 70 * u));
        const ph = head + listH + foot;
        const panel = makeBox(this.root, 'Panel', EDGE);
        placeBox(panel, -w / 2 + (portrait ? (w - pw) / 2 : 12 * u), top - ph, pw, ph);
        this.tap(panel, () => undefined);
        const b = 2 * u;
        placeBox(makeBox(panel, 'Paper', PAPER), b, b, pw - b * 2, ph - b * 2);

        this.label(panel, view.title, 14 * u, ph - head, pw - head - 14 * u, head, 18 * u, INK, 'left');
        const close = makeBox(panel, 'Close', EDGE);
        placeBox(close, pw - head, ph - head, head - b, head - b);
        this.label(close, '×', 0, 0, head - b, head - b, 28 * u, INK);
        this.tap(close, () => this.close());

        const clip = newUiNode('Clip', panel);
        placeBox(clip, b, foot, pw - b * 2, listH);
        clip.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        const content = newUiNode('Content', clip);
        // Content 原點對齊 Clip 左下角
        const clipUi = clip.getComponent(UITransform)!;
        const baseX = -clipUi.width * clipUi.anchorX;
        const baseY = -clipUi.height * clipUi.anchorY;
        content.setPosition(baseX, baseY, 0);
        const max = Math.max(0, rows * rowH - listH);
        let scroll = 0;
        let moved = 0;
        let wheelAcc = 0;
        // 拖曳與滾輪共用同一段夾值
        const setScroll = (next: number): void => {
            scroll = Math.max(0, Math.min(max, next));
            content.setPosition(baseX, baseY + scroll, 0);
        };
        // 滾輪：與 LifePanelView 同寫法，累積到 60 才捲一列；正值往上、負值往下
        const onWheel = (e: EventMouse): void => {
            wheelAcc += e.getScrollY();
            if (Math.abs(wheelAcc) >= 60) {
                setScroll(scroll + (wheelAcc > 0 ? -rowH : rowH));
                wheelAcc = 0;
            }
        };
        clip.on(Node.EventType.MOUSE_WHEEL, onWheel);
        this.unbindWheel = () => clip.off(Node.EventType.MOUSE_WHEEL, onWheel);
        const faces: { node: Node; artId: string }[] = [];
        const cw = (pw - b * 2) / 2;
        const size = rowH * 0.82;
        people.forEach((p, i) => {
            const cell = newUiNode(`Person_${p.id}`, content);
            placeBox(cell, (i % 2) * cw, listH - rowH * (Math.floor(i / 2) + 1), cw, rowH);
            const ring = makeBox(cell, 'Ring', p.mark ? MARK : EDGE);
            placeBox(ring, 8 * u, (rowH - size) / 2, size, size);
            const r = 2.5 * u;
            placeBox(makeBox(ring, 'FaceBg', FACE_BG), r, r, size - r * 2, size - r * 2);
            this.label(ring, p.name.slice(0, 1), 0, 0, size, size, 18 * u, INK);
            const face = newUiNode('Face', ring);
            placeBox(face, r, r, size - r * 2, size - r * 2);
            faces.push({ node: face, artId: p.artId });
            const d = 17 * u;
            const tag = p.badge ?? (p.mark ? '!' : '');
            if (tag) {
                const dot = makeBox(ring, 'Tag', MARK);
                placeBox(dot, size - d * 0.7, size - d * 0.8, d, d);
                this.label(dot, tag, 0, 0, d, d, 12 * u, WHITE);
            }
            const tx = size + 16 * u;
            this.label(cell, p.name, tx, 0, cw - tx - 4 * u, rowH, 16 * u, INK, 'left');
            cell.on(Node.EventType.TOUCH_START, () => { moved = 0; });
            cell.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
                const dy = e.getUIDelta().y;
                moved += Math.abs(dy);
                setScroll(scroll + dy);
            });
            this.tap(cell, () => {
                if (moved > DRAG_SLOP * u) return;
                this.close();
                view.onPick(p.id);
            });
        });
        if (view.footer) {
            const footer = view.footer;
            const btn = makeBox(panel, 'MapFind', EDGE);
            placeBox(btn, 10 * u, 6 * u, pw - 20 * u, foot - 12 * u);
            this.label(btn, footer.text, 0, 0, pw - 20 * u, foot - 12 * u, 16 * u, INK);
            this.tap(btn, () => { this.close(); footer.onTap(); });
        }
        void this.loadFaces(faces);
    }

    public close(): void {
        if (this.closed) return;
        this.closed = true;
        this.unbindWheel();
        // 先停用：回呼裡判斷開著的頁面時不再算它
        this.root.active = false;
        this.root.destroy();
        this.view.onClose();
    }

    /** 一張一張載；關掉後節點銷毀，GeneralArtView 自己歸還 */
    private async loadFaces(faces: readonly { node: Node; artId: string }[]): Promise<void> {
        for (const face of faces) {
            if (this.closed || !face.node.isValid) return;
            await face.node.addComponent(GeneralArtView).show(face.artId, 'avatar');
        }
    }

    private tap(node: Node, onTap: () => void): void {
        uiPress(node, { tap: onTap, longPress: () => undefined, wantsLongPress: () => false, stopPropagation: true });
    }

    private label(parent: Node, text: string, x: number, y: number, w: number, h: number, size: number, color: Color, align: 'center' | 'left' = 'center'): void {
        const lb = makeLabel(parent, 'Text', Math.round(size), color, align);
        lb.lineHeight = Math.round(size * 1.2);
        lb.string = text;
        placeBox(lb.node, x, y, w, h);
    }
}
