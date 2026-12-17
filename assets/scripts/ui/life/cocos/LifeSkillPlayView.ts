// @spec-source → 生活技能專屬玩法企劃表；PROG-2-12013
/**
 * LifeSkillPlayView — 專屬玩法的通用畫面端（不是 Component，由練習面板每幀呼叫 tick）
 *
 * 照玩法的「圖案元件表」建節點：背景（現有彈出插圖 + 向量底圖）、操作物、目標物、回饋特效，
 * 以及該技能自己的操作鈕（圖案是技能相關形狀，不是通用色塊鈕）。狀態與判定全在 core/life/skillplay。
 */
import { Color, EventTouch, Graphics, Rect, LabelOutline, Node, Sprite, SpriteFrame, Texture2D, UITransform, Vec3, resources } from 'cc';
import type { PartState, PlayResult, SkillPlayEntry, SkillPlayInstance } from '../../../core/life/skillplay/SkillPlayTypes';
import { DragTracker } from '../../../core/life/skillplay/SkillPlayDrag';
import type { DragPhase } from '../../../core/life/skillplay/SkillPlayDrag';
import { SkillPlayClock } from '../../../core/life/skillplay/SkillPlayClock';
import { drawShape } from './SkillPlayShapes';
import { PART_ART, partArtColor } from './SkillPlayPartArt';
import type { PartArtSpec } from './SkillPlayPartArt';
import type { ShapeStyle } from './SkillPlayShapes';
import { fitLabel, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import type { Translate } from './LifePanelView';

const C_TEXT = new Color(255, 255, 255, 255);
const C_SUB = new Color(255, 230, 160, 255);

/** 單件圖的掛載狀態（零件與操作鈕共用） */
interface ArtHost {
    readonly host: Node;
    readonly spec: PartArtSpec;
    readonly w: number;
    readonly h: number;
    readonly shape: SkillPlayEntry['def']['art'][number]['shape'];
    g: Graphics;
    path: string;
    gen: number;
    nodes: Node[];
}

interface PartNode {
    readonly node: Node;
    g: Graphics;
    readonly shape: SkillPlayEntry['def']['art'][number]['shape'];
    readonly baseX: number;
    readonly baseY: number;
    readonly w: number;
    readonly h: number;
    key: string;
    art?: ArtHost;
    textLb?: ReturnType<typeof makeLabel>;
}

interface CtrlDraw {
    readonly g: Graphics;
    readonly shape: SkillPlayEntry['def']['art'][number]['shape'];
    readonly w: number;
    readonly h: number;
    key: string;
}

/** 玩法圖案與操作鈕佔玩法區高度的比例（其餘上方是說明字） */
const PLAY_BAND = 0.8;

export class LifeSkillPlayView {
    private readonly area: Node;
    private readonly inst: SkillPlayInstance;
    private readonly parts = new Map<string, PartNode>();
    private readonly ctrlArt = new Map<string, ArtHost>();
    private readonly statusLb;
    private readonly twistLb;
    private readonly barG: Graphics;
    private readonly barW: number;
    private readonly barH = 16;
    private barKey = '';
    private readonly ctrlDraw = new Map<string, CtrlDraw>();
    private readonly ctrlNodes: Node[] = [];
    private ended = false;
    /** 玩家第一次操作前時間不走（派工-1217-1500 #1） */
    private readonly clock = new SkillPlayClock();
    /** 開局「點一下開始」覆蓋層（第一下點擊後隱藏） */
    private readonly startTap: Node;
    /** 頂部條模式（派工 15:25）：進度列在頂部條，玩法區無說明列 */
    private readonly topMode: boolean;
    private readonly loaded: string[] = [];
    private alive = true;

    /**
     * @param parent  放玩法區的節點（錨點左下、有 UITransform）
     * @param rect    玩法區在 parent 內的矩形比例 [fx, fy, fw, fh]
     */
    constructor(
        parent: Node,
        rect: readonly [number, number, number, number],
        entry: SkillPlayEntry,
        private readonly t: Translate,
        rng: () => number,
        private readonly onEnd: (r: PlayResult) => void,
        /** 頂部條（派工 15:25）：給定時進度列移到這條上，玩法區全給玩法；比例相對於 parent */
        topBar?: readonly [number, number, number, number],
    ) {
        this.inst = entry.create(rng);
        this.topMode = topBar !== undefined;
        const pui = parent.getComponent(UITransform)!;
        this.area = newUiNode('SkillPlayArea', parent);
        placeBox(this.area, rect[0] * pui.width, rect[1] * pui.height, rect[2] * pui.width, rect[3] * pui.height);
        const aw = this.area.getComponent(UITransform)!.width;
        // 共用版面：一般模式上方 20% 是說明字區（狀態＋特色），玩法圖案與操作鈕縮進下方 80%；頂部條模式玩法區全高
        const band = this.topMode ? 1 : PLAY_BAND;
        const ah = this.area.getComponent(UITransform)!.height * band;
        for (const a of entry.def.art) {
            const n = newUiNode(a.id, this.area);
            placeBox(n, a.fx * aw, a.fy * ah, a.fw * aw, a.fh * ah);
            const g = n.addComponent(Graphics);
            this.parts.set(a.id, { node: n, g, shape: a.shape, baseX: a.fx * aw, baseY: a.fy * ah, w: a.fw * aw, h: a.fh * ah, key: '' });
            // 沒列在 view() 的靜態圖案（木板、棋盤、輪廓…）也要先畫一次，否則整個看不到
            if (a.slot === 'target' || a.slot === 'tool') drawShape(g, a.shape, a.fw * aw, a.fh * ah, { value: 0, value2: 0, tint: 'none' });
            if (a.sprite) this.loadSprite(a.id, a.sprite);
            if (a.partSprite) this.loadPartSprite(a.id, a.partSprite);
            const spec = PART_ART[a.shape];
            if (spec && spec.target !== 'ctrl') {
                const pn = this.parts.get(a.id)!;
                pn.art = { host: n, spec, w: a.fw * aw, h: a.fh * ah, shape: a.shape, g, path: '', gen: 0, nodes: [] };
                this.attachArt(pn.art, { value: 0, value2: 0, tint: 'none' });
            }
            if (a.labelKey) {
                const lw = Math.max(a.fw * aw, 150);
                const ln = newUiNode(`${a.id}Label`, this.area);
                placeBox(ln, a.fx * aw + a.fw * aw / 2 - lw / 2, (a.fy + a.fh) * ah + 2, lw, 30);
                const lb = makeLabel(ln, 'Text', 24, new Color(250, 240, 215, 255));
                lb.string = t(a.labelKey);
                const ol = lb.node.addComponent(LabelOutline); ol.color = new Color(30, 30, 40, 255); ol.width = 3;
                fitLabel(lb, lw, 30, 4);
            }
        }
        for (const c of entry.def.controls) {
            const n = newUiNode(c.id, this.area);
            placeBox(n, c.fx * aw, c.fy * ah, c.fw * aw, c.fh * ah);
            const g = n.addComponent(Graphics);
            this.ctrlDraw.set(c.id, { g, shape: c.shape, w: c.fw * aw, h: c.fh * ah, key: '' });
            // 刻章印面格：操作區與同 id 的圖案格重疊，只當點擊區不重畫，免得靜態米色蓋掉筆畫／廢料狀態
            if (!((c.shape === 'seal_cell' || !c.labelKey) && this.parts.has(c.id))) drawShape(g, c.shape, c.fw * aw, c.fh * ah, { value: 0, value2: 0, tint: c.tint ?? 'none' });
            const cspec = PART_ART[c.shape];
            if (cspec && cspec.target !== 'part' && c.shape !== 'seal_cell') {
                const ah2: ArtHost = { host: n, spec: cspec, w: c.fw * aw, h: c.fh * ah, shape: c.shape, g, path: '', gen: 0, nodes: [] };
                this.ctrlArt.set(c.id, ah2);
                this.attachArt(ah2, { value: 0, value2: 0, tint: c.tint ?? 'none' });
            }
            if (c.labelKey) {
                const lb = makeLabel(n, 'Text', 26, new Color(40, 30, 20, 255));
                lb.string = t(c.labelKey);
                const ol = lb.node.addComponent(LabelOutline); ol.color = new Color(250, 240, 215, 255); ol.width = 3; // 深色底也看得清
                fitLabel(lb, c.fw * aw, c.fh * ah, 4);
            }
            if (c.kind === 'drag') {
                this.bindDrag(n, c.id, c.fw * aw, c.fh * ah);
            } else {
                const down = (): void => { this.clock.touch(); this.inst.press(c.id, true); };
                const up = (): void => { if (c.kind === 'hold') this.inst.press(c.id, false); };
                n.on(Node.EventType.TOUCH_START, down);
                n.on(Node.EventType.TOUCH_END, up);
                n.on(Node.EventType.TOUCH_CANCEL, up);
            }
            this.ctrlNodes.push(n);
        }
        // 開局「點一下開始」覆蓋層（派工-1217-1500 16:00）：蓋在最上層，第一下只開始計時、不轉給操作鈕
        const aFull = this.area.getComponent(UITransform)!.height;
        const tap = newUiNode('StartTap', this.area);
        placeBox(tap, 0, 0, aw, aFull);
        const tg = tap.addComponent(Graphics);
        tg.fillColor = new Color(0, 0, 0, 110);
        tg.rect(0, 0, aw, aFull);
        tg.fill();
        const tapLb = makeLabel(newUiNode('StartTapText', tap), 'Text', 34, new Color(255, 240, 200, 255));
        tapLb.string = t('life.play.tap_to_start');
        const tapOl = tapLb.node.addComponent(LabelOutline); tapOl.color = new Color(30, 20, 10, 255); tapOl.width = 4;
        placeBox(tapLb.node.parent!, aw * 0.1, aFull * 0.4, aw * 0.8, aFull * 0.2);
        fitLabel(tapLb, aw * 0.8, aFull * 0.2, 4);
        tap.on(Node.EventType.TOUCH_START, () => {
            if (this.clock.startByTap()) tap.active = false;
        });
        this.startTap = tap;
        if (topBar && this.topMode) {
            // 頂部條：左邊進度字＋下方進度列；說明、剩餘時間、退出由面板放在同一條上
            const pw = pui.width, ph = pui.height;
            const tx = topBar[0] * pw - rect[0] * pw, ty = topBar[1] * ph - rect[1] * ph;
            const tw = topBar[2] * pw, th = topBar[3] * ph;
            const sbox = newUiNode('Status', this.area);
            placeBox(sbox, tx + 0.01 * tw, ty + th * 0.42, tw * 0.4, th * 0.56);
            this.statusLb = makeLabel(sbox, 'Text', 24, C_TEXT, 'left');
            fitLabel(this.statusLb, tw * 0.4, th * 0.56);
            // 頂部條模式不另畫「特色」列：特色併入進度字後面（render 處理）
            const tbox = newUiNode('Twist', this.area);
            placeBox(tbox, 0, 0, 1, 1);
            this.twistLb = makeLabel(tbox, 'Text', 24, C_SUB, 'left');
            this.barW = tw * 0.36;
            const bnode = newUiNode('ProgressBar', this.area);
            placeBox(bnode, tx + 0.01 * tw, ty + 0.08 * th, this.barW, this.barH);
            this.barG = bnode.addComponent(Graphics);
            bnode.active = false;
        } else {
            const sbox = newUiNode('Status', this.area);
            placeBox(sbox, 0.02 * aw, ah + 0.1 * ah / PLAY_BAND, 0.96 * aw, 0.1 * ah / PLAY_BAND);
            this.statusLb = makeLabel(sbox, 'Text', 24, C_TEXT, 'left');
            fitLabel(this.statusLb, 0.96 * aw, 0.1 * ah / PLAY_BAND);
            const tbox = newUiNode('Twist', this.area);
            placeBox(tbox, 0.02 * aw, ah, 0.96 * aw, 0.1 * ah / PLAY_BAND);
            this.twistLb = makeLabel(tbox, 'Text', 24, C_SUB, 'left');
            fitLabel(this.twistLb, 0.96 * aw, 0.1 * ah / PLAY_BAND);
            // 共用進度條：固定在狀態列右端（有 view.progress 才畫）
            this.barW = 0.3 * aw;
            const bnode = newUiNode('ProgressBar', this.area);
            placeBox(bnode, 0.68 * aw, ah + 0.1 * ah / PLAY_BAND + (0.1 * ah / PLAY_BAND - this.barH) / 2, this.barW, this.barH);
            this.barG = bnode.addComponent(Graphics);
            bnode.active = false;
        }
        this.render();
    }

    private drawBar(p: number): void {
        const key = p.toFixed(3);
        if (key === this.barKey) return;
        this.barKey = key;
        const g = this.barG;
        g.clear();
        g.fillColor = new Color(120, 120, 140, 255);
        g.roundRect(0, 0, this.barW, this.barH, 8); g.fill();
        g.fillColor = new Color(24, 28, 44, 255); // 深色空槽：0% 一眼看得出是空的
        g.roundRect(2, 2, this.barW - 4, this.barH - 4, 6); g.fill();
        g.fillColor = p >= 0.999 ? new Color(90, 210, 120, 255) : new Color(255, 200, 80, 255);
        const fw = Math.max(0, Math.min(1, p)) * (this.barW - 4);
        if (fw > 0) { g.roundRect(2, 2, Math.max(8, fw), this.barH - 4, 6); g.fill(); }
    }

    /** 依圖案 id 對應的單件圖：載入成功才換外觀（replace 隱藏向量；under 把向量改畫火候／進度疊層），失敗維持向量 */
    private attachArt(a: ArtHost, style: ShapeStyle): void {
        const path = a.spec.path(style);
        if (path === a.path) return;
        a.path = path;
        const gen = ++a.gen;
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex) { console.warn(`[SkillPlayView] 零件圖載入失敗 ${path}: ${err?.message ?? 'no texture'}`); return; }
            this.loaded.push(`${path}/texture`);
            if (!this.alive || !a.host.isValid || gen !== a.gen) return;
            for (const o of a.nodes) if (o.isValid) o.destroy();
            a.nodes = [];
            const spec = a.spec;
            const copies = spec.copies ?? 1;
            for (let i = 0; i < copies; i++) {
                const sf = new SpriteFrame();
                sf.texture = tex;
                if (spec.crop) sf.rect = new Rect(spec.crop[0], spec.crop[1], spec.crop[2], spec.crop[3]);
                const n = newUiNode('PartArt', a.host);
                n.setSiblingIndex(i);
                const sp = n.addComponent(Sprite);
                sp.sizeMode = Sprite.SizeMode.CUSTOM;
                sp.spriteFrame = sf;
                a.nodes.push(n);
            }
            if (spec.mode === 'under' && spec.overlay) {
                // 向量疊層放在圖的上面：另開子節點，狀態繪製改畫到它身上
                const on = newUiNode('PartOver', a.host);
                on.setSiblingIndex(copies);
                placeBox(on, 0, 0, a.w, a.h);
                const og = on.addComponent(Graphics);
                a.g.enabled = false;
                a.g = og;
                const pn = Array.from(this.parts.values()).find((q) => q.art === a);
                if (pn) { pn.g = og; pn.key = ''; }
                drawShape(og, spec.overlay, a.w, a.h, { value: 0, value2: 0, tint: 'none' });
            } else if (spec.mode === 'replace') {
                a.g.enabled = false;
            }
            this.layoutArt(a, tex.width, tex.height, { value: 0, value2: 0, tint: 'none' });
            // 圖晚到：清掉快取鍵，下一格用目前狀態重畫（轉向、傾角、顏色）
            const owner = Array.from(this.parts.values()).find((q) => q.art === a);
            if (owner) owner.key = '';
        });
    }

    /** 每份圖的位置與大小：預設在原圖案框內等比置中；有 focus 就把判定中心對到框中心 */
    private layoutArt(a: ArtHost, tw: number, th: number, style: ShapeStyle): void {
        const spec = a.spec;
        a.nodes.forEach((n, i) => {
            if (!n.isValid) return;
            if (spec.copyBox) { const b = spec.copyBox(i, style, a.w, a.h); placeBox(n, b[0], b[1], b[2], b[3]); return; }
            const iw = spec.crop ? spec.crop[2] : tw, ih = spec.crop ? spec.crop[3] : th;
            if (spec.focus) {
                const k = Math.min(a.w, a.h) / spec.focus[2];
                placeBox(n, a.w / 2 - spec.focus[0] * k, a.h / 2 - (th - spec.focus[1]) * k, tw * k, th * k);
                return;
            }
            const k = Math.min(a.w / iw, a.h / ih);
            placeBox(n, (a.w - iw * k) / 2, (a.h - ih * k) / 2, iw * k, ih * k);
        });
        this.updateArt(a, style);
    }

    private updateArt(a: ArtHost, style: ShapeStyle): void {
        const c = partArtColor(style.tint);
        for (const n of a.nodes) {
            const sp = n.isValid ? n.getComponent(Sprite) : null;
            if (sp) sp.color = new Color(c[0], c[1], c[2], 255);
        }
        if (a.spec.copyBox) a.nodes.forEach((n, i) => { if (n.isValid) { const b = a.spec.copyBox!(i, style, a.w, a.h); placeBox(n, b[0], b[1], b[2], b[3]); } });
        a.spec.update?.(a.nodes, style, a.w, a.h);
    }

    /** 主物件插圖：載入成功才蓋上並隱藏向量圖（原判定範圍不變）；失敗就維持向量圖 */
    private loadPartSprite(partId: string, path: string): void {
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex) { console.warn(`[SkillPlayView] 主物件插圖載入失敗 ${path}: ${err?.message ?? 'no texture'}`); return; }
            const p = this.parts.get(partId);
            if (!this.alive || !p || !p.node.isValid) { resources.release(`${path}/texture`, Texture2D); return; }
            this.loaded.push(`${path}/texture`);
            const sf = new SpriteFrame();
            sf.texture = tex;
            // 等比放進原圖案框內置中
            const k = Math.min(p.w / tex.width, p.h / tex.height);
            const w = tex.width * k, h = tex.height * k;
            const n = newUiNode('PartArt', p.node);
            placeBox(n, (p.w - w) / 2, (p.h - h) / 2, w, h);
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.spriteFrame = sf;
            p.g.enabled = false;
        });
    }

    /** 背景等有現有圖的元件：載入後蓋在向量圖上（半透明，向量圖保底） */
    private loadSprite(partId: string, path: string): void {
        // 插圖 png 的 meta 是 texture 型別，沒有 spriteFrame 子資產：載 Texture2D 再包成 SpriteFrame
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex) { console.warn(`[SkillPlayView] 背景圖載入失敗 ${path}: ${err?.message ?? 'no texture'}`); return; }
            if (!this.alive) { resources.release(`${path}/texture`, Texture2D); return; }
            const p = this.parts.get(partId);
            if (!p || !p.node.isValid) { resources.release(`${path}/texture`, Texture2D); return; }
            this.loaded.push(`${path}/texture`);
            const sf = new SpriteFrame();
            sf.texture = tex;
            const n = newUiNode('Art', p.node);
            placeBox(n, 0, 0, p.w, p.h);
            n.setSiblingIndex(0);
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            sp.spriteFrame = sf;
            sp.color = new Color(255, 255, 255, 55); // 背景插圖壓暗：字與按鈕要看得清楚
        });
    }

    /** 拖曳控制區：Cocos 的觸控事件在網頁版也涵蓋滑鼠 */
    private bindDrag(n: Node, id: string, w: number, h: number): void {
        const tracker = new DragTracker(w, h);
        const feed = (phase: DragPhase) => (e: EventTouch): void => {
            const p = e.getUILocation();
            const l = n.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(p.x, p.y, 0));
            const input = tracker.feed(phase, e.getID() ?? 0, l.x, l.y);
            if (input) { this.clock.touch(); this.inst.drag?.(id, input); }
        };
        n.on(Node.EventType.TOUCH_START, feed('start'));
        n.on(Node.EventType.TOUCH_MOVE, feed('move'));
        n.on(Node.EventType.TOUCH_END, feed('end'));
        n.on(Node.EventType.TOUCH_CANCEL, feed('cancel'));
    }

    /** 時間是否已開始走（玩家已操作過）；面板倒數據此決定要不要減 */
    public get clockRunning(): boolean {
        return this.clock.running;
    }

    public tick(dt: number): void {
        if (this.ended) return;
        const adv = this.clock.advance(dt);
        if (adv > 0) this.inst.tick(adv);
        this.render();
        if (this.inst.finished()) {
            this.ended = true;
            const r = this.inst.result();
            if (r) this.onEnd(r);
        }
    }

    private render(): void {
        const v = this.inst.view();
        for (const s of v.parts) this.applyPart(s);
        const twist = v.twistKey ? this.t(v.twistKey, ...v.twistArgs) : '';
        if (this.topMode) {
            this.statusLb.string = this.t(v.statusKey, ...v.statusArgs) + (twist ? `  ·  ${twist}` : '');
            this.twistLb.string = '';
        } else {
            this.statusLb.string = this.t(v.statusKey, ...v.statusArgs);
            this.twistLb.string = twist;
        }
        const bn = this.barG.node;
        const has = v.progress !== undefined;
        if (bn.active !== has) bn.active = has;
        if (has) this.drawBar(v.progress as number);
    }

    private applyPart(s: PartState): void {
        const p = this.parts.get(s.id);
        if (!p) { this.applyCtrl(s); return; }
        const visible = s.visible !== false;
        if (p.node.active !== visible) p.node.active = visible;
        if (!visible) return;
        const ui = this.area.getComponent(UITransform)!;
        p.node.setPosition(p.baseX + (s.dx ?? 0) * ui.width, p.baseY + (s.dy ?? 0) * ui.height * PLAY_BAND, 0);
        const style: ShapeStyle = { value: s.value ?? 0, value2: s.value2 ?? 0, tint: s.tint ?? 'none' };
        if (s.text !== undefined) this.setPartText(p, s.text);
        if (p.art) this.attachArt(p.art, style);
        const key = `${style.value.toFixed(2)}|${style.value2.toFixed(2)}|${style.tint}`;
        if (key === p.key) return;
        p.key = key;
        if (p.art) this.updateArt(p.art, style);
        const art = p.art;
        if (art && art.nodes.length && art.spec.mode === 'replace') return;
        drawShape(p.g, art && art.nodes.length && art.spec.overlay ? art.spec.overlay : p.shape, p.w, p.h, style);
    }

    /** 操作鈕的狀態（例如沒到時機變灰）：view.parts 用鈕的 id 即可 */
    private applyCtrl(s: PartState): void {
        const c = this.ctrlDraw.get(s.id);
        if (!c) return;
        const key = s.tint ?? 'none';
        if (key === c.key) return;
        c.key = key;
        const ca = this.ctrlArt.get(s.id);
        if (ca && ca.nodes.length) { this.updateArt(ca, { value: 0, value2: 0, tint: s.tint ?? 'none' }); return; }
        drawShape(c.g, c.shape, c.w, c.h, { value: 0, value2: 0, tint: s.tint ?? 'none' });
    }

    private setPartText(p: PartNode, text: string): void {
        if (!p.textLb) {
            const ln = newUiNode('Txt', p.node);
            placeBox(ln, 0, 0, p.w, p.h);
            const lb = makeLabel(ln, 'Text', 40, new Color(40, 30, 20, 255));
            const ol = lb.node.addComponent(LabelOutline); ol.color = new Color(255, 250, 235, 255); ol.width = 3;
            fitLabel(lb, p.w, p.h, 6);
            p.textLb = lb;
        }
        if (p.textLb.string !== text) p.textLb.string = text;
    }

    public destroy(): void {
        this.alive = false;
        if (this.area.isValid) this.area.destroy();
        for (const k of this.loaded) resources.release(k);
        this.loaded.length = 0;
    }
}
