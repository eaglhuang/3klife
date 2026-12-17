/**
 * LifeStreetCivilianLayer.ts — 市井大街 Q 頭市民層（PROG-2-10830）
 *
 *  - 在市井大街的地面帶上放數位市民：真實武將 Q 頭（CivilianNpcView 底盤＋頭像，彈跳只用縮放）；
 *  - 走動／停留兩態交替，走動沿用 CivilianStreetLayer 的 civilianStepX（不穿出地面帶）；
 *  - 性別框色：女粉紅、男淺藍（數值來自 assets/resources/data/life-street-civilians.json）；
 *  - 點一下出一句白話台詞，同一位連續不重複；泡泡只建一個節點輪用；
 *  - 節點建一次重用，不逐幀讀資料、不寫存檔。
 * 入口：LifeStreetCivilianLayer.mount(parent, band, diameter)。
 * 尚未接入 LifeProtoScene（該檔被 PROG-2-10727 鎖住），接線點見 PR 描述（PROG-2-11145 補：mount 可重複呼叫）。
 *
 * 純函式（pickLine、stepWalkState、frameRgb）與 cc 元件放同一檔，可在 ts-node 直接測。
 */
import { _decorator, Color, Component, Graphics, Label, Layers, Node, resources, SpriteFrame, Texture2D, UITransform } from 'cc';
import dataJson from '../../../../resources/data/life-street-civilians.json';
import { CivilianNpcView } from '../../civilian/CivilianNpcView';
import { CIVILIAN_STREET, civilianStepX } from '../../civilian/CivilianStreetLayer';
import type { CivilianBand } from '../../civilian/CivilianStreetLayer';
import type { GeneralDetailRarityTier } from '../../../core/models/GeneralUnit';
import poolJson from '../../../../resources/data/life-civilian-pool.json';
import { pickCivilianIdentity, validateCivilianPool } from '../LifeCivilianIdentity';
import type { CivilianIdentity, CivilianPeriod, CivilianSeason } from '../LifeCivilianIdentity';

const { ccclass } = _decorator;

export interface StreetCivilianDatum {
    id: string;
    gender: 'M' | 'F';
    rarity: GeneralDetailRarityTier;
    lines: string[];
}

export interface StreetCivilianData {
    schema: string;
    frameColor: Record<'M' | 'F', string>;
    walk: { walkSec: number; staySec: number };
    bubbleSec: number;
    civilians: StreetCivilianDatum[];
}

export const STREET_CIVILIAN_DATA = dataJson as unknown as StreetCivilianData;

/** 路人名池（life-civilian-pool.v1）；驗證不過為 null，市民退回 life-street-civilians.json 的台詞 */
export const CIVILIAN_POOL = validateCivilianPool(poolJson);

/** 抽路人身分用的季節與時段（由外層依生活時間傳入） */
export interface StreetCivilianContext {
    season: CivilianSeason;
    period: CivilianPeriod;
}

export const DEFAULT_CIVILIAN_CONTEXT: StreetCivilianContext = { season: 'spring', period: 'noon' };

/** Q 頭貼圖路徑（與 street-qhead-proto 的 headSource 規則一致：sprites/generals/qhead/<id>_qhead/texture） */
export function qheadTexturePath(id: string): string {
    return `sprites/generals/qhead/${id}_qhead/texture`;
}

/** 性別框色 hex（"78BEFF"）→ rgb；框色只來自資料檔 */
export function frameRgb(hex: string): [number, number, number] {
    const n = parseInt(hex, 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

/** UI 相機只畫 UI_2D 層；new Node 預設是 DEFAULT，子節點不設就整條看不見、點不到 */
export function setLayerRecursive(node: Node, layer: number): void {
    node.layer = layer;
    for (const child of node.children) setLayerRecursive(child, layer);
}

/**
 * 依序挑台詞（純函式）：last 為上一句的索引（沒說過填 -1），回傳下一句索引與文字。
 * 循環輪用，所以同一位市民連續兩句不會重複（只有一句時例外，永遠是那句）。
 */
export function pickLine(lines: readonly string[], last: number): { index: number; text: string } {
    if (lines.length === 0) return { index: -1, text: '' };
    const index = (last + 1 + lines.length) % lines.length;
    return { index, text: lines[index] };
}

export interface WalkState {
    x: number;
    dir: 1 | -1;
    moving: boolean;
    /** 目前這一態已經持續的秒數 */
    t: number;
}

/**
 * 走動／停留狀態機（純函式）：走動時沿地面帶前進（碰界折返），停留時原地不動；
 * 每態持續 walkSec／staySec 秒後換態。
 */
export function stepWalkState(
    s: WalkState,
    dt: number,
    band: CivilianBand,
    cfg: { walkSec: number; staySec: number },
): WalkState {
    let { x, dir, moving, t } = s;
    if (moving) {
        const step = civilianStepX(x, dir, dt, band);
        x = step.x;
        dir = step.dir;
    }
    t += dt;
    const limit = moving ? cfg.walkSec : cfg.staySec;
    if (t >= limit) {
        t = 0;
        moving = !moving;
    }
    return { x, dir, moving, t };
}

interface Bubble {
    node: Node;
    bg: Graphics;
    label: Label;
    width: number;
    height: number;
}

/** 市井 Q 頭市民層：一個 Component 管一批市民（節點建一次，之後只改位置、縮放與泡泡） */
@ccclass('LifeStreetCivilianLayer')
export class LifeStreetCivilianLayer extends Component {
    private views: CivilianNpcView[] = [];
    private walks: WalkState[] = [];
    private lastLine: number[] = [];
    /** 路人身分（姓名、職業、冒泡短語）；null 表示退回舊台詞 */
    private identities: (CivilianIdentity | null)[] = [];
    private band: CivilianBand = { x: 0, y: 0, w: 0, h: 0 };
    private diameter = 0;
    private footY = 0;
    private bubble: Bubble | null = null;
    private bubbleLeft = 0;
    private bubbleOwner = -1;

    /** 掛到父節點（市井大街的世界節點）下；band 為地面帶（父節點座標）；diameter 由外層排版決定 */
    public static mount(
        parent: Node,
        band: CivilianBand,
        diameter: number,
        ctx: StreetCivilianContext = DEFAULT_CIVILIAN_CONTEXT,
    ): LifeStreetCivilianLayer {
        // 重複掛載（重新開啟生活圈）不新增節點：已有就重排站位後回傳
        const existing = parent.getChildByName('LifeStreetCivilians')?.getComponent(LifeStreetCivilianLayer);
        if (existing) {
            existing.place(band);
            return existing;
        }
        const node = new Node('LifeStreetCivilians');
        parent.addChild(node);
        const layer = node.addComponent(LifeStreetCivilianLayer);
        layer.build(band, diameter, ctx);
        // 市民與 Q 頭、框、頭像節點都在 build 時建好，掛載時一次遞迴設 UI_2D（泡泡另在 ensureBubble 設）
        setLayerRecursive(node, Layers.Enum.UI_2D);
        return layer;
    }

    private build(band: CivilianBand, diameter: number, ctx: StreetCivilianContext): void {
        this.diameter = diameter;
        const cfg = STREET_CIVILIAN_DATA;
        const n = cfg.civilians.length;
        cfg.civilians.forEach((c, i) => {
            const view = new CivilianNpcView(this.node, diameter);
            view.setIdentity({ kind: 'historic', rarity: c.rarity });
            this.addGenderFrame(view, cfg.frameColor[c.gender], diameter);
            view.root.on(Node.EventType.TOUCH_END, () => this.say(i));
            this.loadAvatar(view, c.id);
            this.views.push(view);
            this.lastLine.push(-1);
            this.identities.push(CIVILIAN_POOL ? pickCivilianIdentity(CIVILIAN_POOL, ctx.season, ctx.period, Math.random) : null);
            const moving = i % 2 === 0;
            this.walks.push({ x: 0, dir: moving ? 1 : -1, moving, t: (i * 0.7) % (moving ? cfg.walk.walkSec : cfg.walk.staySec) });
        });
        this.place(band, n);
    }

    /** 性別框：只畫一次，節點與view同生命 */
    private addGenderFrame(view: CivilianNpcView, hex: string, d: number): void {
        const ringNode = new Node('GenderFrame');
        ringNode.addComponent(UITransform).setContentSize(d, d);
        view.root.addChild(ringNode);
        const g = ringNode.addComponent(Graphics);
        const [r, gc, b] = frameRgb(hex);
        const lw = Math.max(2, d * 0.07);
        g.strokeColor = new Color(r, gc, b, 255);
        g.lineWidth = lw;
        g.circle(0, 0, d / 2 - lw / 2);
        g.stroke();
    }

    /** 頭像：Q 頭貼圖載入後換上；載不到就只顯示底盤與框 */
    private loadAvatar(view: CivilianNpcView, id: string): void {
        resources.load(qheadTexturePath(id), Texture2D, (err, tex) => {
            if (!this.isValid || err || !tex) return;
            const frame = new SpriteFrame();
            frame.texture = tex;
            view.setAvatar(frame);
        });
    }

    /** 依地面帶重新排站位（視窗尺寸變動時呼叫；直徑維持 mount 時的值） */
    public place(band: CivilianBand, count: number = this.walks.length): void {
        this.band = band;
        this.footY = band.y + this.diameter * CIVILIAN_STREET.footRel;
        this.walks.forEach((w, i) => {
            if (i >= count) return;
            w.x = band.x + (band.w * (i + 0.5)) / count;
            this.views[i].root.setPosition(w.x, this.footY + this.diameter / 2, 0);
        });
    }

    protected update(dt: number): void {
        if (this.band.w <= 0) return;
        const cfg = STREET_CIVILIAN_DATA.walk;
        for (let i = 0; i < this.views.length; i++) {
            this.walks[i] = stepWalkState(this.walks[i], dt, this.band, cfg);
            const view = this.views[i];
            view.root.setPosition(this.walks[i].x, this.footY + this.diameter / 2, 0);
            view.tick(dt);
        }
        this.updateBubble(dt);
    }

    /** 點一下：說一句白話台詞；泡泡節點只建一次、輪用 */
    private say(i: number): void {
        const datum = STREET_CIVILIAN_DATA.civilians[i];
        const id = this.identities[i] ?? null;
        const pick = pickLine(id ? [id.bubble] : datum.lines, this.lastLine[i]);
        if (pick.index < 0) return;
        this.lastLine[i] = pick.index;
        const b = this.ensureBubble();
        b.label.string = id ? `${id.name}（${id.job}）\n${pick.text}` : pick.text;
        this.bubbleOwner = i;
        this.bubbleLeft = STREET_CIVILIAN_DATA.bubbleSec;
        b.node.active = true;
    }

    private ensureBubble(): Bubble {
        if (this.bubble) return this.bubble;
        const d = this.diameter;
        const width = d * 3.2;
        const height = d * 0.9;
        const node = new Node('CivilianBubble');
        node.addComponent(UITransform).setContentSize(width, height);
        this.node.addChild(node);
        const bg = node.addComponent(Graphics);
        const labelNode = new Node('Text');
        labelNode.addComponent(UITransform).setContentSize(width * 0.9, height * 0.8);
        node.addChild(labelNode);
        const label = labelNode.addComponent(Label);
        label.fontSize = Math.max(10, Math.round(d * 0.2));
        label.lineHeight = label.fontSize + 4;
        label.overflow = Label.Overflow.SHRINK;
        label.color = new Color(40, 30, 20, 255);
        bg.fillColor = new Color(255, 248, 230, 235);
        bg.roundRect(-width / 2, -height / 2, width, height, height * 0.3);
        bg.fill();
        // 泡泡是延後才建的節點，不在 mount 的遞迴範圍內，要自己設 UI_2D（含 Text 子節點）
        setLayerRecursive(node, Layers.Enum.UI_2D);
        node.active = false;
        this.bubble = { node, bg, label, width, height };
        return this.bubble;
    }

    private updateBubble(dt: number): void {
        const b = this.bubble;
        if (!b || !b.node.active || this.bubbleOwner < 0) return;
        this.bubbleLeft -= dt;
        if (this.bubbleLeft <= 0) {
            b.node.active = false;
            return;
        }
        const anchor = this.views[this.bubbleOwner].root;
        b.node.setPosition(anchor.position.x, anchor.position.y + this.diameter * 0.5 + b.height / 2 + 4, 0);
    }

    /** 畫面上的市民數（驗收與除錯用） */
    public count(): number {
        return this.views.length;
    }

    public setVisible(visible: boolean): void {
        this.node.active = visible;
    }
}
