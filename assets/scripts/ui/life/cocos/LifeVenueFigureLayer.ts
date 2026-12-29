/**
 * LifeVenueFigureLayer.ts — 店內全身小人層（PROG-2-12532）
 *
 *  - 進店（非大街）時，在場景底圖上依站位放武將的 Q 版全身圖：近大遠小、近的蓋住遠的（站位與縮放見 LifeVenueSlots）。
 *  - 沒有 Q 版全身圖的人：呼叫端給本人大頭（seated），坐在桌後遮住下半身；連大頭都沒有才不畫（左側頭像欄）。絕不借別人的圖。
 *  - 每個人做不同的事（LifeVenueDoings）：行程動作優先，閒著的人分吃喝、聊天、下棋、練武等。
 *  - 點小人回呼 onTap(id)；觸控要 TOUCH_START 與 TOUCH_END 都接，否則點擊會穿到底下的場景。
 *  - 每人一組節點：腳下影子＋身體（輕微呼吸，腳底不動）；泡泡另放最上層，不會被近處的人蓋住。
 *  - 店裡有設泡泡（life-venue-slots.json 的 bubbles）時，由實際畫出的人中最遠的那位（y 最小）隔幾秒冒一次；say() 可讓指定的人說話。
 *  - 圖載入後水平夾在可見畫面內（左右各留 3%），影子與泡泡跟著新位置。
 *  - 節點每次 show 重建，hide 時釋放貼圖引用；show 以 token 擋掉過時的非同步載入。
 */
import { isAdultId, isLineBlockedFor } from '../../../core/systems/AdultGate';
import { REST_POSE } from '../LifeMiniModel';
import type { MiniStageActor } from './LifeMiniPlayer';
import { EventTouch, Color, Graphics, Node, resources, Sprite, SpriteFrame, Texture2D, Tween, tween, UITransform, Vec3 } from 'cc';
import { loadWalkSheetTexture, WalkSheetView } from '../../../shared/presentation/anim/cocos/WalkSheetView';
import type { WalkSheetConfig } from '../../../shared/presentation/anim/WalkSheetModel';
import { cropFace, fitLabel, hexToColor, makeBox, makeLabel, newUiNode, placeBox } from './LifeUiKit';
import tokens from '../../../../resources/ui-spec/ui-design-tokens.json';
import { lifeColor, lifeWoodColor } from './LifeLayerUi';
import { assignVenueDoings, venueDoingIcon, venueDoingProp, type VenueDoing, type VenueDoingProp } from '../LifeVenueDoings';
import bodyScaleJson from '../../../../resources/data/life-chibi-body-scale.json';
import { chibiBodyFit, type ChibiBodyFile } from '../LifeChibiBodyScale';
import { placeVenueFigures, separateNametags, venueFigureClampLeft, type NametagRect, type VenueArtRect, type VenueSlotsFile } from '../LifeVenueSlots';
import { drawNameTag, TAG_FS } from './LifeStreetBigHead';
import { STREET_NAME_CSS } from '../LifeStreetStyle';
import { venueLiftDy } from '../LifeVenueCardLayout';
import { unitsPerCss } from '../StreetPanelLayout';
import { layoutFindButton, type Rect as FindRect } from '../LifeFindButtonLayout';
import faceBoxJson from '../../../../resources/data/life-chibi-face-box.json';
import { pickVenueHit, venueFaceRect, venueHitBox, venueHitReserves, type VenueFaceData, type VenueHitBox, type VenueHitEntry } from '../LifeVenueFigureHit';
import type { ShopScenePlan, ShopSceneTalk } from '../LifeShopScene';
import { paintCityEmote } from './LifeCityEmoteArt';
import type { CityEmote } from '../LifeCityQHeadModel';

/** 店內動作：第一組對話開始的延遲秒數、動作的小節奏（打鐵、舉杯、點頭、端茶） */
const TALK_START_SEC = 1.5;
const TALK_IDLE_SEC = 0.6;
/** 呼吸：半個週期的秒數與身高伸縮幅度 */
const BREATH_HALF_SEC = 1.3;
const BREATH_SCALE = 1.018;
/** 店內泡泡：出現秒數與間隔秒數 */
const BUBBLE_SEC = 2.2;
const BUBBLE_GAP_SEC = 3.5;
/** 店內桌子色：桌面＝生活套木邊色（lifeWoodColor）；金線＝UiTokens 金色；桌身、深色桌沿沿用示意圖配色，桌身比示意圖亮一階 */
export const TABLE_HEX = { top: '#d9aa6a', body: '#7a4f2e', edge: '#4a2e1a', gold: String(tokens.colors.accentGold) } as const;
const SHADOW = new Color(0, 0, 0, 95);
const BUBBLE_FILL = lifeColor('lifeWhite');
const BUBBLE_EDGE = lifeWoodColor();
const BUBBLE_TEXT = lifeColor('lifeInk');
/** 頭上圖示、手上持物、桌上道具的邊長（占身高比例） */
const ACT_ICON_FRAC = 0.32;
const HAND_PROP_FRAC = 0.36;
const TABLE_PROP_FRAC = 0.46;
/** 身前桌面高度（占身高比例）；坐著的人沿用座位的桌子 */
const PROP_TABLE_FRAC = 0.24;
/** 直拿頭頂泡泡與圖示的縮小比例 */
const PORTRAIT_HEAD_SCALE = 0.6;
/** 頭頂圖示離頭的距離（占身高比例），不壓到髮冠 */
const ACT_ICON_LIFT = 0.1;

export interface VenueFigureEntry {
    /** 場景內角色 id（點擊回呼用） */
    readonly id: string;
    /** Q 版全身圖 resources 路徑（不含副檔名）；呼叫端已確認存在 */
    readonly path: string;
    /** 同一人用於排序的穩定鍵（真實武將 id） */
    readonly sortKey: string;
    /** 走路格圖設定（有＝站著的待機格圖，載入失敗就退回上面的全身圖）；沒有就只畫全身圖 */
    readonly walk?: WalkSheetConfig | null;
    /** path 是本人大頭（沒有全身圖）：畫在桌後，下半身遮住 */
    readonly seated?: boolean;
    /** 當班工作圖（resources 路徑）；有值時取代頭上的動作圖示 */
    readonly jobIcon?: string;
    /** 武將名（名牌）；沒有就不掛名牌 */
    readonly name?: string;
    /** 找人要找的人：名牌加珊瑚色外框標記 */
    readonly isTarget?: boolean;
}

export interface VenueFigureRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number; /** 可見畫面寬（venueArtRect 會給）；直式要有它才用直式站位 */ readonly viewW?: number }

/** 空店說明框的位置與大小（純函式，好測）：水平置中的小條，貼近畫面下緣，不橫切中央；框底緣至少高於底列頂緣 8 */
export function hintBoxRect(rect: VenueFigureRect, text: string, avoid: readonly FindRect[] = []): { x: number; y: number; w: number; h: number } {
    const font = Math.round(rect.h * 0.03);
    const h = Math.round(font * 2.2);
    const w = Math.min(rect.w * 0.6, Math.max(font * 8, Array.from(text).length * font + font * 2));
    // 底列＝店內找人鈕那一列（LifeFindButtonLayout.layoutFindButton，座標同本函式）；畫布寬用 viewW（直式 rect.w 是底圖寬）
    // avoid 與場景 findAvoid 同座標（中心為原點），找人鈕被推上去時框跟著上移
    const canvasW = rect.viewW ?? rect.w;
    const bar = layoutFindButton(canvasW, rect.h, avoid);
    const y = Math.max(rect.y + rect.h * 0.06, bar.y + bar.h + HINT_ABOVE_BAR_GAP);
    return { x: rect.x + rect.w / 2 - w / 2, y, w, h };
}

/** 空店說明框底緣離底列頂緣的最小距離（設計單位） */
export const HINT_ABOVE_BAR_GAP = 8;

/** 已載入的小人：頭頂位置（泡泡用） */
interface ShownFigure { readonly cx: number; readonly headY: number; readonly unit: number }

/** 吃飯／切磋演出秒數 */
const PAIR_SEC = 2;
const PAIR_BEATS = 4;

/** 大頭座位：大頭邊長與桌面高度占身高的比例 */
const SEAT_HEAD_FRAC = 0.66;
const SEAT_TABLE_FRAC = 0.34;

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
    /** 店內名牌：掛在各人節點下，位置由 layoutNametags 錯開並避開泡泡 */
    private nametags: { node: Node; cx: number; headY: number; w: number; h: number; lift: number; k: number }[] = [];
    /** 點擊框容器：一般人在下、當班武將在上；都蓋在人與背景泡泡之下、泡泡之上（見 raiseOverlay） */
    private hitNormal: Node | null = null;
    private hitDuty: Node | null = null;
    private readonly hitOrder = new Map<Node, number>();
    private viewHalfW = 0;
    /** 各人臉的矩形（層內座標），練習熱點要讓開 */
    private readonly faces = new Map<string, VenueHitBox>();
    /** 專屬區的點擊節點（可能伸出自己的框，需另放） */
    private reserveNodes: Node[] = [];
    private portrait = false;
    /** 頭上的動作圖示（圓牌＋小圖），說話時藏起來，同一人頭上只留一樣 */
    private readonly actIcons = new Map<string, Node[]>();
    private quietIcons: Node[] = [];
    /** 點擊框（層內座標）；當班武將排前面 */
    private hits: VenueHitEntry[] = [];
    private doings: Readonly<Record<string, VenueDoing>> = {};
    private pair: { fx: Node; group: Node } | null = null;

    /** 點店內台詞泡泡（插手三選一） */
    public onBubbleTap: ((id: string) => void) | null = null;
    /** 回 true 時不自動冒泡（狀態卡開著） */
    public chatterBlocked: () => boolean = () => false;
    /** 小互動演出中：不冒台詞泡泡 */
    public quiet = false;

    constructor(parent: Node) {
        this.root = newUiNode('VenueFigures', parent);
        this.root.active = false;
    }

    /** 回傳實際會畫的角色 id（呼叫端據此隱藏它們原本的小圓點頭像） */
    public show(venueId: string, entries: readonly VenueFigureEntry[], rect: VenueFigureRect, portrait: boolean, slots: VenueSlotsFile, onTap: (id: string) => void, tr?: (key: string, zh: string) => string, plan?: ShopScenePlan): string[] {
        this.hide();
        if (entries.length === 0) return [];
        const bySortKey = new Map(entries.map((e) => [e.sortKey, e]));
        const placed = placeVenueFigures(slots, venueId, entries.map((e) => e.sortKey), portrait, rect.viewW ? rect as VenueArtRect : undefined);
        if (placed.length === 0) return [];
        const token = ++this.token;
        this.root.active = true;
        const viewW = rect.viewW ?? rect.w;
        this.viewHalfW = viewW / 2;
        this.portrait = portrait;
        const bubble = slots.bubbles?.[venueId];
        // 有兩人對話時由對話接管泡泡，背景泡泡不再冒
        const talks = plan?.talks ?? [];
        const realIdOf = new Map(entries.map((e) => [e.id, e.sortKey]));
        this.realIdOf = realIdOf;
        const doings = assignVenueDoings(venueId, placed.map((p) => bySortKey.get(p.id)?.id ?? p.id), plan?.acts ?? {}, (id) => isAdultId(realIdOf.get(id) ?? id));
        this.doings = doings;
        // placed 依 y 由小到大，第一位就是實際畫出的人中最遠的那位（只有一人就是他）
        const speaker = talks.length > 0 ? undefined : bySortKey.get(placed[0].id)?.id;
        // 先建：貼圖已快取時載入回呼可能立刻執行；下面每人依序插到它前面，所以泡泡永遠在最上層
        this.bubbleRoot = newUiNode('Bubbles', this.root);
        this.hitNormal = newUiNode('HitsNormal', this.root);
        this.hitDuty = newUiNode('HitsDuty', this.root);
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
                    const bottomY = footY - fh * fit.footDrop;
                    placeBox(node, left, bottomY, fw, fh);
                    const faceData = { bodies: (bodyScaleJson as unknown as ChibiBodyFile).bodies, faces: (faceBoxJson as unknown as VenueFaceData).faces };
                    this.faces.set(e.id, venueFaceRect(faceData, e.path, left, bottomY, fw, fh));
                    this.addHit(e, p.order, venueHitBox(figX, bottomY, fw, fh), onTap);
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
                    this.addNametag(e, group, figX, footY + fh * (1 - fit.footDrop), viewW, rect.h);
                    this.decorate(node, group, venueId, doings[e.id], { cx: figX, headY: footY + fh * (1 - fit.footDrop), fh }, p.order, token, e.jobIcon);
                    this.actIcons.set(e.id, group.children.filter((c) => c.name.indexOf('ActIcon') === 0));
                    if (bubble && e.id === speaker) this.chatter(e.id, tr ? tr(bubble.key, bubble.zh) : bubble.zh, token);
                });
            };
            const loadSeat = (): void => {
                resources.load(`${e.path}/texture`, Texture2D, (err, tex) => {
                    if (err || !tex || token !== this.token || !node.isValid) return;
                    tex.addRef();
                    this.textures.push(tex);
                    const f = new SpriteFrame();
                    f.texture = tex;
                    cropFace(f, e.path, tex);
                    node.getComponent(Sprite)!.spriteFrame = f;
                    const side = fh * SEAT_HEAD_FRAC;
                    const left = venueFigureClampLeft(cx - side / 2, side, viewW);
                    const mid = left + side / 2;
                    const tableTop = footY + fh * SEAT_TABLE_FRAC;
                    placeBox(node, left, tableTop - side * 0.12, side, side);
                    this.faces.set(e.id, { x: left, y: tableTop - side * 0.12, w: side, h: side });
                    this.addHit(e, p.order, venueHitBox(mid, tableTop - side * 0.12, side, side), onTap);
                    this.addTable(group, mid, footY, side, fh * SEAT_TABLE_FRAC);
                    group.active = true;
                    const headY = tableTop + side * 0.88;
                    this.figures.set(e.id, { cx: mid, headY, unit: rect.h });
                    this.addNametag(e, group, mid, headY, viewW, rect.h);
                    this.decorate(node, group, venueId, doings[e.id], { cx: mid, headY, fh }, p.order, token, e.jobIcon);
                    this.actIcons.set(e.id, group.children.filter((c) => c.name.indexOf('ActIcon') === 0));
                    if (bubble && e.id === speaker) this.chatter(e.id, tr ? tr(bubble.key, bubble.zh) : bubble.zh, token);
                });
            };
            if (e.seated) { loadSeat(); continue; }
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
                this.faces.set(e.id, { x: bodyX - fh * 0.25, y: footY + fh * 0.55, w: fh * 0.5, h: fh * 0.45 });
                node.getComponent(Sprite)!.enabled = false; // 只留點擊範圍，不畫白方塊
                this.addHit(e, p.order, venueHitBox(bodyX, footY - footOff, bw, bh), onTap);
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
                this.addNametag(e, group, bodyX, footY + fh, viewW, rect.h);
                this.decorate(view.node, group, venueId, doings[e.id], { cx: bodyX, headY: footY + fh, fh }, p.order, token, e.jobIcon);
                    this.actIcons.set(e.id, group.children.filter((c) => c.name.indexOf('ActIcon') === 0));
                if (bubble && e.id === speaker) this.chatter(e.id, tr ? tr(bubble.key, bubble.zh) : bubble.zh, token);
            });
        }
        if (talks.length > 0) this.startTalk(talks[0], tr, token);
        return shown;
    }

    /**
     * 加一個透明點擊節點（不畫）。當班武將放在 HitsDuty，一般人放在 HitsNormal，後者在下；
     * 同層依 order 排（較靠前的人在上）。點擊回呼只在這個節點上接，圖本身不接。
     */
    private addHit(e: VenueFigureEntry, order: number, box: VenueHitBox, onTap: (id: string) => void): void {
        const parent = e.jobIcon ? this.hitDuty : this.hitNormal;
        if (!parent?.isValid) return;
        const n = makeBox(parent, 'Hit', new Color(0, 0, 0, 0));
        n.getComponent(Sprite)!.enabled = false;
        placeBox(n, box.x, box.y, box.w, box.h);
        const hit = { id: e.id, duty: !!e.jobIcon, box, order };
        if (hit.duty) this.hits.unshift(hit); else this.hits.push(hit);
        this.hitOrder.set(n, order);
        const idx = parent.children.findIndex((c) => c !== n && (this.hitOrder.get(c) ?? 0) > order);
        if (idx >= 0) n.setSiblingIndex(idx);
        n.on(Node.EventType.TOUCH_START, () => undefined);
        n.on(Node.EventType.TOUCH_END, (ev?: EventTouch) => onTap(this.tapTarget(e.id, ev)));
        this.placeReserves(onTap);
        this.raiseOverlay();
    }

    private placeReserves(onTap: (id: string) => void): void {
        for (const n of this.reserveNodes) { this.hitOrder.delete(n); if (n.isValid) { n.removeFromParent?.(); n.destroy(); } }
        this.reserveNodes = venueHitReserves(this.hits).map((r) => {
            const n = makeBox(this.hitDuty!, 'HitOwn', new Color(0, 0, 0, 0));
            n.getComponent(Sprite)!.enabled = false;
            placeBox(n, r.box.x, r.box.y, r.box.w, r.box.h);
            this.hitOrder.set(n, Number.MAX_SAFE_INTEGER);
            n.on(Node.EventType.TOUCH_START, () => undefined);
            n.on(Node.EventType.TOUCH_END, (ev?: EventTouch) => onTap(this.tapTarget(r.id, ev)));
            return n;
        });
    }

    /** 收到觸控的是最上層的框；實際點到誰依 pickVenueHit（框座標＝本層座標） */
    private tapTarget(fallback: string, ev?: EventTouch): string {
        const ui = this.root.getComponent(UITransform);
        const at = ev?.getUILocation?.();
        if (!ui || !at) return fallback;
        const p = ui.convertToNodeSpaceAR(new Vec3(at.x, at.y, 0));
        return pickVenueHit(this.hits, p.x, p.y) ?? fallback;
    }

    /** 臉的矩形（畫面座標，含鏡頭上移） */
    public faceRects(): VenueHitBox[] {
        const dy = this.root.isValid ? this.root.position?.y ?? 0 : 0;
        return Array.from(this.faces.values(), (f) => ({ x: f.x, y: f.y + dy, w: f.w, h: f.h }));
    }

    /** 畫面座標（中心為原點、含鏡頭上移）點到誰；沒點到回 null */
    public pickAt(x: number, y: number): string | null {
        const dy = this.root.isValid ? this.root.position?.y ?? 0 : 0;
        return pickVenueHit(this.hits, x, y - dy);
    }

    /** 點擊框與泡泡移到人的上層（人之間的前後順序不動） */
    private raiseOverlay(): void {
        const top = (): number => this.root.children.length - 1;
        if (this.hitNormal?.isValid) this.hitNormal.setSiblingIndex(top());
        if (this.hitDuty?.isValid) this.hitDuty.setSiblingIndex(top());
        if (this.bubbleRoot?.isValid) this.bubbleRoot.setSiblingIndex(top());
    }

    /** 座位前的小桌：遮住大頭圖以下的位置 */
    /** 店內名牌：與大街同一套畫法；cx、headY＝這人的站位與頭頂，名牌先放在頭上再由 layoutNametags 錯開 */
    private addNametag(e: VenueFigureEntry, group: Node, cx: number, headY: number, viewW: number, unit: number): void {
        if (!e.name) return;
        const node = newUiNode('Nametag', group);
        const size = drawNameTag(node, e.name, TAG_FS, !!e.isTarget);
        const css = unitsPerCss(viewW, unit);
        const k = (STREET_NAME_CSS * css) / TAG_FS;
        node.setScale(k, k, 1);
        this.nametags.push({ node, cx, headY, w: size.w * k, h: size.h * k, lift: (size.h + size.gap) * k, k });
        this.layoutNametags();
    }

    /** 名牌避讓：逐一往上推開彼此與說話泡泡（純函式 separateNametags） */
    private layoutNametags(): void {
        this.nametags = this.nametags.filter((t) => t.node.isValid);
        const avoid: NametagRect[] = [];
        const b = this.bubble;
        const bt = b?.isValid ? b.getComponent(UITransform) : null;
        if (b && bt) avoid.push({ id: 'bubble', x: b.position.x, y: b.position.y, w: bt.width, h: bt.height });
        const boxes: NametagRect[] = this.nametags.map((t, i) => ({ id: String(i), x: t.cx - t.w / 2, y: t.headY + t.k * 2, w: t.w, h: t.h }));
        const out = separateNametags(boxes, avoid, 0);
        for (let i = 0; i < this.nametags.length; i++) {
            const t = this.nametags[i];
            t.node.setPosition(t.cx, out[i].y + t.lift, 0);
        }
    }

    private addTable(group: Node, cx: number, footY: number, side: number, h: number): void {
        const n = newUiNode('Table', group);
        n.setPosition(cx, footY, 0);
        const g = n.addComponent(Graphics);
        const w = side * 1.15;
        g.fillColor = hexToColor(TABLE_HEX.body);
        g.roundRect(-w * 0.36, 0, w * 0.72, h * 0.8, h * 0.12);
        g.fill();
        g.fillColor = hexToColor(TABLE_HEX.top);
        g.strokeColor = hexToColor(TABLE_HEX.edge);
        g.lineWidth = 3;
        g.roundRect(-w / 2, h * 0.68, w, h * 0.32, h * 0.12);
        g.fill();
        g.stroke();
        g.strokeColor = hexToColor(TABLE_HEX.gold);
        g.lineWidth = 1.5;
        // 金線：桌面內側一圈細線（只描邊、不算自畫底；圓角用 quadraticCurveTo 畫）
        const gx0 = -w / 2 + 3, gx1 = w / 2 - 3, gy0 = h * 0.68 + 3, gy1 = h - 3, gr = h * 0.1;
        g.moveTo(gx0 + gr, gy0);
        g.lineTo(gx1 - gr, gy0);
        g.quadraticCurveTo(gx1, gy0, gx1, gy0 + gr);
        g.lineTo(gx1, gy1 - gr);
        g.quadraticCurveTo(gx1, gy1, gx1 - gr, gy1);
        g.lineTo(gx0 + gr, gy1);
        g.quadraticCurveTo(gx0, gy1, gx0, gy1 - gr);
        g.lineTo(gx0, gy0 + gr);
        g.quadraticCurveTo(gx0, gy0, gx0 + gr, gy0);
        g.stroke();
    }

    /**
     * 店內動作（程式動畫）：打鐵＝上下敲；練武＝左右出招；喝酒、吃東西＝舉杯搖晃；聊天、下棋＝點頭；端茶、買東西＝小步側移。
     * 動作掛在身體節點上（只動位置或角度，不碰呼吸的縮放）；頭上放一個動作圖示。
     */
    private decorate(target: Node, group: Node, venueId: string, act: VenueDoing | undefined, at: { cx: number; headY: number; fh: number }, order: number, token: number, jobIcon?: string): void {
        if (!target.isValid) return;
        if (jobIcon) this.addActIcon(group, jobIcon, at, token);
        if (!act) return;
        const amp = at.fh * 0.03;
        const phase = order * 0.3;
        this.bodies.push(target); // hide() 會停掉這裡的 tween
        if (act === 'smith') {
            tween(target).delay(phase).by(0.2, { position: new Vec3(0, -amp, 0) }, { easing: 'quadOut' }).by(0.2, { position: new Vec3(0, amp, 0) }, { easing: 'quadIn' }).delay(0.5).union().repeatForever().start();
        } else if (act === 'drill') {
            tween(target).delay(phase).by(0.18, { position: new Vec3(amp * 1.5, 0, 0) }, { easing: 'quadOut' }).by(0.3, { position: new Vec3(-amp * 1.5, 0, 0) }, { easing: 'quadIn' }).delay(0.7).union().repeatForever().start();
        } else if (act === 'drink' || act === 'eat') {
            tween(target).delay(phase).to(0.6, { eulerAngles: new Vec3(0, 0, 5) }, { easing: 'sineInOut' }).to(0.6, { eulerAngles: new Vec3(0, 0, -5) }, { easing: 'sineInOut' }).to(0.3, { eulerAngles: new Vec3(0, 0, 0) }).delay(0.6).union().repeatForever().start();
        } else if (act === 'chat' || act === 'chess') {
            tween(target).delay(phase).by(0.5, { position: new Vec3(0, amp * 0.6, 0) }, { easing: 'sineInOut' }).by(0.5, { position: new Vec3(0, -amp * 0.6, 0) }, { easing: 'sineInOut' }).delay(1.4).union().repeatForever().start();
        } else {
            tween(target).delay(phase).by(0.7, { position: new Vec3(amp, 0, 0) }, { easing: 'sineInOut' }).by(0.7, { position: new Vec3(-amp, 0, 0) }, { easing: 'sineInOut' }).delay(0.5).union().repeatForever().start();
        }
        const icon = venueDoingIcon(venueId, act);
        if (icon && !jobIcon) this.addActIcon(group, icon, at, token);
        const prop = venueDoingProp(venueId, act);
        if (prop) this.addProp(group, prop, at, amp, phase, token);
    }

    /** 持物／桌上道具：蓋在身體前面；站著的人身前補一張小桌，手上的東西跟著上下晃 */
    private addProp(group: Node, prop: VenueDoingProp, at: { cx: number; headY: number; fh: number }, amp: number, phase: number, token: number): void {
        if (!prop.icon) return; // 吃東西：不畫桌子與白碗
        const seated = !!group.getChildByName('Table');
        const footY = group.getChildByName('Shadow')?.position.y ?? at.headY - at.fh;
        const onTable = prop.on === 'table';
        const s = at.fh * (onTable ? TABLE_PROP_FRAC : HAND_PROP_FRAC);
        const tableTop = footY + at.fh * (seated ? SEAT_TABLE_FRAC : PROP_TABLE_FRAC);
        if (onTable && !seated) this.addTable(group, at.cx, footY, s, at.fh * PROP_TABLE_FRAC);
        const half = this.viewHalfW - s / 2;
        const x = Math.max(-half, Math.min(half, onTable ? at.cx : at.cx + at.fh * 0.2));
        const y = onTable ? tableTop - s * 0.18 : footY + at.fh * 0.22;
        const n = this.addImage(group, 'Prop', prop.icon, x - s / 2, y, s, token);
        if (!onTable) {
            this.bodies.push(n);
            tween(n).delay(phase).by(0.3, { position: new Vec3(0, amp * 1.6, 0) }, { easing: 'sineInOut' }).by(0.3, { position: new Vec3(0, -amp * 1.6, 0) }, { easing: 'sineInOut' }).delay(0.5).union().repeatForever().start();
        }
    }

    /** 碗筷（沒有現成圖，先用簡筆畫）；cx 為碗中心、y 為桌面 */
    private addBowl(group: Node, cx: number, y: number, s: number): Node {
        const n = newUiNode('Bowl', group);
        n.setPosition(cx, y, 0);
        const g = n.addComponent(Graphics);
        const r = s * 0.32;
        g.fillColor = lifeColor('lifeWhite');
        g.strokeColor = lifeColor('lifeInk');
        g.lineWidth = Math.max(2, s * 0.03);
        g.moveTo(-r, r * 0.85);
        g.bezierCurveTo(-r, -r * 0.3, r, -r * 0.3, r, r * 0.85);
        g.close();
        g.fill();
        g.stroke();
        g.strokeColor = lifeWoodColor();
        g.lineWidth = Math.max(3, s * 0.045);
        g.moveTo(-r * 0.2, r * 0.95);
        g.lineTo(r * 1.35, r * 1.6);
        g.moveTo(r * 0.1, r * 0.9);
        g.lineTo(r * 1.5, r * 1.25);
        g.stroke();
        return n;
    }

    /** 一張 resources 小圖（左下角 x, y、邊長 s）；載不到就不畫 */
    private addImage(group: Node, name: string, path: string, x: number, y: number, s: number, token: number): Node {
        const n = makeBox(group, name, new Color(255, 255, 255, 255));
        placeBox(n, x, y, s, s);
        const sp = n.getComponent(Sprite)!;
        sp.enabled = false; // 圖還沒到之前不畫白方塊
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            if (err || !tex || token !== this.token || !n.isValid) return;
            tex.addRef();
            this.textures.push(tex);
            const f = new SpriteFrame();
            f.texture = tex;
            sp.spriteFrame = f;
            sp.enabled = true;
        });
        return n;
    }

    /**
     * 圓形選單的「一起吃飯／切磋」演出（約兩秒）：吃飯＝身前擺桌、兩副碗筷輪流起落、人點頭；
     * 切磋＝兩把劍交擊、人左右出招、交擊處冒星。沒畫出來的人回 false。
     */
    public playPair(id: string, act: 'eat' | 'spar'): boolean {
        const f = this.figures.get(id);
        const group = this.root.isValid ? this.root.getChildByName(`Fig_${id}`) : null;
        if (!f || !group?.isValid) return false;
        this.stopPair();
        const footY = group.getChildByName('Shadow')?.position.y ?? f.headY - f.unit * 0.3;
        const h = f.headY - footY;
        const half = Math.max(0, this.viewHalfW - h * 0.36);
        const cx = Math.max(-half, Math.min(half, f.cx));
        const fx = newUiNode('PairFx', this.root);
        if (this.bubbleRoot?.isValid) fx.setSiblingIndex(this.bubbleRoot.getSiblingIndex()); // 泡泡仍蓋在最上層
        this.pair = { fx, group };
        const emote = (name: CityEmote, x: number, y: number, r: number): Node => {
            const n = newUiNode(`Pair_${name}`, fx);
            n.setPosition(x, y, 0);
            const g = n.addComponent(Graphics);
            g.fillColor = lifeColor('lifeWhite', 235);
            g.circle(0, 0, r * 1.3);
            g.fill();
            paintCityEmote(newUiNode('Emote', n).addComponent(Graphics), name, r);
            return n;
        };
        /** 同一段動作重複 PAIR_BEATS 次（不用無限循環，時間到自己停） */
        const beats = (n: Node, step: (t: ReturnType<typeof tween>) => ReturnType<typeof tween>, delay = 0): void => {
            let t = tween(n).delay(delay) as ReturnType<typeof tween>;
            for (let i = 0; i < PAIR_BEATS; i++) t = step(t);
            t.start();
        };
        const bob = (n: Node, delay: number, by: Vec3, sec: number): void => beats(n, (t) =>
            t.by(sec, { position: by }, { easing: 'quadOut' }).by(sec, { position: new Vec3(-by.x, -by.y, 0) }, { easing: 'quadIn' }), delay);
        if (act === 'eat') {
            const tableH = h * PROP_TABLE_FRAC;
            this.addTable(fx, cx, footY, h * 0.6, tableH);
            const s = h * 0.34;
            bob(this.addBowl(fx, cx - h * 0.19, footY + tableH, s), 0, new Vec3(0, h * 0.09, 0), 0.22);
            bob(this.addBowl(fx, cx + h * 0.15, footY + tableH, s), 0.22, new Vec3(0, h * 0.09, 0), 0.22);
            emote('hungry', cx + h * 0.3, f.headY - h * 0.12, h * 0.11);
            bob(group, 0, new Vec3(0, -h * 0.03, 0), 0.22);
        } else {
            const y = footY + h * 0.36;
            for (const side of [-1, 1]) {
                const sword = this.addSword(fx, cx + side * h * 0.3, y, h * 0.42, side);
                beats(sword, (t) => t.to(0.18, { eulerAngles: new Vec3(0, 0, side * 52), position: new Vec3(cx + side * h * 0.22, y, 0) }, { easing: 'quadIn' })
                    .to(0.26, { eulerAngles: new Vec3(0, 0, side * 8), position: new Vec3(cx + side * h * 0.3, y, 0) }, { easing: 'quadOut' }));
            }
            const spark = emote('starry', cx, y + h * 0.28, h * 0.12);
            spark.setScale(0, 0, 1);
            beats(spark, (t) => t.to(0.18, { scale: new Vec3(1.2, 1.2, 1) }, { easing: 'quadIn' }).to(0.26, { scale: new Vec3(0.2, 0.2, 1) }));
            emote('exclaim', cx + h * 0.3, f.headY - h * 0.08, h * 0.1);
            beats(group, (t) => t.by(0.18, { position: new Vec3(h * 0.08, 0, 0) }, { easing: 'quadIn' }).by(0.26, { position: new Vec3(-h * 0.08, 0, 0) }, { easing: 'quadOut' }));
        }
        tween(fx).delay(PAIR_SEC).call(() => this.stopPair()).start();
        return true;
    }

    /** 直立的劍（原點在握把）；side 決定往哪邊斜 */
    private addSword(parent: Node, x: number, y: number, len: number, side: number): Node {
        const n = newUiNode('Sword', parent);
        n.setPosition(x, y, 0);
        n.setRotationFromEuler(0, 0, side * 8);
        const g = n.addComponent(Graphics);
        const w = len * 0.09;
        g.fillColor = lifeColor('lifeWhite');
        g.strokeColor = lifeColor('lifeInk');
        g.lineWidth = Math.max(2, len * 0.03);
        g.moveTo(-w, 0);
        g.lineTo(-w, len * 0.82);
        g.lineTo(0, len);
        g.lineTo(w, len * 0.82);
        g.lineTo(w, 0);
        g.close();
        g.fill();
        g.stroke();
        g.strokeColor = lifeWoodColor();
        g.lineWidth = Math.max(4, len * 0.09);
        g.moveTo(-w * 2.6, 0);
        g.lineTo(w * 2.6, 0);
        g.moveTo(0, 0);
        g.lineTo(0, -len * 0.22);
        g.stroke();
        return n;
    }

    /** 收掉上一場演出，人回原位 */
    private stopPair(): void {
        const p = this.pair;
        this.pair = null;
        if (!p) return;
        Tween.stopAllByTarget(p.group);
        if (p.group.isValid) p.group.setPosition(0, 0, 0);
        if (!p.fx.isValid) return;
        for (const c of p.fx.children) Tween.stopAllByTarget(c);
        Tween.stopAllByTarget(p.fx);
        p.fx.destroy();
    }

    /** 這個人正在做什麼（沒畫出來回 undefined） */
    public doingOf(id: string): VenueDoing | undefined { return this.figures.has(id) ? this.doings[id] : undefined; }

    /** 目前畫出來的人 */
    public shownIds(): string[] { return Array.from(this.figures.keys()); }

    /** 給小互動用的演員；沒畫出來回 null */
    public stageActor(id: string): MiniStageActor | null {
        const f = this.figures.get(id);
        const group = this.root.isValid ? this.root.getChildByName(`Fig_${id}`) : null;
        const body = group?.getChildByName('Body');
        if (!f || !group || !body) return null;
        const size = Math.round(f.unit * 0.055);
        const h = f.unit * 0.22;
        let mark: Node | null = null;
        let moving = false;
        return {
            bubbleAt: () => {
                if (!group.isValid) return null;
                if (!mark?.isValid) {
                    mark = newUiNode('MiniMark', group);
                    mark.setPosition(f.cx, f.headY, 0);
                }
                return { node: mark, topY: 4, size };
            },
            pose: (pose, facing) => {
                if (!group.isValid || !body.isValid) return;
                if (pose && !moving) { moving = true; Tween.stopAllByTarget(body); }
                const p = pose ?? REST_POSE;
                group.setPosition(p.dx * h * 0.4 * facing, p.dy * h, 0);
                body.setScale(p.sx, p.sy, 1);
                body.setRotationFromEuler(0, p.away ? 180 : 0, 0);
                if (!pose && moving) { moving = false; this.breathe(body, 0); }
                if (!pose && mark?.isValid) mark.destroy();
            },
        };
    }

    /** 店內台詞泡泡正掛著 */
    public get talking(): boolean { return !!this.bubble?.isValid; }

    /** 頭上說話泡泡的錨點：掛在最上層的泡泡容器，不被別人的身體蓋住。沒畫出來的人回 null */
    public speechAnchor(id: string): Node | null {
        const f = this.figures.get(id);
        const root = this.bubbleRoot;
        if (!f || !root?.isValid) return null;
        const name = `Speech_${id}`;
        const mark = root.getChildByName(name) ?? newUiNode(name, root);
        mark.setPosition(f.cx, f.headY, 0);
        return mark;
    }

    /** 兩人誰在左邊：回傳 a 面向 b 的方向 */
    public facingOf(a: string, b: string): 1 | -1 {
        return (this.figures.get(a)?.cx ?? 0) <= (this.figures.get(b)?.cx ?? 0) ? 1 : -1;
    }

    /** 人物點擊框（畫面座標，含鏡頭上移）；當班武將排前面 */
    public hitRects(): { id: string; x: number; y: number; w: number; h: number }[] {
        const dy = this.root.isValid ? this.root.position?.y ?? 0 : 0;
        return [...venueHitReserves(this.hits), ...this.hits].map((t) => ({ id: t.id, x: t.box.x, y: t.box.y + dy, w: t.box.w, h: t.box.h }));
    }

    /**
     * 開卡時人物鏡頭上移讓位（傳 null 復位），回傳上移量；底下露出的空帶補暗色地面（被卡與鈕蓋住大半）。
     */
    public lift(blockTop: number | null): number {
        if (!this.root.isValid) return 0;
        this.root.getChildByName('LiftFloor')?.destroy();
        const list: { footY: number; headY: number }[] = [];
        let unit = 0;
        this.figures.forEach((f, id) => {
            const footY = this.root.getChildByName(`Fig_${id}`)?.getChildByName('Shadow')?.position.y;
            if (footY === undefined) return;
            unit = f.unit;
            list.push({ footY, headY: f.headY });
        });
        const dy = blockTop === null ? 0 : venueLiftDy(unit, list, blockTop);
        this.root.setPosition(0, dy, 0);
        if (dy > 0) {
            const floor = newUiNode('LiftFloor', this.root);
            floor.setSiblingIndex(0);
            const g = floor.addComponent(Graphics);
            g.fillColor = hexToColor(String(tokens.colors.surfaceMidGray));
            g.rect(-this.viewHalfW, -unit / 2 - dy, this.viewHalfW * 2, dy);
            g.fill();
        }
        return dy;
    }

    /** 頭頂位置（畫面中心為原點）與身高基準；沒畫出來回 null */
    public anchorOf(id: string): { x: number; headY: number; unit: number } | null {
        const f = this.figures.get(id);
        return f ? { x: f.cx, headY: f.headY, unit: f.unit } : null;
    }

    /** 頭上的動作圖示（白底圓牌＋現有小圖） */
    private addActIcon(group: Node, icon: string, at: { cx: number; headY: number; fh: number }, token: number): void {
        const s = at.fh * ACT_ICON_FRAC * (this.portrait ? PORTRAIT_HEAD_SCALE : 1);
        const y = at.headY + at.fh * ACT_ICON_LIFT;
        const back = newUiNode('ActIconPlate', group);
        back.setPosition(at.cx, y + s / 2, 0);
        const g = back.addComponent(Graphics);
        g.fillColor = lifeColor('lifeWhite', 235);
        g.strokeColor = lifeWoodColor();
        g.lineWidth = Math.max(2, s * 0.05);
        g.circle(0, 0, s * 0.56);
        g.fill();
        g.stroke();
        this.addImage(group, 'ActIcon', icon, at.cx - s / 2, y, s, token);
    }

    /** 兩人面對面輪流冒泡：A 說、隔一拍 B 說，循環；換店或離開（token 變了）就停 */
    private startTalk(talk: ShopSceneTalk, tr: ((key: string, zh: string) => string) | undefined, token: number): void {
        const root = this.bubbleRoot;
        if (token !== this.token || !root?.isValid) return;
        const seq: [string, string][] = [
            [talk.aId, tr ? tr(talk.keyA, talk.textA) : talk.textA],
            [talk.bId, tr ? tr(talk.keyB, talk.textB) : talk.textB],
        ];
        const step = (i: number): void => {
            if (token !== this.token) return;
            const [id, text] = seq[i % 2];
            this.say(id, text);
            const r = this.bubbleRoot;
            if (!r?.isValid) return;
            tween(r).delay(BUBBLE_SEC + TALK_IDLE_SEC).call(() => step(i + 1)).start();
        };
        tween(root).delay(TALK_START_SEC).call(() => step(0)).start();
    }

    /** 沒有人在店裡時的一句說明（畫在可見畫面底部小條，泡泡樣式）；hide 時一併收掉 */
    public showHint(text: string, rect: VenueFigureRect, avoid: readonly FindRect[] = []): void {
        this.hide();
        if (!text) return;
        this.root.active = true;
        const font = Math.round(rect.h * 0.03);
        const { x, y, w, h } = hintBoxRect(rect, text, avoid);
        const box = newUiNode('Hint', this.root);
        placeBox(box, x, y, w, h);
        const g = box.addComponent(Graphics);
        g.fillColor = BUBBLE_FILL;
        g.strokeColor = BUBBLE_EDGE;
        g.lineWidth = 2;
        g.roundRect(0, 0, w, h, h * 0.3);
        g.fill();
        g.stroke();
        const lb = makeLabel(box, 'Text', font, BUBBLE_TEXT);
        lb.string = text;
        fitLabel(lb, w, h, font * 0.5);
    }

    /** 讓店內某人頭上冒一句話，seconds 秒後消失；新的一句會取代舊的。沒畫出來的人回 false */
    private realIdOf = new Map<string, string | undefined>();

    public say(id: string, text: string, seconds = BUBBLE_SEC): boolean {
        const f = this.figures.get(id);
        const root = this.bubbleRoot;
        // 店內小人泡泡的年齡閘
        if (!f || !root?.isValid || !text || this.quiet || isLineBlockedFor(this.realIdOf.get(id) ?? id, text)) return false;
        this.clearBubble();
        const base = f.unit * 0.03;
        // 直拿縮成六成，但不小於 12 css px
        const font = Math.round(this.portrait ? Math.max(base * PORTRAIT_HEAD_SCALE, 12 * unitsPerCss(this.viewHalfW * 2, f.unit)) : base);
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
        this.layoutNametags();
        this.quietIcons = this.actIcons.get(id) ?? [];
        for (const n of this.quietIcons) if (n.isValid) n.active = false;
        box.on?.(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; });
        box.on?.(Node.EventType.TOUCH_END, (e: EventTouch) => { e.propagationStopped = true; this.onBubbleTap?.(id); });
        tween(box).delay(seconds).call(() => { if (this.bubble === box) this.clearBubble(); }).start();
        return true;
    }

    /** 店內背景泡泡：說一次、停幾秒、再說；換店或離開（token 變了）就停 */
    /** 收掉目前的泡泡 */
    public hush(): void {
        this.clearBubble();
    }

    private chatter(id: string, text: string, token: number): void {
        const root = this.bubbleRoot;
        if (token !== this.token || !root?.isValid) return;
        if (!this.bubble && !this.chatterBlocked()) this.say(id, text); // 有人正在說話就讓他說完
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
        for (const n of this.quietIcons) if (n.isValid) n.active = true;
        this.quietIcons = [];
        if (!b) return;
        Tween.stopAllByTarget(b);
        if (b.isValid) b.destroy();
        this.layoutNametags();
    }

    public hide(): void {
        this.token++;
        this.stopPair();
        // 根節點可能已先被銷毀（children 為 null）：節點操作只在有效時做，貼圖仍照樣放掉
        const alive = this.root.isValid;
        if (alive) this.root.active = false;
        this.clearBubble();
        this.nametags = [];
        if (this.bubbleRoot) Tween.stopAllByTarget(this.bubbleRoot);
        this.bubbleRoot = null;
        this.hitNormal = null;
        this.hitDuty = null;
        this.hitOrder.clear();
        for (const b of this.bodies) Tween.stopAllByTarget(b);
        this.bodies.length = 0;
        const walks = this.walkViews;
        this.walkViews = [];
        for (const w of walks) w.destroy(); // 先拆格圖節點，再動根節點
        this.figures.clear();
        this.actIcons.clear();
        this.hits = [];
        this.reserveNodes = [];
        this.faces.clear();
        if (alive) this.root.setPosition(0, 0, 0);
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
