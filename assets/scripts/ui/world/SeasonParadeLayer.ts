/**
 * SeasonParadeLayer — 季末天下演出畫面（PROG-2-12403）。
 *
 * - 說明自動輪播；地圖上一次只標輪到的那一件（箭頭、字章、城名牌），換下一件前淡出；清單出現時地圖上不留標記。
 * - 城名牌、字章、說明泡泡、易主通知固定螢幕大小：內容用畫面設計單位畫，節點每幀反向抵銷地圖縮放（淨縮放 1，字不會糊），彼此讓位不重疊。
 * - 上方標題列顯示輪到哪位諸侯（頭像、旗色、「的行動　n／N」）；點一下快轉到下一則。
 * - 演完出「這一季發生的事」清單，高度跟內容走。
 * 只做顯示：不改勢力模擬與勝負，季節結算不等演出。畫面尺寸用「螢幕點」設計，再乘每點的設計單位。
 */
import { BlockInputEvents, Color, Graphics, Label, Layers, Node, Sprite, SpriteFrame, UIOpacity, UITransform } from 'cc';
import type { BorrowedPortrait } from '../core/GeneralAvatarLoader';
import { buildParade, PARADE_TEXTS, type Parade, type ParadeInput, type ParadeItem } from '../../core/world/SeasonParade';
import { createCaptureTracker, type CaptureTracker } from '../../core/world/SeasonShowCityCapture';
import { getParadeAboutYou } from '../../core/world/ParadeAboutYou';
import { ownerChangeFxOn, PROVINCE_NOTICE_SEC, type ProvinceFlip } from '../../core/world/OwnerChangeFx';
import type { ShowScript } from '../../core/world/SeasonShowStage';
import { destroyAlive, isAlive, runAllSafely } from '../../core/world/SafeTeardown';
import {
    EVENT_SHOW_CLEAR_MS, createEventShowState, currentEventShowStep, eventShowClearAlpha, eventShowInputFor,
    eventShowOwnerChanges, eventShowStamp, eventShowTitleKind, eventShowYear, tapEventShow, tickEventShow,
    type EventShowState,
} from '../../core/world/EventShowSteps';
import { lordVoiceLine } from '../../core/world/LordVoice';
import { nationIdOfRuler } from '../../core/world/RulerNation';
import { dialogueFor, animForKind } from '../../core/world/SeasonShowStage';
import { kindKey, kindText } from '../../core/world/SeasonShowTexts';
import rulerMap from '../../../resources/data/world-stage/nation-ruler-map.json';
import marketGoods from '../../../resources/data/market-goods-provisional.json';
import { SeasonParadeEventShow, type EventShowCast, type EventShowScene } from './SeasonParadeEventShow';
import type { SeasonShowStartOptions } from './SeasonShowLayer';
import type { WorldGeo } from './anim/WorldMapContracts';
import { cityName } from './anim/WorldMapCityNames';
import { cityZhFallback } from '../../core/world/CityZhNames';
import { isKnownLord, seasonLordName, TRIBE_CAMPS } from './SeasonLordNames';
import { WorldMapFaces } from './anim/WorldMapQFaces';
import { tr } from './anim/WorldMapI18n';
import { isLineBlockedFor } from '../../core/systems/AdultGate';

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
    /** 清場淡出：大地圖的頂欄、按鈕、標題、州城與小人動態的不透明度（1＝全顯）；沒接就不淡 */
    chromeFade?(alpha: number): void;
    /** 事件特寫推鏡：相對全圖的倍率（1＝原樣）；沒接就只平移 */
    zoomTo?(factor: number): void;
    /** 事件特寫的武將立繪；沒接或缺圖就只顯示名字 */
    portrait?(generalId: string): Promise<BorrowedPortrait | null>;
    /** 特寫說明面板用的既有貼圖；沒接就只顯示字 */
    texture?(path: string, inset: number): Promise<SpriteFrame | null>;
    /** 玩家在清單按「完成」 */
    done(): void;
    resetView(): void;
}

/** 部族寨城（來犯箭頭的起點） */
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

/** 換下一件前的淡出秒數 */
const FADE_SEC = 0.3;
/** 同一步有好幾件時，每件至少停這麼久 */
const SUB_MIN_SEC = 1.2;
/** 城名牌高（設計單位前的點數）與佔畫面高的上限 */
const TAG_H = 18;
const TAG_MAX_RATIO = 0.05;
/** 易主通知高（設計單位前的點數） */
const NOTICE_H = 30;

/** 中心點＋寬高 */
export interface MarkBox { x: number; y: number; w: number; h: number }

/** 把 box 往上（dir=1）或往下（dir=-1）推到不壓住任何已擺好的框；回傳新的 y。 */
export function clearY(box: MarkBox, placed: readonly MarkBox[], dir: 1 | -1, gap: number): number {
    let y = box.y;
    for (let i = 0; i <= placed.length; i++) {
        const hit = placed.find((o) => Math.abs(o.x - box.x) < (o.w + box.w) / 2 && Math.abs(o.y - y) < (o.h + box.h) / 2);
        if (!hit) break;
        y = hit.y + dir * ((hit.h + box.h) / 2 + gap);
    }
    return y;
}
const PAN_SEC = 0.5;
const SKIP_W = 76;
/** 事件特寫推鏡倍率上限 */
const EVENT_ZOOM = 1.5;
/** 進行中的事件特寫 */
interface EventRun {
    state: EventShowState;
    view: SeasonParadeEventShow;
    readonly scene: EventShowScene;
    readonly eventId: string;
    readonly focus: { x: number; y: number };
    readonly from: { x: number; y: number };
    readonly zoom: number;
    /** 推鏡已經過的毫秒（清場步不算） */
    camMs: number;
    /** 說明面板之後的收場淡出已過毫秒；null＝還在步驟中 */
    closingMs: number | null;
}
/** 特寫收場淡出、一般畫面淡回的毫秒 */
const EVENT_FADE_MS = 300;
const UI_EVENT_TEXTS: Readonly<Record<string, string>> = {
    'event_show.stamp.taken': '易主',
    'event_show.stamp.win': '得勝',
    'event_show.stamp.lose': '退兵',
    'event_show.stamp.alliance': '結盟',
    'event_show.stamp.truce': '議和',
    'event_show.stamp.marriage': '結親',
    'event_show.stamp.raided': '遭掠',
    'event_show.stamp.repelled': '擊退',
};
const INK = new Color(40, 26, 16, 255);
const PAPER = new Color(248, 236, 205, 250);
const CREAM = new Color(255, 244, 220, 255);
const BROWN = new Color(70, 52, 36, 245);
const GOLD = new Color(214, 188, 128, 255);

/** fallback：呼叫處直接寫的繁中後備（缺鍵守門看得到） */
function t(key: string, fallback?: string): string {
    return tr(key, fallback ?? UI_TEXTS[key] ?? UI_EVENT_TEXTS[key] ?? PARADE_TEXTS[key] ?? key);
}

/** 物價貨名（繁中）；查不到回 ''，句子就用不帶貨名的版本 */
const GOODS_ZH: ReadonlyMap<string, string> = new Map(
    (marketGoods as { goods: { id: string; name: Record<string, string> }[] }).goods.map((g) => [g.id, g.name['zh-TW'] ?? '']),
);
function goodsZhName(goodsId: string): string {
    return GOODS_ZH.get(goodsId) ?? '';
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
    private _tags = new Map<string, { node: Node; x: number; y: number; w: number }>();
    /** 目前這一步講到第幾件 */
    private _sub = 0;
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
    private _event: EventRun | null = null;
    /** 特寫結束後一般畫面淡回已過的毫秒；null＝不在淡回 */
    private _backMs: number | null = null;
    /** 目前由特寫套用的推鏡倍率 */
    private _zoom = 1;
    /** 清場淡出已經過的毫秒數（到 EVENT_SHOW_CLEAR_MS 為止） */
    private _clearMs = EVENT_SHOW_CLEAR_MS;
    /** 這一步要跳的整州易主通知（州 id → 內容），泡泡畫好後才擺，避免互相蓋住 */
    private _flips = new Map<string, { flip: ProvinceFlip; name: string; x: number; y: number }>();
    /** 這一步已經跳出來的通知內容；轉向或縮放重建畫面後照樣補畫 */
    private _shownFlips: { flip: ProvinceFlip; name: string; x: number; y: number }[] = [];
    /** 易主通知節點；w 已乘畫面設計單位，x／y 是州城的地圖座標，每幀由 _placeCallouts 擺 */
    private _notices: { node: Node; w: number; x: number; y: number }[] = [];
    private _bubbleBox: { x0: number; x1: number; y0: number; y1: number } | null = null;
    /** 說明泡泡的錨點與大小（w／h 已乘畫面設計單位），每幀由 _placeCallouts 擺 */
    private _bubbleAt: { x: number; y: number; w: number; h: number; top: number } | null = null;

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
            goodsName: goodsZhName,
            ...this._aboutYouInput(cityOwner),
            ...(ownerChangeFxOn(opts.tuning) ? { ownerChange: { isKnown: isKnownLord } } : {}),
        }, TRIBE_CAMPS);
        this._host.resetView();
        this._host.setShowing(true);
        this._clearMs = 0;
        this._host.chromeFade?.(1);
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
            () => this._endEvent(),
            () => this._destroyNodes(),
            () => this._faces.dispose(),
            () => { if (this._parade) this._host.setShowing(false); },
            () => { if (this._parade) this._host.chromeFade?.(1); },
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
        if (this._event) {
            if (this._event.closingMs !== null) this._finishEvent();
            else this._advanceEvent(tapEventShow(this._event.state));
            return;
        }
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
            if (this._event && !this._listing) {
                // 轉向或縮放：特寫停在原步驟，畫面重畫
                this._mountEvent(this._event);
                if (again.length > 0) {
                    again.forEach((n) => this._flips.set(n.flip.provinceId, n));
                    this._drawNotices();
                }
                return;
            }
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
        if (this._clearMs < EVENT_SHOW_CLEAR_MS) {
            this._clearMs = Math.min(EVENT_SHOW_CLEAR_MS, this._clearMs + dt * 1000);
            this._host.chromeFade?.(eventShowClearAlpha(this._clearMs));
        }
        if (this._panTo) {
            const since = this._listing ? this._t : this._t - this._sub * this._slotSec();
            const k = Math.min(1, Math.max(0, since) / PAN_SEC);
            const e = k * k * (3 - 2 * k);
            this._host.centerOn(this._panFrom.x + (this._panTo.x - this._panFrom.x) * e, this._panFrom.y + (this._panTo.y - this._panFrom.y) * e);
            if (k >= 1) this._panTo = null;
        }
        this._animate();
        if (this._backMs !== null && this._ui) {
            this._backMs += dt * 1000;
            this._uiAlpha(this._backMs / EVENT_FADE_MS);
            if (this._backMs >= EVENT_FADE_MS) this._backMs = null;
        }
        if (this._face && !this._face.spriteFrame && this._faceLord) {
            this._face.spriteFrame = this._faces.frameFor(this._faceLord, false, this._face);
        }
        if (this._listing) return;
        if (this._event) {
            this._tickEvent(dt);
            return;
        }
        this._t += dt;
        if (this._notices.length > 0 && this._t >= PROVINCE_NOTICE_SEC) this._clearNotices();
        const n = parade.steps[this._step]?.length ?? 1;
        const slot = this._slotSec();
        // 一步多件時逐件前進；要特寫的那件不可被跳過
        const want = Math.floor(this._t / slot);
        let sub = this._sub;
        let closeup = false;
        while (!closeup && sub < Math.min(want, n - 1)) {
            sub++;
            closeup = this._isCloseup(parade.items[parade.steps[this._step][sub]]);
        }
        if (!closeup && want >= n) this._next();
        else if (sub !== this._sub) this._focusSub(sub);
    }

    /** 列在特寫段、且找得到事發城的事件，走分鏡步驟 */
    private _isCloseup(item: ParadeItem): boolean {
        const closeups = this._opts?.script.closeups ?? [];
        return closeups.some((c) => c.eventId === item.eventId) && !!item.to && !!this._point(item.to);
    }

    /** 特寫要用的資料：只取腳本與既有句庫裡有的 */
    private _eventScene(item: ParadeItem, to: { x: number; y: number }): EventShowScene {
        const script = this._opts!.script;
        const e = script.events.get(item.eventId)!.event;
        const [first, second] = e.actorIds ?? [];
        const named = (id: string | undefined, tribe: boolean): boolean => !!id && (tribe || id === 'player' || isKnownLord(id));
        const cast = (id: string, tribe: boolean, line: string): EventShowCast => {
            const nation = tribe ? null : nationIdOfRuler(id);
            const generalId = nation ? (rulerMap.nations as Record<string, string>)[nation] ?? null : null;
            return { name: this._lordName(id, tribe), generalId, line: isLineBlockedFor(generalId ?? id, line) ? '' : line };
        };
        let actor: EventShowCast | null = null;
        if (named(first, item.tribe)) {
            const nation = item.tribe ? null : nationIdOfRuler(first);
            const voice = nation ? lordVoiceLine({ nationId: nation, kind: e.kind, seed: e.id }) : null;
            actor = cast(first, item.tribe, voice ? tr(voice.key, voice.text) : '');
        }
        let opponent: EventShowCast | null = null;
        if (second !== first && named(second, false)) {
            // 對手只有交戰與議和有對得上的回應句，其他種類不配台詞
            const anim = animForKind(e.kind);
            const reply = anim === 'clash' || anim === 'bow' ? dialogueFor({ eventId: e.id, kind: e.kind }, 0).lines[1] : null;
            opponent = cast(second, false, reply ? tr(reply.key, reply.zhTW) : '');
        }
        const season = this._opts!.seasonLabel;
        const year = eventShowYear(script.seasonIndex);
        const city = this._cityLabel(item.to!);
        const titleKind = eventShowTitleKind(e.kind);
        const stamp = eventShowStamp(e.kind, e.outcome);
        const from = item.from ? this._point(item.from) : null;
        return {
            date: year === null ? season : fill(t('event_show.date', '第 {year} 年・{season}'), { year, season }),
            title: fill(tr('event_show.title', '{city}・{kind}'), { city, kind: tr(kindKey(titleKind), kindText(titleKind)) }),
            actor,
            opponent,
            from,
            to,
            routeColor: hex(this._lordHex(item.lord, item.tribe)),
            flag: eventShowOwnerChanges(e.kind) && first
                ? { from: second ? hex(this._lordHex(second, false)) : null, to: hex(this._lordHex(first, false)) }
                : null,
            stamp: stamp ? t(`event_show.stamp.${stamp}`) : '',
            resultLine: item.text,
            cause: item.cause ?? '',
            lines: item.mine ? [t('season_show.parade.mine')] : [],
            icons: stamp ? [{ mark: t(`event_show.stamp.${stamp}`), caption: city }] : [],
            chapters: this._chapters(item),
        };
    }

    /** 本季會演到的特寫事件（照播放順序）；本件與之前的打勾 */
    private _chapters(current: ParadeItem): { label: string; done: boolean }[] {
        const parade = this._parade!;
        const list = parade.steps.reduce<number[]>((a, s) => a.concat(s), []).map((i) => parade.items[i]).filter((i) => this._isCloseup(i));
        const at = list.indexOf(current);
        return list.map((i, n) => ({ label: this._cityLabel(i.to!), done: n <= at }));
    }

    private _cityLabel(id: string): string {
        const c = this._host.geo()?.cityById(id);
        return c ? cityName(c) : cityZhFallback(id);
    }

    private _startEvent(item: ParadeItem, to: { x: number; y: number }, focus: { x: number; y: number }): void {
        const scene = this._eventScene(item, to);
        const f = this._host.frame();
        // 起訖點離太遠就少推一點，路線兩端都要看得到
        const span = scene.from ? Math.hypot(scene.to.x - scene.from.x, scene.to.y - scene.from.y) * this._host.mapScale() : 0;
        const zoom = !this._host.zoomTo ? 1
            : span > 0 ? Math.max(1, Math.min(EVENT_ZOOM, (0.7 * Math.min(f.W, f.H)) / span)) : EVENT_ZOOM;
        const input = eventShowInputFor(item, !!scene.opponent);
        const state = createEventShowState({
            ...input, hasMarch: input.hasMarch && !!scene.from, hasActor: !!scene.actor,
        });
        this._panTo = null;
        const run: EventRun = {
            state, scene, eventId: item.eventId, focus, from: this._host.panNow(), zoom, camMs: 0, closingMs: null, view: null as never,
        };
        this._event = run;
        this._mountEvent(run);
    }

    /** 建立（或重建）特寫畫面：上方只留「全部略過」，地圖標記全收 */
    private _mountEvent(run: EventRun): void {
        const ui = this._ui;
        const world = this._world;
        if (!ui || !world) return;
        run.view?.destroy();
        destroyAlive([this._bubble]);
        this._bubble = null;
        this._bubbleAt = null;
        this._bubbleBox = null;
        this._animate();
        ui.destroyAllChildren();
        this._face = null;
        this._faceLord = '';
        this._drawSkip(ui);
        const f = this._host.frame();
        const u = Math.max(1.6, this._host.unitsPerPt());
        const portrait = this._host.portrait;
        const texture = this._host.texture;
        this._backMs = null;
        this._uiAlpha(1);
        run.view = new SeasonParadeEventShow({
            ui, world, W: f.W, H: f.H, u,
            mapScale: () => this._host.mapScale(),
            mapSpan: this._host.mapW + this._host.mapH,
            ...(portrait ? { portrait: (id: string) => this._host.portrait!(id) } : {}),
            ...(texture ? { texture: (path: string, inset: number) => this._host.texture!(path, inset) } : {}),
        }, run.scene);
        const hint = mk(ui, 'event_hint');
        hint.setScale(u, u, 1);
        hint.setPosition(0, -f.H / 2 + 24 * u, 0);
        label(hint, t('event_show.hint', '點一下繼續'), 14, 0, 0, CREAM);
        const step = currentEventShowStep(run.state);
        if (step) run.view.enter(step);
        this._applyEventFrame(run);
    }

    private _tickEvent(dt: number): void {
        const run = this._event!;
        if (run.closingMs !== null) {
            run.closingMs += dt * 1000;
            if (run.closingMs >= EVENT_FADE_MS) this._finishEvent();
            else run.view.fadeOut(1 - run.closingMs / EVENT_FADE_MS);
            return;
        }
        if (currentEventShowStep(run.state) !== 'clear') run.camMs += dt * 1000;
        this._advanceEvent(tickEventShow(run.state, dt * 1000));
        if (this._event === run && run.closingMs === null) this._applyEventFrame(run);
    }

    private _uiAlpha(a: number): void {
        const ui = this._ui;
        if (!ui) return;
        (ui.getComponent(UIOpacity) ?? ui.addComponent(UIOpacity)).opacity = Math.round(255 * Math.max(0, Math.min(1, a)));
    }

    private _applyEventFrame(run: EventRun): void {
        const k = Math.min(1, run.camMs / (PAN_SEC * 1000));
        const e = k * k * (3 - 2 * k);
        this._zoom = 1 + (run.zoom - 1) * e;
        this._host.zoomTo?.(this._zoom);
        if (run.camMs > 0) {
            this._host.centerOn(run.from.x + (run.focus.x - run.from.x) * e, run.from.y + (run.focus.y - run.from.y) * e);
        }
        run.view.update(run.state.elapsedMs, e);
    }

    private _advanceEvent(next: EventShowState): void {
        const run = this._event!;
        const before = run.state.index;
        run.state = next;
        if (next.index === before) return;
        const step = currentEventShowStep(next);
        if (!step) {
            run.closingMs = 0;
            return;
        }
        run.view.enter(step);
        if (step === 'result') {
            // 結果揭曉才換城的歸屬
            const before = new Set(this._flips.keys());
            const c = this._captures?.take(run.eventId);
            if (c) this._opts?.onCityCaptured?.(c);
            // 本件造成的整州易主，面板上補一行與一個圖示
            this._flips.forEach(({ flip, name }, id) => {
                if (before.has(id)) return;
                const b = this._lordName(flip.to, false);
                run.scene.lines.splice(0, 0, fill(t(flip.from ? 'season_show.parade.provinceFlip' : 'season_show.parade.provinceTaken'), {
                    p: name, a: flip.from ? this._lordName(flip.from, false) : '', b,
                }));
                run.scene.icons.push({ mark: b, caption: name });
            });
            this._drawNotices();
        }
        this._applyEventFrame(run);
    }

    private _finishEvent(): void {
        const parade = this._parade!;
        const sub = this._sub;
        this._endEvent();
        this._clearNotices();
        this._backMs = 0;
        this._uiAlpha(0);
        if (sub + 1 < (parade.steps[this._step]?.length ?? 1)) {
            this._t = this._slotSec() * (sub + 1);
            this._focusSub(sub + 1);
        } else this._next();
    }

    /** 收掉特寫、鏡頭倍率還原；可重複呼叫 */
    private _endEvent(): void {
        const run = this._event;
        if (!run) return;
        this._event = null;
        this._zoom = 1;
        runAllSafely([
            () => this._host.zoomTo?.(1),
            () => run.view?.destroy(),
        ]);
    }

    private _slotSec(): number {
        const parade = this._parade!;
        const n = parade.steps[this._step]?.length ?? 1;
        return n > 1 ? Math.max(SUB_MIN_SEC, parade.stepSec / n) : parade.stepSec;
    }

    /** 名牌與字章的「一點」等於幾個畫面設計單位；名牌高不超過畫面高 5%（字章 22 點，約 6%） */
    private _markUnit(): number {
        const u = Math.max(1.6, this._host.unitsPerPt());
        const H = this._host.frame().H;
        return H > 0 ? Math.min(u, (H * TAG_MAX_RATIO) / TAG_H) : u;
    }

    private _next(): void {
        const parade = this._parade;
        if (!parade) return;
        if (this._step + 1 < parade.steps.length) this._enterStep(this._step + 1);
        else this._showList();
    }

    private _lordName(lord: string, tribe: boolean): string {
        return seasonLordName(lord, tribe);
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
        return isKnownLord(lord);
    }

    private _point(cityId: string): { x: number; y: number } | null {
        const p = this._host.geo()?.cityPoint(cityId) ?? null;
        return p ? { x: (p.x - 0.5) * this._host.mapW, y: (0.5 - p.y) * this._host.mapH } : null;
    }

    /** 一個螢幕點在地圖內容座標裡的長度 */
    /** 畫面大小＋地圖縮放＋每點單位：任一個變了，城名牌與「戰」字章（建好時就乘死的倍率）都要重建，否則會跟著放大或縮小 */
    private _sizeKey(f: { W: number; H: number }): string {
        const m = Math.round((this._host.mapScale() / this._zoom) * 100);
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
        this._bubbleAt = null;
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
        const u = this._markUnit();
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
            panel(mg, -11 * u, -11 * u, 22 * u, 22 * u, hex(TYPE_HEX[item.type]), CREAM, 11 * u, 2 * u);
            label(mover, tr(`season_show.parade.icon.${item.type}`, ICON_ZH[item.type]), Math.round(13 * u), 0, 0, CREAM);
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
            // 用畫面設計單位畫；地圖縮放由 _animate 反向抵銷
            const fs = Math.max(6, Math.round(12 * u));
            const w = textW(name, fs) + 10 * u;
            const h = TAG_H * u;
            panel(g, -w / 2, -h / 2, w, h, PAPER, INK, 4 * u, u);
            label(tag, name, fs, 0, 0, INK);
            this._tags.set(cityId, { node: tag, x: p.x, y: p.y, w });
        }

        this._ui = mk(this._host.root, 'season_parade_ui');
        this._animate();
    }

    /** 行軍沿箭頭前進、結盟來回、沒有起點的事件在城上擴散 */
    private _animate(): void {
        const s = this._pt();
        const parade = this._parade;
        const cur = parade && !this._listing && !this._event && this._step >= 0 ? parade.items[parade.steps[this._step]?.[this._sub]] : undefined;
        const alpha = cur ? Math.round(255 * Math.max(0, Math.min(1, (this._slotSec() * (this._sub + 1) - this._t) / FADE_SEC))) : 0;
        /** 名牌／字章節點縮放：抵銷地圖縮放（讀現在的值，不靠重建） */
        const k = 1 / Math.max(0.01, this._host.mapScale());
        /** 名牌／字章的一點在地圖內容座標裡的長度 */
        const m = this._markUnit() * k;
        const placed: MarkBox[] = [];
        const shown = cur ? [cur.to, cur.from] : [];
        this._tags.forEach((tag, id) => {
            tag.node.active = shown.indexOf(id) >= 0;
        });
        for (const id of shown) {
            const tag = id ? this._tags.get(id) : undefined;
            if (!tag || placed.some((b) => b.x === tag.x && b.y === tag.y - TAG_H * m)) continue;
            const box = { x: tag.x, y: tag.y - TAG_H * m, w: tag.w * k, h: TAG_H * m };
            box.y = clearY(box, placed, -1, 2 * m);
            placed.push(box);
            tag.node.setScale(k, k, 1);
            tag.node.setPosition(box.x, box.y, 0);
            tag.node.getComponent(UIOpacity)!.opacity = alpha;
        }
        for (const ac of this._actors) {
            const on = ac.item === cur;
            ac.node.active = on;
            const g = ac.gfx;
            g.clear();
            if (!on) continue;
            ac.node.getComponent(UIOpacity)!.opacity = alpha;
            ac.mover.setScale(k, k, 1);
            const seal = (x: number, y: number): void => {
                const box = { x, y, w: 24 * m, h: 24 * m };
                ac.mover.setPosition(x, clearY(box, placed, 1, 2 * m), 0);
            };
            const phase = (this._clock / 1.6) % 1;
            if (!ac.a) {
                for (let i = 0; i < 2; i++) {
                    const k = (phase + i * 0.5) % 1;
                    g.strokeColor = new Color(ac.color.r, ac.color.g, ac.color.b, Math.round(255 * (1 - k)));
                    g.lineWidth = 3 * s;
                    g.circle(ac.b.x, ac.b.y, (8 + 26 * k) * s);
                    g.stroke();
                }
                seal(ac.b.x, ac.b.y + (20 + 4 * Math.sin(this._clock * 5)) * m);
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
            const along = twoWay ? 0.5 + 0.25 * Math.sin(this._clock * 3) : 0.1 + 0.75 * phase;
            seal(ac.a.x + dx * along, ac.a.y + dy * along);
        }
        this._placeCallouts();
    }

    /** 說明泡泡與整州易主通知：節點大小在建立時已乘畫面設計單位，這裡每幀反向抵銷地圖縮放（淨縮放 1），並依當下倍率擺位置、互不蓋住 */
    private _placeCallouts(): void {
        const mapW = this._host.mapW;
        const mapH = this._host.mapH;
        const k = 1 / Math.max(0.01, this._host.mapScale());
        const m = this._markUnit() * k;
        const b = this._bubbleAt;
        if (this._bubble && b) {
            const half = (b.w / 2) * k;
            const x = Math.max(-mapW / 2 + half, Math.min(mapW / 2 - half, b.x));
            const y = Math.min(mapH / 2 - b.h * k, b.top + 28 * m);
            this._bubble.setScale(k, k, 1);
            this._bubble.setPosition(x, y, 0);
            this._bubbleBox = { x0: x - half, x1: x + half, y0: y, y1: y + b.h * k };
        }
        const hh = (NOTICE_H / 2) * m;
        let moved = 0;
        for (const n of this._notices) {
            const half = (n.w / 2) * k;
            const box = this._bubbleBox;
            const px = Math.max(-mapW / 2 + half, Math.min(mapW / 2 - half, n.x));
            const hit = !!box && px + half > box.x0 && px - half < box.x1 && n.y + hh > box.y0 && n.y - hh < box.y1;
            const below = box ? box.y0 - (62 + NOTICE_H / 2) * m : n.y;
            const py = Math.max(-mapH / 2 + hh, hit ? below - moved++ * (NOTICE_H + 4) * m : n.y);
            n.node.setScale(k, k, 1);
            n.node.setPosition(px, py, 0);
        }
    }

    private _enterStep(step: number): void {
        const parade = this._parade;
        if (!parade || !this._ui || !this._world) return;
        this._step = step;
        this._t = 0;
        this._listing = false;
        this._endEvent();
        this._clearNotices();
        parade.steps[step].forEach((i) => {
            // 要特寫的事件等演到結果才換歸屬
            if (this._isCloseup(parade.items[i])) return;
            const c = this._captures?.take(parade.items[i].eventId);
            if (c) this._opts?.onCityCaptured?.(c);
        });
        this._focusSub(0);
        if (!this._event) this._drawNotices();
    }

    /** 換到這一步的第 sub 件：地圖只標它，鏡頭、說明泡泡、標題列跟著換 */
    private _focusSub(sub: number): void {
        const parade = this._parade;
        if (!parade) return;
        this._endEvent();
        this._sub = sub;
        const item = parade.items[parade.steps[this._step][sub]];
        const b = item.to ? this._point(item.to) : null;
        const a = item.from ? this._point(item.from) : null;
        const focus = b ? { x: a ? (a.x + b.x) / 2 : b.x, y: a ? (a.y + b.y) / 2 : b.y } : null;
        const top = Math.max(b?.y ?? -Infinity, a?.y ?? -Infinity);
        if (focus && b && this._isCloseup(item)) {
            this._startEvent(item, b, focus);
            return;
        }
        if (focus) {
            this._panFrom = this._host.panNow();
            this._panTo = focus;
        }
        this._animate();
        this._drawBubble([item], focus, top);
        this._drawHeader(item, this._step, parade.steps.length);
    }

    private _drawBubble(items: ParadeItem[], focus: { x: number; y: number } | null, top: number): void {
        destroyAlive([this._bubble]);
        this._bubble = null;
        this._bubbleBox = null;
        this._bubbleAt = null;
        if (!focus || !this._world) return;
        const u = this._markUnit();
        const fs = Math.round(16 * u);
        const lines = items.map((i) => i.text);
        const w = Math.max(...lines.map((l) => textW(l, fs))) + 28 * u;
        const h = lines.length * 22 * u + 14 * u;
        const node = mk(this._world, 'bubble');
        const g = node.addComponent(Graphics);
        panel(g, -w / 2, 0, w, h, PAPER, hex(this._lordHex(items[0].lord, items[0].tribe)), 10 * u, 3 * u);
        lines.forEach((l, i) => label(node, l, fs, 0, h - 18 * u - i * 22 * u, INK));
        this._bubble = node;
        this._bubbleAt = { x: focus.x, y: focus.y, w, h, top };
        this._placeCallouts();
    }

    private _clearNotices(): void {
        destroyAlive(this._notices.map((n) => n.node));
        this._notices = [];
        this._shownFlips = [];
        this._flips.clear();
    }

    /** 整州易主通知：擺在州的位置；會壓到說明泡泡時移到城名牌下面，多張依序往下排。 */
    private _drawNotices(): void {
        if (!this._world) return;
        const u = this._markUnit();
        const fs = Math.round(16 * u);
        this._flips.forEach(({ flip, name, x, y }) => {
            const text = fill(t(flip.from ? 'season_show.parade.provinceFlip' : 'season_show.parade.provinceTaken'), {
                p: name, a: flip.from ? this._lordName(flip.from, false) : '', b: this._lordName(flip.to, false),
            });
            const w = textW(text, fs) + 28 * u;
            const h = NOTICE_H * u;
            const node = mk(this._world!, 'province_notice');
            panel(node.addComponent(Graphics), -w / 2, -h / 2, w, h, hex(this._lordHex(flip.to, false)), GOLD, 8 * u, 2 * u);
            label(node, text, fs, 0, 0, CREAM);
            this._notices.push({ node, w, x, y });
        });
        this._shownFlips = Array.from(this._flips.values());
        this._flips.clear();
        this._placeCallouts();
    }

    private _button(parent: Node, name: string, key: string, x: number, y: number, w: number, onTap: () => void): void {
        const n = mk(parent, name, w, 34);
        panel(n.addComponent(Graphics), -w / 2, -17, w, 34, BROWN, GOLD);
        label(n, t(key), 14, 0, 0, CREAM);
        n.setPosition(x, y, 0);
        n.on(Node.EventType.TOUCH_END, onTap);
    }

    /** 右上：✕（面板的鈕）左邊放「全部略過」；回傳它的中心 x */
    private _drawSkip(ui: Node): number {
        const f = this._host.frame();
        const u = Math.max(1.6, this._host.unitsPerPt());
        const skipX = f.closeX - f.closeW / 2 - (SKIP_W / 2 + 6) * u;
        const b = mk(ui, 'btns');
        b.setScale(u, u, 1);
        b.setPosition(skipX, f.closeY, 0);
        this._button(b, 'skip', 'season_show.parade.skip', 0, 0, SKIP_W, () => this._showList());
        return skipX;
    }

    /** 標題列：頭像＋旗色＋「X 的行動 n／N」，置中但不壓到右邊的按鈕、也不超出左緣 */
    private _drawHeader(item: ParadeItem | null, step: number, total: number): void {
        const ui = this._ui;
        if (!ui) return;
        ui.destroyAllChildren();
        this._face = null;
        const f = this._host.frame();
        const u = Math.max(1.6, this._host.unitsPerPt());
        if (!item) return;
        const skipW = SKIP_W;
        const skipX = this._drawSkip(ui);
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
        this._endEvent();
        this._backMs = null;
        this._uiAlpha(1);
        this._listing = true;
        this._flushCollapsed();
        this._step = parade.steps.length;
        this._panTo = null;
        this._flushCaptures();
        destroyAlive([this._bubble]);
        this._bubble = null;
        this._bubbleAt = null;
        this._bubbleBox = null;
        this._clearNotices();
        this._animate(); // _listing 已開：地圖上的標記全部收掉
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
        // 沒有任何一步可演（只有清單）就不放「重看」，免得按了沒反應
        const replayable = parade.steps.length > 0;
        if (replayable) {
            this._button(box, 'replay', 'season_show.parade.replay', -60, by, 96, () => {
                this._listing = false;
                this._enterStep(0);
            });
        }
        this._button(box, 'done', 'season_show.parade.done', replayable ? 60 : 0, by, 96, () => {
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
