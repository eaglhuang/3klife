/**
 * LifeStreetBodyLayer — 大街全身小人層
 *
 *  - 每幀呼叫 sync()：位置、遠近大小、前後遮蓋、左右翻面都在這裡更新；走路輕微上下晃，站著輕微呼吸。
 *  - 節點依 id 重用；離開名單的人立刻移除並釋放貼圖。
 *  - 本層不接觸控、也不擋觸控：點與拖由場景的觸控處理呼叫 hitTest() 判斷，
 *    拖曳時把手指位置當 x、y 傳進來並帶 grabbed: true。
 *  - 全身圖預設面向右；facing 為 -1 時翻面。
 */
import { Color, Graphics, Node, resources, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import { newUiNode } from './LifeUiKit';
import { hitStreetBody, placeStreetBodies, streetBodyDrawOrder, type StreetBodyActor, type StreetBodyPlace, type StreetBodyView } from '../LifeStreetBodyModel';

export type { StreetBodyActor, StreetBodyView } from '../LifeStreetBodyModel';

const SHADOW = new Color(0, 0, 0, 95);
/** 影子先用固定大小畫一次，再縮放到身寬 */
const SHADOW_UNIT = 100;
/** 走路：一步幾秒、上下晃幅（身高的比例） */
const STEP_SEC = 0.36;
const STEP_LIFT = 0.025;
/** 站著呼吸：一個週期幾秒、身高伸縮幅度 */
const BREATH_SEC = 2.6;
const BREATH_SCALE = 0.015;
/** 排開的位移幾秒追上目標，避免停下來時瞬間跳開 */
const EASE_SEC = 0.25;
/** 手指點選的最小半寬（畫面高的比例） */
const TAP_MIN_HALF = 0.03;

interface Body {
    readonly root: Node;
    readonly shadow: Node;
    readonly figure: Node;
    readonly path: string;
    texture: Texture2D | null;
    frame: SpriteFrame | null;
    aspect: number;
    failed: boolean;
    /** 排開造成的位移（畫面上位置 − 傳入位置） */
    offX: number;
    offY: number;
    fresh: boolean;
    phase: number;
}

export class LifeStreetBodyLayer {
    private readonly root: Node;
    private readonly bodies = new Map<string, Body>();
    private places: StreetBodyPlace[] = [];
    private tapHalf = 0;
    private lastMs = 0;
    private order = '';

    constructor(parent: Node) {
        this.root = newUiNode('StreetBodies', parent);
    }

    /** 回傳由本層負責畫的 id（含貼圖還在載入的）；圖不存在或載入失敗的不在裡面，請改列頭像欄 */
    public sync(actors: readonly StreetBodyActor[], view: StreetBodyView): string[] {
        if (!this.root.isValid) return [];
        const now = Date.now();
        const dt = this.lastMs > 0 ? Math.min(0.1, Math.max(0, (now - this.lastMs) / 1000)) : 0;
        this.lastMs = now;
        this.tapHalf = view.h * TAP_MIN_HALF;

        const keep = new Set(actors.map((a) => a.id));
        for (const id of Array.from(this.bodies.keys())) if (!keep.has(id)) this.remove(id);

        const drawn = actors.filter((a) => a.path !== '' && !this.ensure(a).failed);
        const ease = Math.min(1, dt / EASE_SEC);
        const targets = new Map(placeStreetBodies(drawn, view).map((p) => [p.id, p]));
        const shown: StreetBodyPlace[] = [];
        for (const a of drawn) {
            const b = this.bodies.get(a.id)!;
            const t = targets.get(a.id)!;
            const k = b.fresh || a.grabbed ? 1 : ease;
            b.offX += (t.x - a.x - b.offX) * k;
            b.offY += (t.y - a.y - b.offY) * k;
            b.fresh = false;
            const x = a.x + b.offX;
            const y = a.y + b.offY;
            // 身高照實際畫出來的腳底位置算，移動中大小才會跟著連續變化
            const [p] = placeStreetBodies([{ ...a, x, y, grabbed: true }], view);
            this.draw(b, a, p, dt);
            if (b.texture) shown.push(p);
        }
        this.places = shown;
        this.sort();
        return drawn.map((a) => a.id);
    }

    public hitTest(x: number, y: number): string | null {
        return this.root.isValid && this.root.activeInHierarchy ? hitStreetBody(x, y, this.places, this.tapHalf) : null;
    }

    /** 頭頂高度（泡泡用）；沒畫出來的人回 null */
    public headY(id: string): number | null {
        const p = this.placeOf(id);
        return p ? p.y + p.h : null;
    }

    /** 畫面上實際的腳底位置與身高（排開後可能和傳入的不同） */
    public placeOf(id: string): StreetBodyPlace | null {
        return this.places.find((p) => p.id === id) ?? null;
    }

    public destroy(): void {
        for (const id of Array.from(this.bodies.keys())) this.remove(id);
        this.places = [];
        if (this.root.isValid) this.root.destroy();
    }

    /** 進店時由場景收起整層用 */
    public get contentNode(): Node { return this.root; }

    private ensure(a: StreetBodyActor): Body {
        const path = a.path.replace(/\/texture$/, '');
        const old = this.bodies.get(a.id);
        if (old && old.path === path) return old;
        if (old) this.remove(a.id);
        const root = newUiNode(`Body_${a.id}`, this.root);
        const shadow = newUiNode('Shadow', root);
        const g = shadow.addComponent(Graphics);
        g.fillColor = SHADOW;
        g.ellipse(0, 0, SHADOW_UNIT, SHADOW_UNIT * 0.25);
        g.fill();
        const figure = newUiNode('Figure', root);
        figure.getComponent(UITransform)!.setAnchorPoint(0.5, 0); // 腳底中央：翻面、呼吸時腳不會滑動
        const sprite = figure.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        root.active = false;
        const body: Body = {
            root, shadow, figure, path, texture: null, frame: null, aspect: 0.6, failed: false,
            offX: 0, offY: 0, fresh: true, phase: (this.bodies.size * 0.37) % 1,
        };
        this.bodies.set(a.id, body);
        this.order = '';
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            if (this.bodies.get(a.id) !== body || !root.isValid) return;
            if (err || !tex) { body.failed = true; return; }
            tex.addRef();
            const frame = new SpriteFrame();
            frame.texture = tex;
            body.texture = tex;
            body.frame = frame;
            body.aspect = tex.height > 0 ? tex.width / tex.height : 0.6;
            sprite.spriteFrame = frame;
        });
        return body;
    }

    private draw(b: Body, a: StreetBodyActor, p: StreetBodyPlace, dt: number): void {
        b.root.active = b.texture !== null;
        if (!b.texture) return;
        const w = p.h * b.aspect;
        b.root.setPosition(p.x, p.y, 0);
        b.figure.getComponent(UITransform)!.setContentSize(w, p.h);
        b.phase = (b.phase + dt / (a.walking ? STEP_SEC : BREATH_SEC)) % 1;
        const wave = Math.sin(b.phase * Math.PI * 2) * 0.5 + 0.5;
        b.figure.setPosition(0, a.walking ? wave * STEP_LIFT * p.h : 0, 0);
        b.figure.setScale(a.facing, a.walking ? 1 : 1 + wave * BREATH_SCALE, 1);
        // 拿長兵器的圖比較寬，影子只跟身體走
        const s = Math.min(w, p.h * 0.6) * 0.36 / SHADOW_UNIT;
        b.shadow.setScale(s, s, 1);
    }

    /** 前後順序有變才重排節點 */
    private sort(): void {
        const ids = streetBodyDrawOrder(this.places);
        const key = ids.join('|');
        if (key === this.order) return;
        this.order = key;
        const top = this.root.children.length - 1;
        for (const id of ids) this.bodies.get(id)!.root.setSiblingIndex(top); // 遠到近依序移到最上面
    }

    private remove(id: string): void {
        const b = this.bodies.get(id);
        if (!b) return;
        this.bodies.delete(id);
        this.order = '';
        if (b.root.isValid) b.root.destroy();
        b.frame?.destroy();
        b.texture?.decRef();
    }
}
