/**
 * LifeVenueFigureLayer.ts — 店內全身小人層（PROG-2-12532）
 *
 *  - 進店（非大街）時，在場景底圖上依站位放武將的 Q 版全身圖：近大遠小、近的蓋住遠的（站位與縮放見 LifeVenueSlots）。
 *  - 沒有 Q 版圖的人不畫（呼叫端沿用現況小圓點頭像），所以缺圖不會壞畫面。
 *  - 點小人回呼 onTap(id)；觸控要 TOUCH_START 與 TOUCH_END 都接，否則點擊會穿到底下的場景。
 *  - 每人一組節點：腳下影子＋身體（輕微呼吸，腳底不動）；泡泡另放最上層，不會被近處的人蓋住。
 *  - 店裡有設泡泡（life-venue-slots.json 的 bubbles）時，由實際畫出的人中最遠的那位（y 最小）隔幾秒冒一次；say() 可讓指定的人說話。
 *  - 圖載入後水平夾在可見畫面內（左右各留 3%），影子與泡泡跟著新位置。
 *  - 節點每次 show 重建，hide 時釋放貼圖引用；show 以 token 擋掉過時的非同步載入。
 */
import { Color, Graphics, Node, resources, Sprite, SpriteFrame, Texture2D, Tween, tween, Vec3 } from 'cc';
import { loadWalkSheetTexture, WalkSheetView } from '../../../shared/presentation/anim/cocos/WalkSheetView';
import type { WalkSheetConfig } from '../../../shared/presentation/anim/WalkSheetModel';
import { fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import bodyScaleJson from '../../../../resources/data/life-chibi-body-scale.json';
import { chibiBodyFit, type ChibiBodyFile } from '../LifeChibiBodyScale';
import { placeVenueFigures, venueFigureClampLeft, type VenueArtRect, type VenueSlotsFile } from '../LifeVenueSlots';

/** 呼吸：半個週期的秒數與身高伸縮幅度 */
const BREATH_HALF_SEC = 1.3;
const BREATH_SCALE = 1.018;
/** 店內泡泡：出現秒數與間隔秒數 */
const BUBBLE_SEC = 2.2;
const BUBBLE_GAP_SEC = 3.5;
const SHADOW = new Color(0, 0, 0, 95);
const BUBBLE_FILL = hexToColor('FFF8E7');
const BUBBLE_EDGE = hexToColor('C8B48A');
const BUBBLE_TEXT = hexToColor('3A2E1F');

export interface VenueFigureEntry {
    /** 場景內角色 id（點擊回呼用） */
    readonly id: string;
    /** Q 版全身圖 resources 路徑（不含副檔名）；呼叫端已確認存在 */
    readonly path: string;
    /** 同一人用於排序的穩定鍵（真實武將 id） */
    readonly sortKey: string;
    /** 走路格圖設定（有＝站著的待機格圖，載入失敗就退回上面的全身圖）；沒有就只畫全身圖 */
    readonly walk?: WalkSheetConfig | null;
}

export interface VenueFigureRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number; /** 可見畫面寬（venueArtRect 會給）；直式要有它才用直式站位 */ readonly viewW?: number }

/** 已載入的小人：頭頂位置（泡泡用） */
interface ShownFigure { readonly cx: number; readonly headY: number; readonly unit: number }

export class LifeVenueFigureLayer {
    private readonly root: Node;
    private token = 0;
    private textures: Texture2D[] = [];
    private readonly bodies: Node[] = [];
    /** 走路格圖（待機）：每人一個，hide 時銷毀；貼圖由 WalkSheetView 的快取管，不在這裡釋放 */
    private walkViews: WalkSheetView[] = [];
    private readonly figures = new Map<string, ShownFigure>();
    private bubbleRoot: Node | null = null;
    private bubble: Node | null = null;
    private viewHalfW = 0;

    constructor(parent: Node) {
        this.root = newUiNode('VenueFigures', parent);
        this.root.active = false;
    }

    /** 回傳實際會畫的角色 id（呼叫端據此隱藏它們原本的小圓點頭像） */
    public show(venueId: string, entries: readonly VenueFigureEntry[], rect: VenueFigureRect, portrait: boolean, slots: VenueSlotsFile, onTap: (id: string) => void, tr?: (key: string, zh: string) => string): string[] {
        this.hide();
        if (entries.length === 0) return [];
        const bySortKey = new Map(entries.map((e) => [e.sortKey, e]));
        const placed = placeVenueFigures(slots, venueId, entries.map((e) => e.sortKey), portrait, rect.viewW ? rect as VenueArtRect : undefined);
        if (placed.length === 0) return [];
        const token = ++this.token;
        this.root.active = true;
        const viewW = rect.viewW ?? rect.w;
        this.viewHalfW = viewW / 2;
        const bubble = slots.bubbles?.[venueId];
        // placed 依 y 由小到大，第一位就是實際畫出的人中最遠的那位（只有一人就是他）
        const speaker = bySortKey.get(placed[0].id)?.id;
        // 先建：貼圖已快取時載入回呼可能立刻執行；下面每人依序插到它前面，所以泡泡永遠在最上層
        this.bubbleRoot = newUiNode('Bubbles', this.root);
        const shown: string[] = [];
        for (const p of placed) {
            const e = bySortKey.get(p.id);
            if (!e) continue;
            shown.push(e.id);
            const fit = chibiBodyFit(bodyScaleJson as unknown as ChibiBodyFile, e.path); // 帶長兵器、高翎的人補回身高
            const fh = p.heightFrac * rect.h * fit.scale;
            const group = newUiNode(`Fig_${e.id}`, this.root);
            group.active = false;
            const shadow = newUiNode('Shadow', group);
            const node = makeBox(group, 'Body', new Color(255, 255, 255, 255));
            const cx = rect.x + p.x * rect.w;
            const footY = rect.y + (1 - p.y) * rect.h;
            group.setSiblingIndex(p.order);
            node.on(Node.EventType.TOUCH_START, () => undefined);
            node.on(Node.EventType.TOUCH_END, () => onTap(e.id));
            const loadFull = (): void => {
                resources.load(`${e.path}/texture`, Texture2D, (err, tex) => {
                    if (err || !tex || token !== this.token || !node.isValid) return;
                    tex.addRef();
                    this.textures.push(tex);
                    const f = new SpriteFrame();
                    f.texture = tex;
                    node.getComponent(Sprite)!.spriteFrame = f;
                    const aspect = tex.width > 0 && tex.height > 0 ? tex.width / tex.height : 0.5;
                    const fw = fh * aspect;
                    // 腳底與身體中線對齊站位點（節點原點在左下，所以只伸縮高度時腳不會動）；整張圖（含兵器）水平夾在可見畫面內
                    const left = venueFigureClampLeft(cx - fw * fit.centerX, fw, viewW);
                    const figX = left + fw * fit.centerX;
                    placeBox(node, left, footY - fh * fit.footDrop, fw, fh);
                    shadow.setPosition(figX, footY, 0);
                    const shadowR = p.heightFrac * rect.h * 0.2; // 依身高，不依圖寬：長兵器不會把影子撐大
                    const g = shadow.addComponent(Graphics);
                    g.fillColor = SHADOW;
                    g.ellipse(0, 0, shadowR, shadowR / 4);
                    g.fill();
                    group.active = true;
                    this.bodies.push(node);
                    this.breathe(node, p.order * 0.35);
                    this.figures.set(e.id, { cx: figX, headY: footY + fh * (1 - fit.footDrop), unit: rect.h });
                    if (bubble && e.id === speaker) this.chatter(e.id, tr ? tr(bubble.key, bubble.zh) : bubble.zh, token);
                });
            };
            if (!e.walk) { loadFull(); continue; }
            // 有走路格圖：先載格圖，載失敗才退回全身圖（loadFull）
            const cfg = e.walk;
            const k = fh / cfg.bodyH;
            const bw = cfg.cellW * k;
            const bh = cfg.cellH * k;
            const footOff = (cfg.cellH - cfg.footY) * k; // 格子底到腳底的距離（錨點在腳底）
            const left = venueFigureClampLeft(cx - bw * cfg.centerX / cfg.cellW, bw, viewW);
            const bodyX = left + bw * cfg.centerX / cfg.cellW;
            loadWalkSheetTexture(cfg).then((wtex) => {
                if (!wtex) { loadFull(); return; }
                if (token !== this.token || !group.isValid || !node.isValid) return;
                placeBox(node, left, footY - footOff, bw, bh);
                node.getComponent(Sprite)!.enabled = false; // 只留點擊範圍，不畫白方塊
                const shadowR = p.heightFrac * rect.h * 0.2; // 依身高，不依圖寬
                shadow.setPosition(bodyX, footY, 0);
                const g = shadow.addComponent(Graphics);
                g.fillColor = SHADOW;
                g.ellipse(0, 0, shadowR, shadowR / 4);
                g.fill();
                const view = new WalkSheetView(group, wtex, cfg, fh);
                view.node.setPosition(bodyX, footY, 0);
                this.walkViews.push(view);
                group.active = true;
                this.figures.set(e.id, { cx: bodyX, headY: footY + fh, unit: rect.h });
                if (bubble && e.id === speaker) this.chatter(e.id, tr ? tr(bubble.key, bubble.zh) : bubble.zh, token);
            });
        }
        return shown;
    }

    /** 讓店內某人頭上冒一句話，seconds 秒後消失；新的一句會取代舊的。沒畫出來的人回 false */
    public say(id: string, text: string, seconds = BUBBLE_SEC): boolean {
        const f = this.figures.get(id);
        const root = this.bubbleRoot;
        if (!f || !root?.isValid || !text) return false;
        this.clearBubble();
        const font = Math.round(f.unit * 0.03);
        const h = Math.round(font * 1.9);
        const w = Math.min(this.viewHalfW * 1.6, Math.max(font * 4, Array.from(text).length * font + font * 1.6));
        const box = newUiNode('Bubble', root);
        const x = Math.max(-this.viewHalfW + 8, Math.min(this.viewHalfW - w - 8, f.cx - w / 2));
        const tail = Math.round(font * 0.45);
        placeBox(box, x, f.headY + tail + 4, w, h);
        const g = box.addComponent(Graphics);
        const tx = Math.max(tail * 2, Math.min(w - tail * 2, f.cx - x));
        g.fillColor = BUBBLE_FILL;
        g.strokeColor = BUBBLE_EDGE;
        g.lineWidth = 2;
        g.roundRect(0, 0, w, h, h * 0.3);
        g.fill();
        g.stroke();
        g.moveTo(tx - tail, 1);
        g.lineTo(tx, -tail);
        g.lineTo(tx + tail, 1);
        g.close();
        g.fill();
        const lb = makeLabel(box, 'Text', font, BUBBLE_TEXT);
        lb.string = text;
        fitLabel(lb, w, h, font * 0.5);
        this.bubble = box;
        tween(box).delay(seconds).call(() => { if (this.bubble === box) this.clearBubble(); }).start();
        return true;
    }

    /** 店內背景泡泡：說一次、停幾秒、再說；換店或離開（token 變了）就停 */
    private chatter(id: string, text: string, token: number): void {
        const root = this.bubbleRoot;
        if (token !== this.token || !root?.isValid) return;
        if (!this.bubble) this.say(id, text); // 有人正在說話就讓他說完
        tween(root).delay(BUBBLE_SEC + BUBBLE_GAP_SEC).call(() => this.chatter(id, text, token)).start();
    }

    private breathe(node: Node, delaySec: number): void {
        const loop = (): void => {
            if (!node.isValid) return;
            tween(node)
                .to(BREATH_HALF_SEC, { scale: new Vec3(1, BREATH_SCALE, 1) }, { easing: 'sineInOut' })
                .to(BREATH_HALF_SEC, { scale: new Vec3(1, 1, 1) }, { easing: 'sineInOut' })
                .call(loop)
                .start();
        };
        tween(node).delay(delaySec).call(loop).start();
    }

    private clearBubble(): void {
        const b = this.bubble;
        this.bubble = null;
        if (!b) return;
        Tween.stopAllByTarget(b);
        if (b.isValid) b.destroy();
    }

    public hide(): void {
        this.token++;
        // 根節點可能已先被銷毀（children 為 null）：節點操作只在有效時做，貼圖仍照樣放掉
        const alive = this.root.isValid;
        if (alive) this.root.active = false;
        this.clearBubble();
        if (this.bubbleRoot) Tween.stopAllByTarget(this.bubbleRoot);
        this.bubbleRoot = null;
        for (const b of this.bodies) Tween.stopAllByTarget(b);
        this.bodies.length = 0;
        const walks = this.walkViews;
        this.walkViews = [];
        for (const w of walks) w.destroy(); // 先拆格圖節點，再動根節點
        this.figures.clear();
        if (alive) for (const c of this.root.children.slice()) { if (c.isValid) c.destroy(); }
        const texs = this.textures;
        this.textures = [];
        for (const t of texs) t.decRef();
    }

    /** 每幀推進走路格圖（待機）；沒有格圖的人不影響 */
    public tick(dt: number): void {
        for (const w of this.walkViews) w.tick(dt);
    }

    public destroy(): void {
        this.hide();
        if (this.root.isValid) this.root.destroy();
    }

    /** 只給測試／除錯：目前層內節點數 */
    public get nodeCount(): number { return this.root.children.length; }

    public get contentNode(): Node { return this.root; }
}
