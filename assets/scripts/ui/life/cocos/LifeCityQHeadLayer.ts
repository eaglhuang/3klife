/**
 * LifeCityQHeadLayer — 城市分區地圖上的 Q 頭小人（Cocos 畫面端）
 *
 * 行為全在 LifeCityQHeadModel；這裡只負責載頭像、依狀態擺位、把手勢轉成「戳／抓／放」。
 *  - 只有小人自己的節點收觸控，點空地或建築仍會傳到底下的地圖（拖曳、進店）。
 *  - signs 節點夾在小人與泡泡之間：店名掛在這裡，就不會被小人蓋住。
 *  - 短按＝戳；按住 0.3 秒或拖動＝抓起。
 *  - 兩位宿敵鬥嘴時，兩人中間出現「勸和」鈕。
 *  - 換頁時會整層重建，貼圖在 onDestroy 歸還。
 */
import { _decorator, Component, EventMouse, EventTouch, Graphics, input, Input, Label, Node, Rect, resources, Sprite, SpriteFrame, Texture2D, UITransform, Vec3 } from 'cc';
import dataJson from '../../../../resources/data/life-city-qheads.json';
import { DAILY_ACT_THOUGHTS, dailyActOf, planDailyActs } from '../LifeDailyActs';
import type { DailyActAssignment } from '../LifeDailyActs';
import type { LifeSlot } from '../../../core/life/types';
import { LifeDailyActIcons } from './LifeDailyActIcons';
import { LifeCityQHeadModel, cityFillerOrder } from '../LifeCityQHeadModel';
import type { CityLine, CityQHeadFile, CityQView, CityRoads } from '../LifeCityQHeadModel';
import { paintCityEmote } from './LifeCityEmoteArt';
import { faceCropOf } from '../LifeActorHead';
import { lifeColor } from './LifeLayerUi';
import { makeLabel, newUiNode } from './LifeUiKit';

/** 頭像：box＝有畫到的範圍（左、上、寬、高，原圖像素）；h＝顯示高度的加權，帽飾高的人大一點、會冒出圓框 */
export interface CastEntry { readonly id: string; readonly path: string; readonly box?: readonly [number, number, number, number]; readonly h: number; readonly female: boolean; readonly name: CityLine }
interface HeadNodes { root: Node; shadow: Node; token: Node; img: Node; tall: number; emote: Node; bubble: Node; text: Label; shownEmote: string; shownLine: string; bubbleW: number }
export interface CityMapRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** 第二層（區）用的設定：大頭、指定先上街的人、點人回呼、日常小事件 */
export interface CityQHeadOptions {
    readonly sizeScale?: number;
    /** 一定上街的人（真的在這一區的武將） */
    readonly people?: readonly CastEntry[];
    /** 人在別處的武將（realId，底線或連字號皆可），不拿來湊熱鬧 */
    readonly elsewhere?: readonly string[];
    /** 補位人選的種子（季｜時段｜區） */
    readonly fillSeed?: string;
    readonly onTap?: (id: string) => void;
    /** 給了才演日常小事件（LifeDailyActs） */
    readonly slot?: LifeSlot;
    /** 大頭一直彈跳（第二層） */
    readonly bounce?: boolean;
}

/** 本地平民：沒有全身圖，平常不抽；名人不夠補位時才用他們的頭像補上 */
const CIVILIANS = ['drunkard', 'scholar', 'blacksmith'];
const ACT_TICK_SEC = 1.5;
const norm = (id: string): string => id.replace(/_/g, '-');

const LONG_PRESS_SEC = 0.3;
const DRAG_START = 0.4;
const C_BUBBLE = lifeColor('lifeWhite', 245);
const C_LINE = lifeColor('lifeTeal');
const C_TEXT = lifeColor('lifeInk');
const C_DISC = lifeColor('lifeWhite');
const C_RING_M = lifeColor('lifeTeal');
const C_RING_F = lifeColor('lifeCoral');
const C_NAME_BG = lifeColor('lifeTealDeep', 220);
const C_NAME = lifeColor('lifeWhite');
const C_CALM = lifeColor('lifeTealDeep');
const C_SHADOW = lifeColor('lifeInk', 70);

const { ccclass } = _decorator;

/** 街上路人裡的某一位（名字、頭像），給狀態卡用 */
export function qheadCast(id: string): CastEntry | null {
    return (dataJson as unknown as { cast: CastEntry[] }).cast.find((c) => c.id === id) ?? null;
}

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
    private signNode!: Node;
    private calm!: Node;
    private calmId = '';
    private beat = 0;
    private opts: CityQHeadOptions = {};
    private acts: DailyActAssignment[] = [];
    private actNow = 0;
    private actAcc = 0;
    private readonly actIcons = new LifeDailyActIcons();

    public static mount(parent: Node, map: CityMapRect, roads: CityRoads, tr: (key: string, zh: string) => string, opts: CityQHeadOptions = {}): LifeCityQHeadLayer {
        const n = newUiNode('CityQHeads', parent);
        n.setPosition(map.x, map.y, 0);
        n.getComponent(UITransform)!.setContentSize(map.w, map.h);
        const layer = n.addComponent(LifeCityQHeadLayer);
        layer.opts = opts;
        layer.init(map, roads, tr);
        return layer;
    }

    /** 店名牌掛這裡：蓋在小人上面、泡泡下面 */
    public get signs(): Node { return this.signNode; }

    /** 剛戳過小人，先別進店 */
    public get justPoked(): boolean { return this.model.justPoked; }

    /** 點在誰身上或旁邊（這一層的座標） */
    public headNear(x: number, y: number, minReach: number): string | null { return this.model.headNear(x, y, minReach); }

    public poke(id: string): void { this.model.poke(id); }

    /** 短按：戳一下，再通知宿主 */
    public tap(id: string): void {
        this.model.poke(id);
        this.opts?.onTap?.(id);
    }

    public stand(id: string, sec: number): void { this.model.stand(id, sec); }

    /** 這顆頭目前的節點、腳底位置（這一層的座標）與高度 */
    public headOf(id: string): { root: Node; x: number; y: number; tall: number } | null {
        const h = this.heads.get(id);
        return h ? { root: h.root, x: h.root.position.x, y: h.root.position.y, tall: h.tall } : null;
    }

    private init(map: CityMapRect, roads: CityRoads, tr: (key: string, zh: string) => string): void {
        this.tr = tr;
        this.mapW = map.w;
        this.mapH = map.h;
        const file = dataJson as unknown as CityQHeadFile;
        const all = (dataJson as unknown as { cast: CastEntry[] }).cast;
        // 補幾位上街，太多人會擠；同一季同一時段同一區是同一批人
        const mine = this.opts.people ?? [];
        const taken = mine.map((c) => norm(c.id)).concat((this.opts.elsewhere ?? []).map(norm));
        const pool = all.filter((c) => CIVILIANS.indexOf(c.id) < 0 && taken.indexOf(norm(c.id)) < 0);
        const extra = cityFillerOrder(pool, this.opts.fillSeed ?? '');
        const locals = all.filter((c) => CIVILIANS.indexOf(c.id) >= 0 && taken.indexOf(norm(c.id)) < 0);
        const cast = mine.concat(extra, locals).slice(0, roads.count);
        this.model = new LifeCityQHeadModel(file, roads, map.w, map.h, cast.map((c) => c.id));
        const crowd = newUiNode('Crowd', this.node);
        this.signNode = newUiNode('Signs', this.node);
        const over = newUiNode('Over', this.node); // 泡泡與表情永遠在所有人上面
        for (const c of cast) this.heads.set(c.id, this.buildHead(c, crowd, over));
        this.buildCalm();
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
        this.beat += dt;
        this.draw();
        this.stepActs(dt);
    }

    /** 日常小事件：吃東西、買東西、下棋……頭旁掛念頭小圖與手上的東西 */
    private stepActs(dt: number): void {
        const slot = this.opts?.slot;
        if (slot === undefined) return;
        this.actNow += dt;
        this.actAcc += dt;
        if (this.actAcc >= ACT_TICK_SEC) {
            this.actAcc = 0;
            this.acts = planDailyActs({ people: Array.from(this.heads.keys()).map((id) => ({ id })), prev: this.acts, now: this.actNow, slot, affinity: () => 0, rng: Math.random });
        }
        const size = this.model.headSize;
        for (const [id, h] of Array.from(this.heads.entries())) {
            const busy = !h.root.active || h.shownEmote !== '' || h.shownLine !== '';
            const act = busy ? null : dailyActOf(this.acts, id, this.actNow);
            this.actIcons.sync(id, h.root, act?.holdIcon ?? null, size * 0.5, size * 0.25, size * 0.45);
            this.actIcons.syncThought(id, h.root, act ? DAILY_ACT_THOUGHTS[act.act] : null, -size * 0.45, h.tall + size * 0.15, size * 0.2);
        }
    }

    protected onDestroy(): void {
        input.off(Input.EventType.TOUCH_START, this.onPointer, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onPointer, this);
        input.off(Input.EventType.MOUSE_MOVE, this.onPointer, this);
        for (const h of Array.from(this.heads.values())) {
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
        const faceH = size * 0.85 * c.h;
        const faceW = c.box ? (faceH * c.box[2]) / c.box[3] : faceH;
        const tall = Math.max(size, faceH + size * 0.04);
        const root = newUiNode(`Q_${c.id}`, crowd);
        const ui = root.getComponent(UITransform)!;
        ui.setAnchorPoint(0.5, 0);
        ui.setContentSize(Math.max(size, 56), Math.max(tall, 56)); // 手指最小好按範圍
        const shadow = newUiNode('Shadow', root);
        const sg = shadow.addComponent(Graphics);
        sg.fillColor = C_SHADOW;
        sg.ellipse(0, 0, size * 0.4, size * 0.12);
        sg.fill();
        // 名牌在腳下；圓框與頭像一起彈跳、搖擺
        this.buildName(root, this.tr(c.name.key, c.name.zh));
        const token = newUiNode('Token', root);
        const tg = token.addComponent(Graphics);
        tg.fillColor = C_DISC;
        tg.circle(0, size / 2, size / 2);
        tg.fill();
        tg.strokeColor = c.female ? C_RING_F : C_RING_M;
        tg.lineWidth = Math.max(3, size * 0.06);
        tg.circle(0, size / 2, size / 2);
        tg.stroke();
        const img = newUiNode('Img', token);
        img.setPosition(0, size * 0.04, 0);
        const iu = img.getComponent(UITransform)!;
        iu.setAnchorPoint(0.5, 0);
        const sp = img.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        iu.setContentSize(faceW, faceH);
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
        return { root, shadow, token, img, tall, emote, bubble, text, shownEmote: '', shownLine: '', bubbleW: 0 };
    }

    /** 勸和鈕：鴿綠底、大顆好按；同時有多對鬥嘴時先給第一對 */
    private buildCalm(): void {
        const fs = Math.max(20, Math.round(this.model.headSize * 0.4));
        const text = this.tr('life.cityq.mediate.button', '勸和');
        const w = Math.max(3, text.length) * fs * 1.2;
        const h = fs * 1.9;
        this.calm = newUiNode('Calm', this.node);
        const ui = this.calm.getComponent(UITransform)!;
        ui.setAnchorPoint(0.5, 0);
        ui.setContentSize(w, h);
        const g = this.calm.addComponent(Graphics);
        g.fillColor = C_CALM;
        g.strokeColor = C_BUBBLE;
        g.lineWidth = 3;
        g.roundRect(-w / 2, 0, w, h, h * 0.35);
        g.fill();
        g.stroke();
        const lb = makeLabel(this.calm, 'Text', fs, C_NAME);
        lb.string = text;
        lb.node.setPosition(-w / 2, 0, 0);
        lb.node.getComponent(UITransform)!.setContentSize(w, h);
        this.calm.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        this.calm.on(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.model.mediate(this.calmId); });
        this.calm.active = false;
    }

    private placeCalm(views: readonly CityQView[]): void {
        const a = views.find((v) => v.quarrel !== null);
        const b = a ? views.find((v) => v.id === a.quarrel) : undefined;
        this.calm.active = !!(a && b);
        if (!a || !b) return;
        this.calmId = a.id;
        const size = this.model.headSize;
        this.calm.setPosition((a.x + b.x) / 2, Math.max(0, Math.min(a.y, b.y) - size * 1.25), 0); // 名牌下面
    }

    private buildName(root: Node, name: string): void {
        const fs = Math.max(14, Math.round(this.model.headSize * 0.27));
        const w = name.length * fs + fs * 0.8;
        const h = fs * 1.35;
        const tag = newUiNode('Name', root);
        tag.setPosition(0, -h - 2, 0);
        const g = tag.addComponent(Graphics);
        g.fillColor = C_NAME_BG;
        g.roundRect(-w / 2, 0, w, h, 4);
        g.fill();
        const lb = makeLabel(tag, 'Text', fs, C_NAME);
        lb.string = name;
        lb.node.setPosition(-w / 2, 0, 0);
        lb.node.getComponent(UITransform)!.setContentSize(w, h);
    }

    private loadHead(c: CastEntry, sp: Sprite): void {
        resources.load(`${c.path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex) { console.warn(`[LifeCityQHeadLayer] 頭像載入失敗：${c.path}`); return; }
            tex.addRef();
            if (!this.isValid || !sp.isValid) { tex.decRef(); return; }
            this.textures.push(tex);
            const f = new SpriteFrame();
            f.texture = tex;
            const face = c.box ? null : faceCropOf(c.path, tex.width, tex.height); // 全身 Q 版圖只取臉
            if (c.box) f.rect = new Rect(c.box[0], c.box[1], c.box[2], c.box[3]);
            else if (face) f.rect = new Rect(face.x, face.y, face.size, face.size);
            else sp.node.getComponent(UITransform)!.setContentSize(sp.node.getComponent(UITransform)!.height * tex.width / Math.max(1, tex.height), sp.node.getComponent(UITransform)!.height);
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
        else if (tap) this.tap(s.id);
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
        this.placeCalm(views);
    }

    private drawHead(h: HeadNodes, v: CityQView): void {
        const size = this.model.headSize;
        if (h.root.active !== v.visible) h.root.active = v.visible;
        h.root.setPosition(v.x, v.y, 0);
        // 第二層：站著也彈；各人錯開節拍
        const calm = v.state === 'walk' || v.state === 'idle' || v.state === 'talk';
        const hop = this.opts?.bounce && calm ? Math.max(v.hop, Math.abs(Math.sin(this.beat * 4.5 + v.id.length * 1.3)) * size * 0.2) : v.hop;
        const lift = Math.min(1, hop / size);
        h.shadow.setScale(1 - lift * 0.35, 1 - lift * 0.35, 1);
        h.shadow.active = v.state !== 'held';
        h.token.setPosition(0, hop, 0);
        h.token.setScale(2 - v.squash, v.squash, 1);
        h.token.angle = v.rot;
        h.img.setScale(v.dir, 1, 1); // 頭像原圖朝右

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
