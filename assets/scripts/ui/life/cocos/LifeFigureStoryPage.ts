/**
 * LifeFigureStoryPage — 生活圈「劇情模式」畫面（資料與排版見 LifeFigureStoryView）
 *
 *  - 店景鋪滿變暗；照片取方形、不拉長；沒有大頭照的人顯示名字第一個字，不出現問號。
 *  - show 可重複呼叫（換人、換話、轉直橫），貼圖走資源服務借用（borrowFrameInto），節點銷毀或收起時歸還。
 *  - 整頁吃掉點擊，不會點到底下的店景。
 * Unity 對照：一個 code-first 的全螢幕 Panel，資料一變就重建內容節點。
 */
import { Color, Label, Node, Rect, Sprite, SpriteFrame, Texture2D, UITransform, view } from 'cc';
import { services } from '../../../core/managers/ServiceLoader';
import { borrowFrameInto, dropBorrow } from '../../core/AvatarBorrows';
import { figureStoryLayout, storyAvatarPath, storyCastStart, type FigureStoryModel, type StoryRect } from '../LifeFigureStoryView';
import { makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import { MaterialPlate } from '../../components/MaterialPlate';
import { mountUiButton, type UiButtonHandle } from '../../kit/UiButton';
import { uiPress } from '../../kit/UiKitNodes';

const BACK = new Color(24, 17, 13, 255);
const DIM = new Color(12, 8, 6, 150);
const BAR = new Color(58, 36, 24, 240);
const GOLD = new Color(212, 170, 92, 255);
const SPEAKER = new Color(255, 222, 130, 255);
const FACE_BG = new Color(226, 200, 132, 255);
const INITIAL = new Color(90, 56, 26, 255);
const NAME_BG = new Color(24, 15, 10, 235);
const TEXT = new Color(255, 244, 214, 255);
const INK = new Color(58, 36, 24, 255);
const TITLE = new Color(255, 222, 150, 255);
const WHITE = new Color(255, 255, 255, 255);

export interface FigureStoryHandlers { action(id: string): void; pick(castId: string): void }
/** 右上角返回鍵的字（呼叫端傳 i18n 後的 ui.back） */
export interface FigureStorySize { readonly w: number; readonly h: number }

export class LifeFigureStoryPage {
    private readonly root: Node;
    private readonly back: Node;
    private readonly bg: Node;
    private readonly dim: Node;
    private readonly content: Node;
    private frames: SpriteFrame[] = [];
    private readonly res = services().resource;
    private buttons: UiButtonHandle[] = [];
    private model: FigureStoryModel | null = null;
    private on: FigureStoryHandlers | null = null;
    private size: FigureStorySize = { w: 1920, h: 1080 };
    private start = 0;
    private dead = false;

    public constructor(private readonly parent: Node, private readonly backText = '返回') {
        // 節點名沿用舊劇情頁：場景的「疊層開著」判斷都認這個名字
        this.root = newUiNode('FigureStory', parent);
        this.back = makeBox(this.root, 'Back', BACK);
        for (const type of [Node.EventType.TOUCH_START, Node.EventType.TOUCH_END]) this.back.on(type, () => undefined);
        this.bg = makeBox(this.root, 'Scene', WHITE);
        this.dim = makeBox(this.root, 'Dim', DIM);
        this.content = newUiNode('Content', this.root);
        this.root.active = false;
    }

    /** size 不給時用父節點大小，父節點沒有大小就用畫面可視範圍 */
    public show(m: FigureStoryModel, on: FigureStoryHandlers, size?: FigureStorySize): void {
        if (this.dead) return;
        const speakerChanged = this.model?.speakerId !== m.speakerId || this.model?.cast.length !== m.cast.length;
        this.model = m;
        this.on = on;
        this.size = size ?? this.sizeOfParent();
        if (speakerChanged) this.start = storyCastStart(m.cast.length, m.cast.findIndex((c) => c.id === m.speakerId));
        this.root.active = true;
        this.root.setSiblingIndex(this.parent.children.length - 1);
        this.render();
    }

    public hide(): void {
        this.root.active = false;
        this.model = null;
        this.on = null;
        this.clearContent();
        dropBorrow(this.bg);
    }

    public destroy(): void {
        if (this.dead) return;
        this.hide();
        this.dead = true;
        if (this.root.isValid) this.root.destroy();
    }

    /** 轉直橫：用同一份資料重排 */
    public resize(size: FigureStorySize): void {
        if (this.dead || !this.model) return;
        this.size = size;
        this.render();
    }

    private sizeOfParent(): FigureStorySize {
        const own = this.parent.getComponent(UITransform)?.contentSize;
        if (own && own.width > 200 && own.height > 200) return { w: own.width, h: own.height };
        const vis = view.getVisibleSize();
        return { w: vis.width, h: vis.height };
    }

    private render(): void {
        const m = this.model;
        if (!m) return;
        const { w, h } = this.size;
        const lay = figureStoryLayout(m, w, h, this.start);
        this.clearContent();
        for (const n of [this.back, this.dim]) placeBox(n, -w / 2, -h / 2, w, h);

        const bgPath = m.bgPath.replace(/\/(texture|spriteFrame)$/, '');
        this.bg.active = false;
        this.borrow(this.bg, bgPath, (tex) => {
            const k = Math.max(w / tex.width, h / tex.height);
            this.bg.getComponent(Sprite)!.spriteFrame = this.frameOf(tex);
            placeBox(this.bg, -tex.width * k / 2, -tex.height * k / 2, tex.width * k, tex.height * k);
            this.bg.active = true;
        });

        placeBox(makeBox(this.content, 'TitleBar', BAR), lay.title.x, lay.title.y, lay.title.w, lay.title.h);
        this.text('Title', m.placeName, lay.title, lay.title.h * 0.5, TITLE);

        for (const slot of lay.cast) {
            const who = m.cast[slot.index];
            const edge = slot.face.w * (slot.speaker ? 0.035 : 0.02);
            const cell = makeBox(this.content, `Cast_${who.id}`, slot.speaker ? SPEAKER : GOLD);
            placeBox(cell, slot.face.x, slot.face.y, slot.face.w, slot.face.h);
            const inner = slot.face.w - edge * 2;
            placeBox(makeBox(cell, 'FaceBg', FACE_BG), edge, edge, inner, inner);
            const initial = makeLabel(cell, 'Initial', Math.round(inner * 0.5), INITIAL);
            initial.string = who.name.slice(0, 1);
            placeBox(initial.node, edge, edge, inner, inner);
            const path = storyAvatarPath(who.avatarPath);
            if (path) this.borrow(cell, path, (tex) => {
                const face = makeBox(cell, 'Face', WHITE, this.frameOf(tex, true));
                placeBox(face, edge, edge, inner, inner);
                initial.node.active = false;
            });
            placeBox(makeBox(this.content, 'NameBg', NAME_BG), slot.name.x, slot.name.y, slot.name.w, slot.name.h);
            this.text('Name', who.name, slot.name, slot.name.h * 0.78, slot.speaker ? SPEAKER : TEXT);
            uiPress(cell, { tap: () => this.on?.pick(who.id), longPress: () => undefined, wantsLongPress: () => false, stopPropagation: true });
        }
        if (lay.prev) this.arrow('Prev', lay.prev, -1);
        if (lay.next) this.arrow('Next', lay.next, 1);

        this.panel('Dialog', lay.dialog);
        this.panel('NameTag', lay.nameTag);
        this.text('SpeakerName', m.speakerName, lay.nameTag, lay.nameTag.h * 0.58, INK);
        const line = this.text('Line', m.line, lay.line, lay.lineFont, INK);
        line.enableWrapText = true;

        lay.buttons.forEach((r, i) => {
            const act = m.actions[i];
            this.button(act.id, act.label, r, () => this.on?.action(act.id));
        });
        // 返回鍵固定右上角
        const bh = lay.title.h * 0.86, bw = bh * 2.2;
        this.button('back', this.backText, { x: w / 2 - bw - lay.title.h * 0.1, y: lay.title.y + lay.title.h * 0.07, w: bw, h: bh }, () => this.on?.action('leave'));
    }

    private arrow(name: string, r: StoryRect, dir: -1 | 1): void {
        const count = this.model!.cast.length;
        const target = storyCastStart(count, this.start + dir);
        const can = target !== this.start;
        const portrait = this.size.h > this.size.w;
        const glyph = portrait ? (dir < 0 ? '◀' : '▶') : (dir < 0 ? '▲' : '▼');
        if (can) this.button(name, glyph, r, () => { this.start = target; this.render(); });
    }

    private button(id: string, label: string, r: StoryRect, tap: () => void): void {
        const b = mountUiButton(this.content, { id: `life.figure.${id}`, role: 'secondary', text: { literal: label } }, (event) => {
            if (event.type === 'press') tap();
        });
        b.place(r.x + r.w / 2, r.y + r.h / 2, r.w, r.h);
        this.buttons.push(b);
    }

    private panel(name: string, r: StoryRect): void {
        const n = newUiNode(name, this.content);
        placeBox(n, r.x, r.y, r.w, r.h);
        MaterialPlate.attach(n, { material: 'porcelain', kind: 'panel' });
    }

    private text(name: string, value: string, r: StoryRect, size: number, color: Color): Label {
        const lb = makeLabel(this.content, name, Math.round(size), color);
        lb.string = value;
        placeBox(lb.node, r.x, r.y, r.w, r.h);
        return lb;
    }

    /** square：取方形（直長的圖取上半，臉才不會被切掉） */
    private frameOf(tex: Texture2D, square = false): SpriteFrame {
        const frame = new SpriteFrame();
        frame.texture = tex;
        if (square && tex.width !== tex.height) {
            const s = Math.min(tex.width, tex.height);
            frame.rect = new Rect((tex.width - s) / 2, 0, s, s);
        }
        this.frames.push(frame);
        return frame;
    }

    /** 借圖綁在節點上：被新的一次、收起或銷毀蓋掉就不畫；載不到就留著占位 */
    private borrow(node: Node, path: string, paint: (tex: Texture2D) => void): void {
        if (!path) return;
        void borrowFrameInto(node, this.res, path, { preferTextureFallback: true })
            .then((frame) => { const tex = frame?.texture; if (tex && !this.dead && this.model) paint(tex as Texture2D); })
            .catch(() => undefined);
    }

    /** 先拿掉節點上的圖再放掉 frame，避免畫到已釋放的貼圖 */
    private clearContent(): void {
        for (const b of this.buttons) b.destroy();
        this.buttons = [];
        this.bg.getComponent(Sprite)!.spriteFrame = null;
        for (const child of Array.from(this.content.children)) { child.removeFromParent(); child.destroy(); }
        for (const frame of this.frames) frame.destroy();
        this.frames = [];
    }
}
