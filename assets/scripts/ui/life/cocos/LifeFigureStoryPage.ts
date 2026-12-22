/**
 * LifeFigureStoryPage — 生活圈「劇情模式」畫面（資料與排版見 LifeFigureStoryView）
 *
 *  - 店景鋪滿變暗；照片取方形、不拉長；沒有大頭照的人顯示名字第一個字，不出現問號。
 *  - show 可重複呼叫（換人、換話、轉直橫），貼圖自己借（addRef）自己還（decRef），不再用到的才還。
 *  - 整頁吃掉點擊，不會點到底下的店景。
 * Unity 對照：一個 code-first 的全螢幕 Panel，資料一變就重建內容節點。
 */
import { Color, Graphics, Label, Node, Rect, resources, Sprite, SpriteFrame, Texture2D, UITransform, view } from 'cc';
import { figureStoryLayout, storyAvatarPath, storyCastStart, type FigureStoryModel, type StoryRect } from '../LifeFigureStoryView';
import { makeBox, makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';

const BACK = new Color(24, 17, 13, 255);
const DIM = new Color(12, 8, 6, 150);
const BAR = new Color(58, 36, 24, 240);
const GOLD = new Color(212, 170, 92, 255);
const SPEAKER = new Color(255, 222, 130, 255);
const DIALOG = new Color(36, 23, 16, 245);
const TAG = new Color(112, 58, 30, 255);
const BTN = new Color(152, 88, 38, 255);
const BTN_LEAVE = new Color(88, 60, 42, 255);
const FACE_BG = new Color(226, 200, 132, 255);
const INITIAL = new Color(90, 56, 26, 255);
const NAME_BG = new Color(24, 15, 10, 235);
const TEXT = new Color(255, 244, 214, 255);
const TITLE = new Color(255, 222, 150, 255);
const WHITE = new Color(255, 255, 255, 255);

export interface FigureStoryHandlers { action(id: string): void; pick(castId: string): void }
export interface FigureStorySize { readonly w: number; readonly h: number }

export class LifeFigureStoryPage {
    private readonly root: Node;
    private readonly back: Node;
    private readonly bg: Node;
    private readonly dim: Node;
    private readonly content: Node;
    private readonly textures = new Map<string, Texture2D>();
    private readonly loading = new Set<string>();
    private readonly painters = new Map<string, ((tex: Texture2D) => void)[]>();
    private frames: SpriteFrame[] = [];
    private model: FigureStoryModel | null = null;
    private on: FigureStoryHandlers | null = null;
    private size: FigureStorySize = { w: 1920, h: 1080 };
    private start = 0;
    private dead = false;

    public constructor(private readonly parent: Node) {
        this.root = newUiNode('LifeFigureStoryPage', parent);
        this.back = makeBox(this.root, 'Back', BACK);
        for (const type of [Node.EventType.TOUCH_START, Node.EventType.TOUCH_MOVE, Node.EventType.TOUCH_END]) this.back.on(type, () => undefined);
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
        this.releaseExcept(new Set());
    }

    public destroy(): void {
        if (this.dead) return;
        this.hide();
        this.dead = true;
        if (this.root.isValid) this.root.destroy();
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

        const wanted = new Set<string>();
        const bgPath = m.bgPath.replace(/\/(texture|spriteFrame)$/, '');
        this.bg.active = false;
        this.want(wanted, bgPath, (tex) => {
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
            const cell = this.round(`Cast_${who.id}`, slot.face, slot.speaker ? SPEAKER : GOLD);
            const inner = slot.face.w - edge * 2;
            placeBox(makeBox(cell, 'FaceBg', FACE_BG), edge, edge, inner, inner);
            const initial = makeLabel(cell, 'Initial', Math.round(inner * 0.5), INITIAL);
            initial.string = who.name.slice(0, 1);
            placeBox(initial.node, edge, edge, inner, inner);
            const path = storyAvatarPath(who.avatarPath);
            if (path) this.want(wanted, path, (tex) => {
                const face = makeBox(cell, 'Face', WHITE, this.frameOf(tex, true));
                placeBox(face, edge, edge, inner, inner);
                initial.node.active = false;
            });
            placeBox(makeBox(this.content, 'NameBg', NAME_BG), slot.name.x, slot.name.y, slot.name.w, slot.name.h);
            this.text('Name', who.name, slot.name, slot.name.h * 0.78, slot.speaker ? SPEAKER : TEXT);
            onTapButton(cell, () => this.on?.pick(who.id));
        }
        if (lay.prev) this.arrow('Prev', lay.prev, -1);
        if (lay.next) this.arrow('Next', lay.next, 1);

        this.framed('Dialog', lay.dialog, DIALOG);
        this.framed('NameTag', lay.nameTag, TAG);
        this.text('SpeakerName', m.speakerName, lay.nameTag, lay.nameTag.h * 0.58, TEXT);
        const line = this.text('Line', m.line, lay.line, lay.lineFont, TEXT);
        line.enableWrapText = true;

        lay.buttons.forEach((r, i) => {
            const act = m.actions[i];
            const node = this.framed(`Action_${act.id}`, r, act.id === 'leave' ? BTN_LEAVE : BTN);
            this.text('ActionLabel', act.label, { x: r.x + r.h * 0.15, y: r.y, w: r.w - r.h * 0.3, h: r.h }, r.h * 0.36, TEXT);
            onTapButton(node, () => this.on?.action(act.id));
        });

        this.releaseExcept(wanted);
        for (const path of wanted) this.load(path);
    }

    private arrow(name: string, r: StoryRect, dir: -1 | 1): void {
        const count = this.model!.cast.length;
        const target = storyCastStart(count, this.start + dir);
        const can = target !== this.start;
        const node = this.round(name, r, new Color(48, 34, 24, can ? 235 : 90));
        const portrait = this.size.h > this.size.w;
        this.text(`${name}Text`, portrait ? (dir < 0 ? '◀' : '▶') : (dir < 0 ? '▲' : '▼'), r, Math.min(r.w, r.h) * 0.6, TEXT);
        onTapButton(node, () => { if (can) { this.start = target; this.render(); } });
    }

    /** 金邊圓角方塊；回傳外框節點（可掛點擊） */
    private framed(name: string, r: StoryRect, fill: Color): Node {
        const node = this.round(name, r, GOLD);
        const t = Math.max(2, Math.min(this.size.w, this.size.h) * 0.003);
        this.round(`${name}Fill`, { x: r.x + t, y: r.y + t, w: r.w - t * 2, h: r.h - t * 2 }, fill);
        return node;
    }

    private round(name: string, r: StoryRect, fill: Color): Node {
        const n = newUiNode(name, this.content);
        placeBox(n, r.x, r.y, r.w, r.h);
        const g = n.addComponent(Graphics);
        g.fillColor = fill;
        g.roundRect(0, 0, r.w, r.h, Math.min(r.w, r.h, Math.min(this.size.w, this.size.h) * 0.08) * 0.2);
        g.fill();
        return n;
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

    private want(wanted: Set<string>, path: string, paint: (tex: Texture2D) => void): void {
        if (!path) return;
        wanted.add(path);
        this.painters.set(path, [...(this.painters.get(path) ?? []), paint]);
    }

    private load(path: string): void {
        const have = this.textures.get(path);
        if (have) { this.paint(path, have); return; }
        if (this.loading.has(path)) return;
        this.loading.add(path);
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            this.loading.delete(path);
            // 載完時已換人、收起或銷毀：不借；載不到就留著占位
            if (err || !tex || this.dead || !this.painters.has(path)) return;
            tex.addRef();
            this.textures.set(path, tex);
            this.paint(path, tex);
        });
    }

    private paint(path: string, tex: Texture2D): void {
        for (const paint of this.painters.get(path) ?? []) paint(tex);
    }

    /** 先拿掉節點上的圖再放掉 frame，避免畫到已釋放的貼圖 */
    private clearContent(): void {
        this.painters.clear();
        this.bg.getComponent(Sprite)!.spriteFrame = null;
        for (const child of [...this.content.children]) { child.removeFromParent(); child.destroy(); }
        for (const frame of this.frames) frame.destroy();
        this.frames = [];
    }

    private releaseExcept(keep: ReadonlySet<string>): void {
        for (const [path, tex] of [...this.textures.entries()]) {
            if (keep.has(path)) continue;
            this.textures.delete(path);
            tex.decRef();
        }
    }
}
