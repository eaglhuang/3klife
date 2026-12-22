/**
 * LifeCityQHeadLayer — 城市地圖上的 Q 頭小人（Cocos 畫面端）
 *
 * 行為全在 LifeCityQHeadModel；這裡只負責載頭像、依狀態擺位、把手勢轉成「戳／抓／放」。
 *  - 只有小人自己的節點收觸控，點空地或建築仍會傳到底下的分區按鈕。
 *  - 短按＝戳；按住 0.3 秒或拖動＝抓起。
 *  - 城市地圖換頁時會整層重建，貼圖在 onDestroy 歸還。
 */
import { _decorator, Color, Component, EventMouse, EventTouch, Graphics, input, Input, Label, Node, Rect, resources, Sprite, SpriteFrame, Texture2D, UITransform, Vec3 } from 'cc';
import dataJson from '../../../../resources/data/life-city-qheads.json';
import { LifeCityQHeadModel } from '../LifeCityQHeadModel';
import type { CityQHeadFile, CityQView } from '../LifeCityQHeadModel';
import { paintCityEmote } from './LifeCityEmoteArt';
import { makeLabel, newUiNode } from './LifeUiKit';

/** 頭像：box＝有畫到的範圍（左、上、寬、高，原圖像素）；h＝顯示高度是頭寬的幾倍 */
interface CastEntry { readonly id: string; readonly path: string; readonly box: readonly [number, number, number, number]; readonly h: number }
interface HeadNodes { root: Node; shadow: Node; img: Node; tall: number; emote: Node; bubble: Node; text: Label; shownEmote: string; shownLine: string; bubbleW: number }
export interface CityMapRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const LONG_PRESS_SEC = 0.3;
const DRAG_START = 0.4;
const C_BUBBLE = new Color(255, 250, 236, 245);
const C_LINE = new Color(96, 60, 34, 255);
const C_TEXT = new Color(62, 38, 24, 255);
const C_SHADOW = new Color(40, 24, 12, 95);

const { ccclass } = _decorator;

@ccclass('LifeCityQHeadLayer')
export class LifeCityQHeadLayer extends Component {
    private model!: LifeCityQHeadModel;
    private tr: (key: string, zh: string) => string = (_k, zh) => zh;
    private mapW = 1;
    private mapH = 1;
    private readonly heads = new Map<string, HeadNodes>();
    private readonly textures: Texture2D[] = [];
    private readonly frames: SpriteFrame[] = [];
    private press: { id: string; touch: number; x: number; y: number; sec: number; held: boolean } | null = null;
    private order = '';

    public static mount(parent: Node, map: CityMapRect, portrait: boolean, tr: (key: string, zh: string) => string): LifeCityQHeadLayer {
        const n = newUiNode('CityQHeads', parent);
        n.setPosition(map.x, map.y, 0);
        n.getComponent(UITransform)!.setContentSize(map.w, map.h);
        const layer = n.addComponent(LifeCityQHeadLayer);
        layer.init(map, portrait, tr);
        return layer;
    }

    private init(map: CityMapRect, portrait: boolean, tr: (key: string, zh: string) => string): void {
        this.tr = tr;
        this.mapW = map.w;
        this.mapH = map.h;
        const cast = (dataJson as unknown as { cast: CastEntry[] }).cast;
        const file = dataJson as unknown as CityQHeadFile;
        this.model = new LifeCityQHeadModel(file, portrait ? file.portrait : file.landscape, map.w, map.h, cast.map((c) => c.id));
        const crowd = newUiNode('Crowd', this.node);
        const over = newUiNode('Over', this.node); // 泡泡與表情永遠在所有人上面
        for (const c of cast) this.heads.set(c.id, this.buildHead(c, crowd, over));
        input.on(Input.EventType.TOUCH_START, this.onPointer, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onPointer, this);
        input.on(Input.EventType.MOUSE_MOVE, this.onPointer, this);
        this.draw();
    }

    protected update(dt: number): void {
        const p = this.press;
        if (p && !p.held) {
            p.sec += dt;
            if (p.sec >= LONG_PRESS_SEC) this.tryGrab();
        }
        this.model.update(dt);
        this.draw();
    }

    protected onDestroy(): void {
        input.off(Input.EventType.TOUCH_START, this.onPointer, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onPointer, this);
        input.off(Input.EventType.MOUSE_MOVE, this.onPointer, this);
        for (const h of this.heads.values()) {
            const sp = h.img?.isValid ? h.img.getComponent(Sprite) : null;
            if (sp) sp.spriteFrame = null; // 先拆掉再還貼圖，避免畫到已釋放的圖
        }
        for (const f of this.frames) f.destroy();
        for (const t of this.textures) t.decRef();
        this.frames.length = 0;
        this.textures.length = 0;
    }

    private buildHead(c: CastEntry, crowd: Node, over: Node): HeadNodes {
        const size = this.model.headSize;
        const tall = size * c.h;
        const wide = (tall * c.box[2]) / c.box[3];
        const root = newUiNode(`Q_${c.id}`, crowd);
        const ui = root.getComponent(UITransform)!;
        ui.setAnchorPoint(0.5, 0);
        ui.setContentSize(Math.max(wide, 56), Math.max(tall, 56)); // 手指最小好按範圍
        const shadow = newUiNode('Shadow', root);
        const sg = shadow.addComponent(Graphics);
        sg.fillColor = C_SHADOW;
        sg.ellipse(0, 0, size * 0.4, size * 0.12);
        sg.fill();
        const img = newUiNode('Img', root);
        const iu = img.getComponent(UITransform)!;
        iu.setAnchorPoint(0.5, 0);
        const sp = img.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        iu.setContentSize(wide, tall);
        const emote = newUiNode('Emote', over);
        emote.addComponent(Graphics);
        const bubble = newUiNode('Bubble', over);
        bubble.addComponent(Graphics);
        const text = makeLabel(bubble, 'Text', this.fontSize(), C_TEXT);
        bubble.active = false;
        this.loadHead(c, sp);
        root.on(Node.EventType.TOUCH_START, (e: EventTouch) => this.onStart(c.id, e));
        root.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => this.onMove(e));
        root.on(Node.EventType.TOUCH_END, (e: EventTouch) => this.onEnd(e, true));
        root.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => this.onEnd(e, false));
        return { root, shadow, img, tall, emote, bubble, text, shownEmote: '', shownLine: '', bubbleW: 0 };
    }

    private loadHead(c: CastEntry, sp: Sprite): void {
        resources.load(`${c.path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex) { console.warn(`[LifeCityQHeadLayer] 頭像載入失敗：${c.path}`); return; }
            tex.addRef();
            if (!this.isValid || !sp.isValid) { tex.decRef(); return; }
            this.textures.push(tex);
            const f = new SpriteFrame();
            f.texture = tex;
            f.rect = new Rect(c.box[0], c.box[1], c.box[2], c.box[3]);
            this.frames.push(f);
            sp.spriteFrame = f;
        });
    }

    private fontSize(): number { return Math.max(17, Math.round(this.model.headSize * 0.36)); }

    private toLocal(e: EventTouch | EventMouse): { x: number; y: number } {
        const p = e.getUILocation();
        const v = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
        return { x: v.x, y: v.y };
    }

    /** 記住手指在哪（生氣時追手指）；抓著人時只聽抓人的那根手指 */
    private onPointer(e: EventTouch | EventMouse): void {
        if (this.press) return;
        const p = this.toLocal(e);
        this.model.movePointer(p.x, p.y);
    }

    private onStart(id: string, e: EventTouch): void {
        e.propagationStopped = true;
        if (this.press) return;
        const p = this.toLocal(e);
        this.model.movePointer(p.x, p.y);
        this.press = { id, touch: e.getID() ?? 0, x: p.x, y: p.y, sec: 0, held: false };
    }

    private onMove(e: EventTouch): void {
        e.propagationStopped = true;
        const s = this.press;
        if (!s || s.touch !== (e.getID() ?? 0)) return;
        const p = this.toLocal(e);
        this.model.movePointer(p.x, p.y);
        if (!s.held && Math.hypot(p.x - s.x, p.y - s.y) > this.model.headSize * DRAG_START) this.tryGrab();
    }

    private onEnd(e: EventTouch, tap: boolean): void {
        e.propagationStopped = true;
        const s = this.press;
        if (!s || s.touch !== (e.getID() ?? 0)) return;
        this.press = null;
        if (s.held) this.model.drop(s.id);
        else if (tap) this.model.poke(s.id);
    }

    private tryGrab(): void {
        const s = this.press;
        if (s && this.model.grab(s.id)) s.held = true;
    }

    private draw(): void {
        const views = this.model.views();
        const order = views.map((v) => v.id).join();
        const reorder = order !== this.order;
        this.order = order;
        views.forEach((v, i) => {
            const h = this.heads.get(v.id)!;
            if (reorder) h.root.setSiblingIndex(i);
            this.drawHead(h, v);
        });
        this.placeBubbles(views);
    }

    private drawHead(h: HeadNodes, v: CityQView): void {
        const size = this.model.headSize;
        if (h.root.active !== v.visible) h.root.active = v.visible;
        h.root.setPosition(v.x, v.y, 0);
        const lift = Math.min(1, v.hop / size);
        h.shadow.setScale(1 - lift * 0.35, 1 - lift * 0.35, 1);
        h.shadow.active = v.state !== 'held';
        h.img.setPosition(0, v.hop, 0);
        h.img.setScale(v.dir * (2 - v.squash), v.squash, 1); // 頭像原圖朝右
        h.img.angle = v.rot;

        const top = v.y + v.hop + h.tall;
        const r = Math.max(11, size * 0.27);
        const emote = v.visible ? v.emote ?? '' : '';
        if (emote !== h.shownEmote) {
            h.shownEmote = emote;
            paintCityEmote(h.emote.getComponent(Graphics)!, v.emote, r);
            h.emote.active = emote !== '';
        }
        if (emote) h.emote.setPosition(v.x + size * 0.5, top - r * 0.3, 0);
        const line = v.visible && v.line ? this.tr(v.line.key, v.line.zh) : '';
        if (line !== h.shownLine) {
            h.shownLine = line;
            h.bubble.active = line !== '';
            if (line) this.paintBubble(h, line);
        }
    }

    /** 泡泡從低到高排，會互相蓋住的就往上疊 */
    private placeBubbles(views: readonly CityQView[]): void {
        const bh = this.fontSize() * 1.7;
        const gap = bh * 0.12;
        const wants = views.filter((v) => this.heads.get(v.id)!.shownLine !== '').map((v) => {
            const h = this.heads.get(v.id)!;
            const x = Math.max(h.bubbleW / 2, Math.min(this.mapW - h.bubbleW / 2, v.x));
            return { h, x, y: v.y + h.tall + this.model.headSize * 0.35 }; // 不跟著彈跳，字才好讀
        }).sort((a, b) => a.y - b.y);
        wants.forEach((b, i) => {
            for (const o of wants.slice(0, i)) {
                if (Math.abs(b.x - o.x) < (b.h.bubbleW + o.h.bubbleW) / 2 && b.y < o.y + bh + gap) b.y = o.y + bh + gap;
            }
            b.h.bubble.setPosition(b.x, Math.min(this.mapH - bh, b.y), 0);
        });
    }

    private paintBubble(h: HeadNodes, line: string): void {
        const fs = this.fontSize();
        let units = 0;
        for (const ch of line) units += ch.charCodeAt(0) < 0x2e80 ? 0.56 : 1;
        const w = Math.min(this.mapW * 0.9, units * fs + fs * 1.2);
        const bh = fs * 1.7;
        h.bubbleW = w;
        const g = h.bubble.getComponent(Graphics)!;
        g.clear();
        g.fillColor = C_BUBBLE;
        g.strokeColor = C_LINE;
        g.lineWidth = 2;
        g.roundRect(-w / 2, 0, w, bh, bh * 0.4);
        g.fill();
        g.roundRect(-w / 2, 0, w, bh, bh * 0.4);
        g.stroke();
        h.text.string = line;
        h.text.node.setPosition(-w / 2 + 6, 0, 0);
        h.text.node.getComponent(UITransform)!.setContentSize(w - 12, bh);
    }
}
