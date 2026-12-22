/**
 * SeasonParadeLayer — 季末天下演出畫面（PROG-2-12403）。
 *
 * - 本季事件同時在地圖上動（行軍、結盟、來犯、災害、豐收），說明自動輪播；輪到的那件全亮，其他淡到六成但繼續動。
 * - 上方標題列顯示輪到哪位諸侯（頭像、旗色、「的行動　n／N」）；點一下快轉到下一則。
 * - 演完出「這一季發生的事」清單，高度跟內容走。
 * 只做顯示：不改勢力模擬與勝負，季節結算不等演出。畫面尺寸用「螢幕點」設計，再乘每點的設計單位。
 */
import { BlockInputEvents, Color, Graphics, Label, Layers, Node, Sprite, UIOpacity, UITransform } from 'cc';
import { buildParade, PARADE_TEXTS, type Parade, type ParadeInput, type ParadeItem } from '../../core/world/SeasonParade';
import { createCaptureTracker, type CaptureTracker } from '../../core/world/SeasonShowCityCapture';
import { getParadeAboutYou } from '../../core/world/ParadeAboutYou';
import { ownerChangeFxOn, PROVINCE_NOTICE_SEC, type ProvinceFlip } from '../../core/world/OwnerChangeFx';
import type { ShowScript } from '../../core/world/SeasonShowStage';
import { destroyAlive, isAlive, runAllSafely } from '../../core/world/SafeTeardown';
import type { SeasonShowStartOptions } from './SeasonShowLayer';
import type { WorldGeo } from './anim/WorldMapContracts';
import { cityName } from './anim/WorldMapCityNames';
import { cityZhFallback } from '../../core/world/CityZhNames';
import { nationName } from './anim/WorldMapNationNames';
import { WorldMapFaces } from './anim/WorldMapQFaces';
import { tr } from './anim/WorldMapI18n';

export interface SeasonParadeHost {
    /** 面板根（全螢幕；標題、清單掛在這） */
    root: Node;
    /** 地圖內容（箭頭、泡泡掛在這，跟著縮放平移） */
    content: Node;
    mapW: number;
    mapH: number;
    geo(): WorldGeo | null;
    mapScale(): number;
    unitsPerPt(): number;
    /** 面板大小、標題列高、右上 ✕ 的中心 x／y 與寬（面板座標） */
    frame(): { W: number; H: number; barH: number; closeX: number; closeY: number; closeW: number };
    /** 城 id → 持有者 */
    owners(): ReadonlyMap<string, { readonly colorHex: string; readonly nationId?: string }>;
    /** 把地圖內容座標 (x, y) 平移到畫面中央（超出邊界時夾住） */
    centerOn(x: number, y: number): void;
    panNow(): { x: number; y: number };
    /** 演出中面板自己的按鈕與標題收起來 */
    setShowing(on: boolean): void;
    /** 玩家在清單按「完成」 */
    done(): void;
    resetView(): void;
}

/** 部族寨城（來犯箭頭的起點） */
export const TRIBE_CAMPS: Readonly<Record<string, string>> = {
    xiongnu: 'meixi', qiang: 'qiangying', nanman: 'nanzhai', wuhuan: 'liucheng', xianbei: 'xianbeizhai', shanyue: 'shanyuezhai',
};
const TRIBE_ZH: Readonly<Record<string, string>> = { xiongnu: '匈奴', qiang: '羌', nanman: '南蠻', wuhuan: '烏桓', xianbei: '鮮卑', shanyue: '山越' };
/** 範例資料用的君主 id → 名字 */
const RULER_ZH: Readonly<Record<string, string>> = {
    cao_cao: '曹操', liu_bei: '劉備', sun_quan: '孫權', yuan_shao: '袁紹', liu_zhang: '劉璋', ma_teng: '馬騰', lu_bu: '呂布',
    meng_huo: '孟獲', dong_zhuo: '董卓', sun_jian: '孫堅', liu_biao: '劉表', gong_sun_zan: '公孫瓚', gongsun_zan: '公孫瓚',
    tao_qian: '陶謙', kong_rong: '孔融',
};

const UI_TEXTS: Readonly<Record<string, string>> = {
    'season_show.parade.turn': '{name}的行動　{n}／{total}',
    'season_show.parade.world': '天下大事　{n}／{total}',
    'season_show.parade.skip': '全部略過',
    'season_show.parade.hint': '點一下看下一則',
    'season_show.parade.listTitle': '這一季發生的事',
    'season_show.parade.mine': '與你有關',
    'season_show.parade.replay': '重看',
    'season_show.parade.done': '完成',
    'season_show.parade.quiet': '這一季天下無事',
    'season_show.parade.worldGroup': '天下',
    'season_show.parade.provinceFlip': '{p}易主：{a} → {b}',
    'season_show.parade.provinceTaken': '{p}歸{b}所有',
    'season_show.parade.ownerCount': '本季易主 {n} 城',
};

const ICON_ZH: Readonly<Record<ParadeItem['type'], string>> = {
    attack: '戰', ally: '盟', truce: '和', raid: '掠', disaster: '災', good: '豐', trade: '商', envoy: '使', other: '事',
};
const TYPE_HEX: Readonly<Record<ParadeItem['type'], string>> = {
    attack: '#b8322a', ally: '#2f6fb8', truce: '#4f8a5b', raid: '#8a3f9a', disaster: '#6a4a3a', good: '#b88a24', trade: '#1f7f7a', envoy: '#3f5fa0', other: '#6f6458',
};

/** 其他事件淡到六成 */
const DIM_ALPHA = 153;
const PAN_SEC = 0.5;
const INK = new Color(40, 26, 16, 255);
const PAPER = new Color(248, 236, 205, 250);
const CREAM = new Color(255, 244, 220, 255);
const BROWN = new Color(70, 52, 36, 245);
const GOLD = new Color(214, 188, 128, 255);

function t(key: string): string {
    return tr(key, UI_TEXTS[key] ?? PARADE_TEXTS[key] ?? key);
}

function fill(s: string, p: Record<string, string | number>): string {
    return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m));
}

function hex(h: string, a = 255): Color {
    const n = parseInt(h.replace('#', ''), 16);
    return Number.isFinite(n) ? new Color((n >> 16) & 255, (n >> 8) & 255, n & 255, a) : new Color(120, 110, 95, a);
}

function mk(parent: Node, name: string, w = 0, h = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform).setContentSize(w, h);
    parent.addChild(n);
    return n;
}

function label(parent: Node, text: string, size: number, x: number, y: number, color: Color, anchorX = 0.5): Label {
    const n = mk(parent, 'label');
    n.getComponent(UITransform)!.setAnchorPoint(anchorX, 0.5);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = size;
    l.lineHeight = size + 4;
    l.color = color;
    n.setPosition(x, y, 0);
    return l;
}

/** 估字寬（中文 1、英數 0.6）。 */
function textW(s: string, size: number): number {
    let w = 0;
    for (const ch of s) w += ch.charCodeAt(0) > 255 ? 1 : 0.6;
    return w * size;
}

function panel(g: Graphics, x: number, y: number, w: number, h: number, fillColor: Color, stroke: Color, r = 8, line = 2): void {
    g.fillColor = fillColor;
    g.strokeColor = stroke;
    g.lineWidth = line;
    g.roundRect(x, y, w, h, r);
    g.fill();
    g.stroke();
}

interface Actor {
    readonly item: ParadeItem;
    readonly node: Node;
    readonly gfx: Graphics;
    readonly mover: Node;
    readonly a: { x: number; y: number } | null;
    readonly b: { x: number; y: number };
    readonly color: Color;
}

export class SeasonParadeLayer {
    private readonly _host: SeasonParadeHost;
    private readonly _faces = new WorldMapFaces();
    private _world: Node | null = null;
    private _ui: Node | null = null;
    private _bubble: Node | null = null;
    private _face: Sprite | null = null;
    private _faceLord = '';
    private _actors: Actor[] = [];
    /** 城名標籤：同一座城只有一個（城 id → 節點） */
    private _tags = new Map<string, Node>();
    private _parade: Parade | null = null;
    private _opts: SeasonShowStartOptions | null = null;
    private _captures: CaptureTracker | null = null;
    private _step = -1;
    private _t = 0;
    private _clock = 0;
    private _listing = false;
    /** onFinish 只叫一次（重看完不再叫） */
    private _finished = false;
    private _panFrom = { x: 0, y: 0 };
    private _panTo: { x: number; y: number } | null = null;
    private _lastSize = '';
    private _destroyed = false;
    /** 這一步要跳的整州易主通知（州 id → 內容），泡泡畫好後才擺，避免互相蓋住 */
    private _flips = new Map<string, { flip: ProvinceFlip; name: string; x: number; y: number }>();
    /** 這一步已經跳出來的通知內容；轉向或縮放重建畫面後照樣補畫 */
    private _shownFlips: { flip: ProvinceFlip; name: string; x: number; y: number }[] = [];
    private _notices: Node[] = [];
    private _bubbleBox: { x0: number; x1: number; y0: number; y1: number } | null = null;

    constructor(host: SeasonParadeHost) {
        this._host = host;
    }

    /** 演出或清單還開著 */
    get running(): boolean {
        return !!this._parade;
    }

    /** 目前說到第幾步（清單時等於步數），QA 用 */
    get step(): number {
        return this._step;
    }

    get parade(): Parade | null {
        return this._parade;
    }

    start(opts: SeasonShowStartOptions): void {
        this.stop();
        this._opts = opts;
        this._finished = false;
        const script: ShowScript = opts.script;
        this._captures = createCaptureTracker(script.events);
        const geo = this._host.geo();
        const cityOwner = new Map<string, string>();
        this._host.owners().forEach((o, id) => { if (o.nationId) cityOwner.set(id, o.nationId); });
        this._parade = buildParade({
            events: Array.from(script.events.values()),
            rumors: script.rumorCards.map((c) => ({ sourceEventId: c.eventId, truthEventId: c.eventId }) as never),
            revealed: script.verifyCards.map((v) => ({ record: { verdict: v.verdict }, importance: 0 }) as never),
            pos: (id) => this._point(id),
            cityOwner,
            cityName: (id) => {
                const c = geo?.cityById(id);
                return c ? cityName(c) : cityZhFallback(id);
            },
            lordName: (lord, tribe) => this._lordName(lord, tribe),
            text: t,
            ...this._aboutYouInput(cityOwner),
            ...(ownerChangeFxOn(opts.tuning) ? { ownerChange: { isKnown: (l: string) => !!nationName(l) || l in RULER_ZH } } : {}),
        }, TRIBE_CAMPS);
        this._host.resetView();
        this._host.setShowing(true);
        this._build();
        if (this._parade.steps.length === 0) this._showList();
        else this._enterStep(0);
    }

    /** 和你有關：接線處用 setParadeAboutYou 設定；沒設定就回空，演出照舊 */
    private _aboutYouInput(cityOwner: ReadonlyMap<string, string>): { aboutYou?: NonNullable<ParadeInput['aboutYou']> } {
        const ctx = getParadeAboutYou();
        if (!ctx) return {};
        const playerCityIds = ctx.playerCityIds ?? Array.from(cityOwner).filter(([, o]) => o === ctx.playerLordId).map(([id]) => id);
        return { aboutYou: { ...ctx, playerCityIds } };
    }

    stop(): void {
        this._flushCaptures();
        runAllSafely([
            () => this._destroyNodes(),
            () => this._faces.dispose(),
            () => { if (this._parade) this._host.setShowing(false); },
        ]);
        this._parade = null;
        this._actors = [];
        this._step = -1;
        this._listing = false;
        this._panTo = null;
    }

    dispose(): void {
        if (this._destroyed) return;
        this.stop();
        this._destroyed = true;
    }

    /** 整州換主（開啟易主動態時由面板通知）；「全部略過」與清單時不逐一跳。 */
    noteProvinceFlip(flip: ProvinceFlip, name: string, x: number, y: number): void {
        if (!this._parade || this._listing) return;
        this._flips.set(flip.provinceId, { flip, name, x, y });
    }

    /** 點一下快轉 */
    onBlankTap(): void {
        if (!this._parade || this._listing) return;
        this._next();
    }

    update(dt: number): void {
        const parade = this._parade;
        if (!parade || this._destroyed) return;
        this._clock += dt;
        const f = this._host.frame();
        const size = this._sizeKey(f);
        if (size !== this._lastSize) {
            const again = this._shownFlips;
            this._build();
            if (this._listing) {
                this._showList();
                return;
            }
            this._enterStep(this._step);
            // 易主只派送一次，重建後不會再通知，這裡把還在畫面上的通知補回來
            if (again.length > 0) {
                again.forEach((n) => this._flips.set(n.flip.provinceId, n));
                this._drawNotices();
            }
            return;
        }
        if (this._panTo) {
            const k = Math.min(1, this._t / PAN_SEC);
            const e = k * k * (3 - 2 * k);
            this._host.centerOn(this._panFrom.x + (this._panTo.x - this._panFrom.x) * e, this._panFrom.y + (this._panTo.y - this._panFrom.y) * e);
            if (k >= 1) this._panTo = null;
        }
        this._animate();
        if (this._face && !this._face.spriteFrame && this._faceLord) {
            this._face.spriteFrame = this._faces.frameFor(this._faceLord, false, this._face);
        }
        if (this._listing) return;
        this._t += dt;
        if (this._notices.length > 0 && this._t >= PROVINCE_NOTICE_SEC) this._clearNotices();
        if (this._t >= parade.stepSec) this._next();
    }

    private _next(): void {
        const parade = this._parade;
        if (!parade) return;
        if (this._step + 1 < parade.steps.length) this._enterStep(this._step + 1);
        else this._showList();
    }

    private _lordName(lord: string, tribe: boolean): string {
        if (tribe) return tr(`world.frontier.${lord}`, TRIBE_ZH[lord] ?? lord);
        const n = nationName(lord);
        if (n) return n.replace(/(軍|军)$/, '');
        return RULER_ZH[lord] ?? tr('season_show.parade.worldGroup', '天下');
    }

    private _lordHex(lord: string, tribe: boolean): string {
        if (tribe) return TYPE_HEX.raid;
        let found = '';
        this._host.owners().forEach((o) => { if (!found && o.nationId === lord) found = o.colorHex; });
        return found || TYPE_HEX.other;
    }

    /** 有固定君主臉的勢力才顯示頭像（部族與沒有素材的不拿別人的臉代替） */
    private _hasFace(lord: string, tribe: boolean): boolean {
        if (tribe || !lord || lord === 'player') return false;
        return !!nationName(lord) || lord in RULER_ZH;
    }

    private _point(cityId: string): { x: number; y: number } | null {
        const p = this._host.geo()?.cityPoint(cityId) ?? null;
        return p ? { x: (p.x - 0.5) * this._host.mapW, y: (0.5 - p.y) * this._host.mapH } : null;
    }

    /** 一個螢幕點在地圖內容座標裡的長度 */
    /** 畫面大小＋地圖縮放＋每點單位：任一個變了，城名牌與「戰」字章（建好時就乘死的倍率）都要重建，否則會跟著放大或縮小 */
    private _sizeKey(f: { W: number; H: number }): string {
        const m = Math.round(this._host.mapScale() * 100);
        const u = Math.round(this._host.unitsPerPt() * 100);
        return `${f.W}x${f.H}@${m}/${u}`;
    }

    private _pt(): number {
        return Math.max(1.6, this._host.unitsPerPt()) / Math.max(0.2, this._host.mapScale());
    }

    private _destroyNodes(): void {
        destroyAlive([this._world, this._ui]);
        this._world = null;
        this._ui = null;
        this._bubble = null;
        this._bubbleBox = null;
        this._notices = [];
        this._face = null;
    }

    private _build(): void {
        const parade = this._parade;
        if (!parade) return;
        this._destroyNodes();
        const f = this._host.frame();
        this._lastSize = this._sizeKey(f);
        this._world = mk(this._host.content, 'season_parade_world', this._host.mapW, this._host.mapH);
        const s = this._pt();
        this._actors = [];
        this._tags.clear();
        const tags: [string, { x: number; y: number }][] = [];
        for (const item of parade.items) {
            const b = item.to ? this._point(item.to) : null;
            if (!b) continue;
            const a = item.from ? this._point(item.from) : null;
            const node = mk(this._world, `event_${item.eventId}`);
            node.addComponent(UIOpacity);
            const gfx = mk(node, 'path').addComponent(Graphics);
            const color = hex(a ? this._lordHex(item.lord, item.tribe) : TYPE_HEX[item.type]);
            const mover = mk(node, 'mover');
            const mg = mover.addComponent(Graphics);
            panel(mg, -11, -11, 22, 22, hex(TYPE_HEX[item.type]), CREAM, 11, 2);
            label(mover, tr(`season_show.parade.icon.${item.type}`, ICON_ZH[item.type]), 13, 0, 0, CREAM);
            mover.setScale(s, s, 1);
            if (a) tags.push([item.from!, a]);
            tags.push([item.to!, b]);
            this._actors.push({ item, node, gfx, mover, a, b, color });
        }
        // 城名畫在所有箭頭上面
        for (const [cityId, p] of tags) {
            if (this._tags.has(cityId)) continue;
            const tag = mk(this._world, `city_${cityId}`);
            tag.addComponent(UIOpacity);
            const g = tag.addComponent(Graphics);
            const c = this._host.geo()?.cityById(cityId);
            const name = c ? cityName(c) : cityZhFallback(cityId);
            // 不縮放節點（縮放會把字放大變糊）：字級與尺寸直接乘上 s 換成地圖內容單位
            const fs = Math.max(6, Math.round(12 * s));
            const w = textW(name, fs) + 10 * s;
            const h = 18 * s;
            panel(g, -w / 2, -h / 2, w, h, PAPER, INK, 4 * s, Math.max(0.5, s));
            label(tag, name, fs, 0, 0, INK);
            tag.setPosition(p.x, p.y - 18 * s, 0);
            this._tags.set(cityId, tag);
        }

        this._ui = mk(this._host.root, 'season_parade_ui');
        this._animate();
    }

    /** 行軍沿箭頭前進、結盟來回、沒有起點的事件在城上擴散 */
    private _animate(): void {
        const s = this._pt();
        for (const ac of this._actors) {
            const g = ac.gfx;
            g.clear();
            const phase = (this._clock / 1.6) % 1;
            if (!ac.a) {
                for (let i = 0; i < 2; i++) {
                    const k = (phase + i * 0.5) % 1;
                    g.strokeColor = new Color(ac.color.r, ac.color.g, ac.color.b, Math.round(255 * (1 - k)));
                    g.lineWidth = 3 * s;
                    g.circle(ac.b.x, ac.b.y, (8 + 26 * k) * s);
                    g.stroke();
                }
                ac.mover.setPosition(ac.b.x, ac.b.y + (20 + 4 * Math.sin(this._clock * 5)) * s, 0);
                continue;
            }
            const dx = ac.b.x - ac.a.x;
            const dy = ac.b.y - ac.a.y;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len;
            const uy = dy / len;
            const twoWay = ac.item.type === 'ally' || ac.item.type === 'truce';
            const head = twoWay ? 0 : 13 * s;
            const ex = ac.b.x - ux * 5 * s;
            const ey = ac.b.y - uy * 5 * s;
            const stroke = (w: number, c: Color): void => {
                g.strokeColor = c;
                g.lineWidth = w;
                g.moveTo(ac.a!.x, ac.a!.y);
                g.lineTo(ex - ux * head * 0.8, ey - uy * head * 0.8);
                g.stroke();
            };
            stroke(6 * s, CREAM);
            stroke(3.5 * s, ac.color);
            if (!twoWay) {
                g.fillColor = ac.color;
                g.strokeColor = CREAM;
                g.lineWidth = 1.2 * s;
                g.moveTo(ex, ey);
                g.lineTo(ex - ux * head - uy * head * 0.6, ey - uy * head + ux * head * 0.6);
                g.lineTo(ex - ux * head + uy * head * 0.6, ey - uy * head - ux * head * 0.6);
                g.close();
                g.fill();
                g.stroke();
            }
            const k = twoWay ? 0.5 + 0.25 * Math.sin(this._clock * 3) : 0.1 + 0.75 * phase;
            ac.mover.setPosition(ac.a.x + dx * k, ac.a.y + dy * k, 0);
        }
    }

    private _enterStep(step: number): void {
        const parade = this._parade;
        const ui = this._ui;
        if (!parade || !ui || !this._world) return;
        this._step = step;
        this._t = 0;
        this._listing = false;
        const active = new Set(parade.steps[step].map((i) => parade.items[i].eventId));
        for (const ac of this._actors) {
            const on = active.has(ac.item.eventId);
            ac.node.getComponent(UIOpacity)!.opacity = on ? 255 : DIM_ALPHA;
            if (on) ac.node.setSiblingIndex(this._world.children.length - 1);
        }
        const lit = new Set<string>();
        for (const ac of this._actors) {
            if (!active.has(ac.item.eventId)) continue;
            if (ac.item.to) lit.add(ac.item.to);
            if (ac.item.from) lit.add(ac.item.from);
        }
        this._tags.forEach((tag, id) => {
            tag.getComponent(UIOpacity)!.opacity = lit.has(id) ? 255 : DIM_ALPHA;
            tag.setSiblingIndex(this._world!.children.length - 1);
        });
        this._clearNotices();
        parade.steps[step].forEach((i) => {
            const c = this._captures?.take(parade.items[i].eventId);
            if (c) this._opts?.onCityCaptured?.(c);
        });
        const items = parade.steps[step].map((i) => parade.items[i]);
        const focus = items.map((it) => {
            const b = it.to ? this._point(it.to) : null;
            const a = it.from ? this._point(it.from) : null;
            return b ? { x: a ? (a.x + b.x) / 2 : b.x, y: a ? (a.y + b.y) / 2 : b.y } : null;
        }).find((p) => !!p) ?? null;
        const top = Math.max(...items.map((it) => Math.max(
            (it.to ? this._point(it.to)?.y : undefined) ?? -Infinity, (it.from ? this._point(it.from)?.y : undefined) ?? -Infinity)));
        if (focus) {
            this._panFrom = this._host.panNow();
            this._panTo = focus;
        }
        this._drawBubble(items, focus, top);
        this._drawNotices();
        this._drawHeader(items[0], step, parade.steps.length);
    }

    private _drawBubble(items: ParadeItem[], focus: { x: number; y: number } | null, top: number): void {
        destroyAlive([this._bubble]);
        this._bubble = null;
        this._bubbleBox = null;
        if (!focus || !this._world) return;
        const s = this._pt();
        const lines = items.map((i) => i.text);
        const w = Math.max(...lines.map((l) => textW(l, 16))) + 28;
        const h = lines.length * 22 + 14;
        const node = mk(this._world, 'bubble');
        const g = node.addComponent(Graphics);
        panel(g, -w / 2, 0, w, h, PAPER, hex(this._lordHex(items[0].lord, items[0].tribe)), 10, 3);
        lines.forEach((l, i) => label(node, l, 16, 0, h - 18 - i * 22, INK));
        // 泡泡留在地圖內：靠邊時往內收
        const half = (w / 2) * s;
        const x = Math.max(-this._host.mapW / 2 + half, Math.min(this._host.mapW / 2 - half, focus.x));
        const y = Math.min(this._host.mapH / 2 - h * s, top + 28 * s);
        node.setPosition(x, y, 0);
        node.setScale(s, s, 1);
        this._bubble = node;
        this._bubbleBox = { x0: x - half, x1: x + half, y0: y, y1: y + h * s };
    }

    private _clearNotices(): void {
        destroyAlive(this._notices);
        this._notices = [];
        this._shownFlips = [];
        this._flips.clear();
    }

    /** 整州易主通知：擺在州的位置；會壓到說明泡泡時移到城名牌下面，多張依序往下排。 */
    private _drawNotices(): void {
        if (!this._world) return;
        const s = this._pt();
        const h = 30;
        let moved = 0;
        this._flips.forEach(({ flip, name, x, y }) => {
            const text = fill(t(flip.from ? 'season_show.parade.provinceFlip' : 'season_show.parade.provinceTaken'), {
                p: name, a: flip.from ? this._lordName(flip.from, false) : '', b: this._lordName(flip.to, false),
            });
            const w = textW(text, 16) + 28;
            const half = (w / 2) * s;
            const px = Math.max(-this._host.mapW / 2 + half, Math.min(this._host.mapW / 2 - half, x));
            const box = this._bubbleBox;
            const hit = !!box && px + half > box.x0 && px - half < box.x1 && y + (h / 2) * s > box.y0 && y - (h / 2) * s < box.y1;
            const below = box ? box.y0 - (62 + h / 2) * s : y;
            const py = Math.max(-this._host.mapH / 2 + (h / 2) * s, hit ? below - moved++ * (h + 4) * s : y);
            const node = mk(this._world!, 'province_notice');
            panel(node.addComponent(Graphics), -w / 2, -h / 2, w, h, hex(this._lordHex(flip.to, false)), GOLD, 8, 2);
            label(node, text, 16, 0, 0, CREAM);
            node.setPosition(px, py, 0);
            node.setScale(s, s, 1);
            this._notices.push(node);
        });
        this._shownFlips = Array.from(this._flips.values());
        this._flips.clear();
    }

    private _button(parent: Node, name: string, key: string, x: number, y: number, w: number, onTap: () => void): void {
        const n = mk(parent, name, w, 34);
        panel(n.addComponent(Graphics), -w / 2, -17, w, 34, BROWN, GOLD);
        label(n, t(key), 14, 0, 0, CREAM);
        n.setPosition(x, y, 0);
        n.on(Node.EventType.TOUCH_END, onTap);
    }

    /** 標題列：頭像＋旗色＋「X 的行動 n／N」，置中但不壓到右邊的按鈕、也不超出左緣 */
    private _drawHeader(item: ParadeItem | null, step: number, total: number): void {
        const ui = this._ui;
        if (!ui) return;
        ui.destroyAllChildren();
        this._face = null;
        const f = this._host.frame();
        const u = Math.max(1.6, this._host.unitsPerPt());
        // 右上：✕（面板的鈕）左邊放「全部略過」
        const skipW = 76;
        const skipX = f.closeX - f.closeW / 2 - (skipW / 2 + 6) * u;
        if (item) {
            const b = mk(ui, 'btns');
            b.setScale(u, u, 1);
            b.setPosition(skipX, f.closeY, 0);
            this._button(b, 'skip', 'season_show.parade.skip', 0, 0, skipW, () => this._showList());
        }

        if (!item) return;
        const head = mk(ui, 'head');
        head.setScale(u, u, 1);
        const known = this._hasFace(item.lord, item.tribe);
        const name = item.lord ? this._lordName(item.lord, item.tribe) : '';
        const title = name
            ? fill(t('season_show.parade.turn'), { name, n: step + 1, total })
            : fill(t('season_show.parade.world'), { n: step + 1, total });
        const size = 17;
        const wide = 38 + textW(title, size);
        const rightLimit = skipX - (skipW / 2 + 8) * u;
        const left = Math.max(-f.W / 2 + 12 * u, Math.min(-wide * u / 2, rightLimit - wide * u));
        head.setPosition(left, f.closeY, 0);
        const g = head.addComponent(Graphics);
        const color = hex(this._lordHex(item.lord, item.tribe));
        panel(g, 0, -16, 32, 32, color, CREAM, 16, 2);
        label(head, (name || t('season_show.parade.worldGroup')).slice(0, 1), 16, 16, 0, CREAM);
        g.fillColor = color;
        g.rect(38, -17, textW(title, size), 4);
        g.fill();
        label(head, title, size, 38, 2, CREAM, 0);
        if (known) {
            const n = mk(head, 'face');
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            n.getComponent(UITransform)!.setContentSize(28, 28);
            n.setPosition(16, 0, 0);
            this._face = sp;
            this._faceLord = item.lord;
            sp.spriteFrame = this._faces.frameFor(item.lord, false, sp);
        } else {
            this._faceLord = '';
        }

        const hint = mk(ui, 'hint');
        hint.setScale(u, u, 1);
        hint.setPosition(0, -f.H / 2 + 24 * u, 0);
        const text = t('season_show.parade.hint');
        const hw = textW(text, 13) + 28;
        panel(hint.addComponent(Graphics), -hw / 2, -13, hw, 26, new Color(20, 14, 8, 225), GOLD, 13, 1);
        label(hint, text, 13, 0, 0, CREAM);
    }

    private _showList(): void {
        const parade = this._parade;
        const ui = this._ui;
        if (!parade || !ui) return;
        this._listing = true;
        this._flushCollapsed();
        this._step = parade.steps.length;
        this._panTo = null;
        this._flushCaptures();
        destroyAlive([this._bubble]);
        this._bubble = null;
        this._clearNotices();
        for (const ac of this._actors) ac.node.getComponent(UIOpacity)!.opacity = DIM_ALPHA;
        this._drawHeader(null, 0, 0);

        const f = this._host.frame();
        const u = Math.max(1.6, this._host.unitsPerPt());
        const shade = mk(ui, 'shade', f.W, f.H - f.barH);
        shade.setPosition(0, -f.barH / 2, 0);
        shade.addComponent(BlockInputEvents);

        // 每位諸侯一段；橫式分欄，高度跟內容走
        const blocks = parade.groups.map((g) => ({
            g, h: 24 + g.indexes.length * 20 + 8,
        }));
        const availW = f.W / u - 32;
        const availH = (f.H - f.barH) / u - 24;
        const colW = 270;
        const cols = Math.max(1, Math.min(3, Math.floor((availW - 24) / colW), blocks.length || 1));
        const columns: (typeof blocks)[] = [];
        const heights = new Array<number>(cols).fill(0);
        for (let c = 0; c < cols; c++) columns.push([]);
        for (const b of blocks) {
            const c = heights.indexOf(Math.min(...heights));
            columns[c].push(b);
            heights[c] += b.h;
        }
        const countH = parade.ownerChanges ? 22 : 0;
        const sumH = parade.summary ? 20 : 0;
        const extra = countH + sumH + parade.reveals.length * 20 + (blocks.length === 0 ? 24 : 0);
        const boxW = Math.max(280, Math.min(availW, cols * colW + 24));
        const boxH = 44 + Math.max(0, ...heights) + extra + 52;
        const k = Math.min(1, availH / boxH, availW / boxW);

        const box = mk(ui, 'list', boxW, boxH);
        box.setScale(u * k, u * k, 1);
        box.setPosition(0, -f.barH / 2, 0);
        box.addComponent(BlockInputEvents);
        panel(box.addComponent(Graphics), -boxW / 2, -boxH / 2, boxW, boxH, PAPER, GOLD, 12, 2);
        const top = boxH / 2;
        label(box, t('season_show.parade.listTitle'), 18, 0, top - 22, INK);
        if (parade.ownerChanges) label(box, fill(t('season_show.parade.ownerCount'), { n: parade.ownerChanges }), 14, 0, top - 46, INK);
        const listTop = top - 44 - countH;
        const x0 = -(cols * colW) / 2;
        columns.forEach((col, c) => {
            let y = listTop;
            for (const { g, h } of col) {
                const x = Math.max(-boxW / 2 + 14, x0 + c * colW + 8);
                const name = g.lord ? this._lordName(g.lord, g.tribe) : t('season_show.parade.worldGroup');
                const chip = mk(box, 'chip').addComponent(Graphics);
                chip.fillColor = hex(this._lordHex(g.lord, g.tribe));
                chip.rect(x, y - 17, 6, 16);
                chip.fill();
                label(box, name, 15, x + 12, y - 9, INK, 0);
                if (g.mine) {
                    const tag = t('season_show.parade.mine');
                    const tx = x + 20 + textW(name, 15);
                    const tw = textW(tag, 11) + 10;
                    panel(chip, tx, y - 17, tw, 16, hex(TYPE_HEX.attack), hex(TYPE_HEX.attack), 4, 1);
                    label(box, tag, 11, tx + tw / 2, y - 9, CREAM);
                }
                g.indexes.forEach((i, row) => label(box, parade.items[i].text, 13, x + 12, y - 30 - row * 20, INK, 0));
                y -= h;
            }
        });
        let y = listTop - Math.max(0, ...heights) - 10;
        if (parade.summary) {
            label(box, parade.summary, 13, 0, y, INK);
            y -= 20;
        }
        for (const line of parade.reveals) {
            label(box, line, 13, 0, y, INK);
            y -= 20;
        }
        if (blocks.length === 0) label(box, t('season_show.parade.quiet'), 14, 0, y, INK);
        const by = -boxH / 2 + 26;
        this._button(box, 'replay', 'season_show.parade.replay', -60, by, 96, () => {
            if (parade.steps.length > 0) {
                this._listing = false;
                this._enterStep(0);
            }
        });
        this._button(box, 'done', 'season_show.parade.done', 60, by, 96, () => {
            this.stop();
            this._host.resetView();
            this._host.done();
        });
        if (!this._finished) {
            this._finished = true;
            this._opts?.onFinish?.();
        }
    }

    /** 被收成摘要的易主事件不會逐步播到：清單出現時一次補上歸屬，地圖才不漏城 */
    private _flushCollapsed(): void {
        const parade = this._parade;
        if (!parade?.collapsed) return;
        for (const i of parade.collapsed) {
            const c = this._captures?.take(parade.items[i].eventId);
            if (c && isAlive(this._host.content)) this._opts?.onCityCaptured?.(c);
        }
    }

    private _flushCaptures(): void {
        const rest = this._captures?.takeRest() ?? [];
        rest.forEach((c) => {
            if (isAlive(this._host.content)) this._opts?.onCityCaptured?.(c);
        });
    }
}
