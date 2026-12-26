/**
 * SeasonShowLayer — 季末天下演出畫面層（PROG-2-12240，docs/season-turn-world-show.md §3、§3A）
 *
 * 掛在 WorldMapPanel 上，吃 core/world/SeasonShowStage 的腳本與狀態機：
 * - 各組 Q 頭（createQHeadPool 池化，40～48px）在地圖上活潑跳動，同時組數上限由 season-show-tuning.json 決定（預設 8）。
 * - 對話絕不自動出現：玩家點某組 Q 頭才彈出該組的對話泡泡（點空白處收起）；唯一例外是 S 級特寫的當事人台詞。
 * - 事件分級 S/A/B/C/D：S 級特寫不可略過；「全部略過」時 S 級改靜態字卡；C 級傳聞蓋「傳」章，揭曉蓋「證」「訛」。
 * - 大圖（底圖、州板塊）由 WorldMapPanel 經 MapTextureProvider 取用與歸還，本層不載入任何大圖。
 * 所有文字走 tr(key, zhTW)；新 key 走 i18n-requests/PROG-2-12240.json。UI 文字不出現「AI」「系統」。
 */
import { destroyAlive, isAlive, runAllSafely } from '../../core/world/SafeTeardown';
import { Color, Graphics, Label, Layers, Node, UITransform } from 'cc';
import { createQHeadPool, QHeadView } from '../../shared/presentation/anim/cocos/QAnimCocosView';
import type { QActorPool } from '../../shared/presentation/anim/QActorPool';
import {
    SeasonShowRunner, ShowCard, ShowGroup, ShowScript, SeasonShowStageTuning, dialogueFor,
} from '../../core/world/SeasonShowStage';
import {
    DEFAULT_BATTLE_FX_TUNING, FxSlot, fxFrameAt, fxShouldRedraw, planBattleFx,
} from '../../core/world/SeasonShowBattleFx';
import { createCaptureTracker, type CaptureTracker, type CityCapture } from '../../core/world/SeasonShowCityCapture';
import { drawBattleFx } from './anim/WorldMapBattleFxDraw';
import { SegmentId } from '../../core/world/SeasonShowPlanner';
import {
    EventShowState, EventShowStepId, createEventShowState, currentEventShowStep, isEventShowDone,
    tapEventShow, tickEventShow,
} from '../../core/world/EventShowSteps';
import { Headline } from '../../core/world/SeasonShowHeadlines';
import { allShowTexts, fmt, kindKey, kindText } from '../../core/world/SeasonShowTexts';
import { tr } from './anim/WorldMapI18n';
import { cityName } from './anim/WorldMapCityNames';
import { nationName } from './anim/WorldMapNationNames';
import { surnameFor } from './anim/WorldMapQFaces';
import { WorldMapFaces } from './anim/WorldMapQFaces';
import type { MapPt, WorldGeo } from './anim/WorldMapContracts';

const HEAD_PX = 44;
/** 演出開始前最多等臉載好的時間（毫秒） */
export const SHOW_FACE_WAIT_MS = 1000;
const GROUP_GAP = 24;
const BTN_W = 120;
const BTN_H = 40;
const TEXTS = allShowTexts();

export interface SeasonShowHost {
    /** 面板根（全螢幕；卡片、按鈕掛在這，不跟著地圖縮放） */
    root: Node;
    /** 地圖內容（Q 頭、標記掛在這，跟著縮放平移） */
    content: Node;
    mapW: number;
    mapH: number;
    geo(): WorldGeo | null;
    /** 目前地圖縮放（內容節點 scale），泡泡反向縮放用 */
    mapScale(): number;
    resetView(): void;
    /** 事件演出清場：頂欄、按鈕、城標等由host淡出／還原；on=false 必定在離開演出時呼叫（可省略） */
    setSceneCleared?(on: boolean): void;
}

export interface SeasonShowStartOptions {
    script: ShowScript;
    tuning: SeasonShowStageTuning;
    /** 季名，例如「冬季」；入場字卡用 */
    seasonLabel: string;
    onFinish?: () => void;
    /** 頭條上的建議行動被點到 */
    onAction?: (action: { id: string; target: string }, headline: Headline) => void;
    /** 播到「城池易主」事件時（或演出結束補發）；接地圖逐城歸屬換色（PROG-2-12263） */
    onCityCaptured?: (capture: CityCapture) => void;
}

function t(key: string): string {
    return tr(key, TEXTS[key] ?? key);
}

function mk(parent: Node, name: string, w = 0, h = 0): Node {
    const n = new Node(name);
    n.layer = Layers.Enum.UI_2D;
    n.addComponent(UITransform).setContentSize(w, h);
    parent.addChild(n);
    return n;
}

function label(parent: Node, text: string, size: number, x: number, y: number, color = new Color(255, 244, 220, 255), w = 0): Label {
    const n = mk(parent, 'label', w, size + 6);
    const l = n.addComponent(Label);
    l.string = text;
    l.fontSize = size;
    l.lineHeight = size + 4;
    l.color = color;
    if (w > 0) {
        l.overflow = Label.Overflow.SHRINK;
        l.horizontalAlign = Label.HorizontalAlign.CENTER;
    }
    n.setPosition(x, y, 0);
    return l;
}

function box(parent: Node, name: string, w: number, h: number, fill: Color, stroke: Color): Node {
    const n = mk(parent, name, w, h);
    const g = n.addComponent(Graphics);
    g.fillColor = fill;
    g.strokeColor = stroke;
    g.lineWidth = 2;
    g.roundRect(-w / 2, -h / 2, w, h, 10);
    g.fill();
    g.stroke();
    return n;
}

function setLayer(n: Node): void {
    n.layer = Layers.Enum.UI_2D;
    for (const c of n.children) setLayer(c);
}

interface LiveGroup {
    group: ShowGroup;
    heads: [QHeadView, QHeadView];
    cx: number;
    cy: number;
    taps: number;
    phase: number;
}

export class SeasonShowLayer {
    private readonly _host: SeasonShowHost;
    private readonly _pool: QActorPool<QHeadView>;
    private readonly _faces = new WorldMapFaces();
    /** 還在等臉的 Q 頭（臉載好就換上，換好移出） */
    private _pendingFaces: { v: QHeadView; sideId: string; ally: boolean }[] = [];
    /** 演出開始前等這段要用的臉，最多等這麼久（毫秒） */
    private _faceWaitMs = 0;
    private _faceKeys: string[] = [];
    private readonly _headsRoot: Node;
    private readonly _marker: Graphics;
    /** 交戰特效共用一支 Graphics（刀光／箭雨／火攻），不建貼圖、不逐組建節點 */
    private readonly _fx: Graphics;
    private _fxSlots: FxSlot[] = [];
    private _fxMs = 0;
    private _fxAcc = 0;
    private _fxDrawn = false;
    private readonly _bubble: Node;
    private readonly _bubbleText: Label;
    private readonly _ui: Node;
    private readonly _card: Node;
    private readonly _cardTitle: Label;
    private readonly _cardBody: Label;
    private readonly _stamp: Node;
    private readonly _stampLabel: Label;
    private readonly _hint: Label;
    private readonly _btnSeg: Node;
    private readonly _btnAll: Node;
    private readonly _btnSpeed: Node;
    private readonly _btnSpeedLabel: Label;
    private readonly _btnAck: Node;
    private readonly _plaques: Node[] = [];
    /** 全螢幕點擊區：只在事件演出（closeup 骨架）中開啟，點一下前進一步 */
    private readonly _tapArea: Node;
    /** 目前這件 closeup 的逐步演出狀態；null＝沒在演 */
    private _eventShow: EventShowState | null = null;
    private _eventCard: ShowCard | null = null;
    private _eventIdx = -1;
    private _sceneCleared = false;

    private _runner: SeasonShowRunner | null = null;
    private _opts: SeasonShowStartOptions | null = null;
    private _live: LiveGroup[] = [];
    private _segId: SegmentId | null = null;
    private _beat = -1;
    private _t = 0;
    private _talkGroup = -1;
    private _captures: CaptureTracker | null = null;
    private _lastW = -1;
    private _lastH = -1;
    private _destroyed = false;

    constructor(host: SeasonShowHost, maxGroups: number) {
        this._host = host;
        this._pool = createQHeadPool(Math.max(2, maxGroups * 2 + 2));
        this._headsRoot = mk(host.content, 'season_show_heads', host.mapW, host.mapH);
        this._marker = mk(host.content, 'season_show_marker', host.mapW, host.mapH).addComponent(Graphics);
        this._fx = mk(host.content, 'season_show_fx', host.mapW, host.mapH).addComponent(Graphics);
        this._bubble = box(host.content, 'season_show_bubble', 300, 84, new Color(255, 248, 228, 245), new Color(120, 84, 40, 255));
        this._bubbleText = label(this._bubble, '', 18, 0, 0, new Color(60, 36, 20, 255), 280);
        this._bubbleText.node.getComponent(UITransform)!.setContentSize(280, 70);
        this._bubbleText.overflow = Label.Overflow.SHRINK;
        this._bubble.active = false;

        this._ui = mk(host.root, 'season_show_ui');
        this._tapArea = mk(this._ui, 'event_tap_area', 0, 0);
        this._tapArea.on(Node.EventType.TOUCH_END, () => this._tapEventShow());
        this._tapArea.active = false;
        this._card = box(this._ui, 'card', 560, 118, new Color(46, 34, 24, 238), new Color(214, 188, 128, 255));
        this._cardTitle = label(this._card, '', 24, 0, 28, new Color(255, 232, 170, 255), 470);
        this._cardBody = label(this._card, '', 20, 0, -16, new Color(255, 244, 220, 255), 470);
        this._cardBody.node.getComponent(UITransform)!.setContentSize(470, 56);
        this._stamp = box(this._card, 'stamp', 54, 54, new Color(170, 36, 30, 235), new Color(255, 214, 190, 255));
        this._stamp.setPosition(240, 0, 0);
        this._stampLabel = label(this._stamp, '', 30, 0, 0, new Color(255, 240, 220, 255));
        this._stamp.active = false;
        this._card.active = false;
        this._hint = label(this._ui, t('season_show.talk.hint'), 18, 0, 0, new Color(255, 236, 190, 255), 420);
        this._hint.node.active = false;

        const mkBtn = (name: string, key: string, onTap: () => void): { node: Node; label: Label } => {
            const n = box(this._ui, name, BTN_W, BTN_H, new Color(70, 52, 36, 240), new Color(214, 188, 128, 255));
            const l = label(n, t(key), 18, 0, 0, new Color(255, 240, 210, 255), BTN_W - 12);
            n.on(Node.EventType.TOUCH_END, onTap);
            return { node: n, label: l };
        };
        this._btnSeg = mkBtn('btn_seg', 'season_show.btn.skipSeg', () => this._runner?.skipSegment()).node;
        this._btnAll = mkBtn('btn_all', 'season_show.btn.skipAll', () => this._runner?.skipAll()).node;
        const sp = mkBtn('btn_speed', 'season_show.btn.speed', () => this._toggleSpeed());
        this._btnSpeed = sp.node;
        this._btnSpeedLabel = sp.label;
        this._btnAck = mkBtn('btn_ack', 'season_show.btn.ack', () => this._runner?.dismissHeadline()).node;
        this._ui.active = false;
        this._bubble.on(Node.EventType.TOUCH_END, () => this._closeTalk());
    }

    get running(): boolean {
        return !!this._runner && !this._runner.done;
    }

    get segment(): SegmentId | null {
        return this._segId;
    }

    get liveGroupCount(): number {
        return this._live.length;
    }

    get runner(): SeasonShowRunner | null {
        return this._runner;
    }

    /** 對話泡泡目前開著哪一組（-1＝沒開），QA 與測試用 */
    get talkingGroup(): number {
        return this._talkGroup;
    }

    start(opts: SeasonShowStartOptions): void {
        this.stop();
        this._opts = opts;
        this._captures = createCaptureTracker(opts.script.events);
        this._runner = new SeasonShowRunner(opts.script, opts.tuning);
        this._faces.ensureLoaded();
        this._faceKeys = Array.from(new Set(opts.script.groups.flatMap((g) => g.sides)));
        this._faces.prefetch(this._faceKeys);
        this._faceWaitMs = 0;
        this._host.resetView();
        this._ui.active = true;
        this._segId = null;
        this._beat = -1;
        this._t = 0;
        this._relayout(true);
    }

    /** 收掉演出：Q 頭還回池、隱藏所有疊層 */
    stop(): void {
        // 換場景時節點與元件可能已被引擎先銷毀：每步獨立、失效就略過，_runner／狀態一定清掉，重複呼叫也安全
        runAllSafely([
            // 所有離開路徑（跳過、播完、換段、收面板、銷毀）都經過這裡：先還原清場
            () => this._endEventShow(),
            () => this._releaseHeads(),
            () => this._closeTalk(),
            () => { if (isAlive(this._marker) && isAlive(this._marker.node)) this._marker.clear(); },
            () => this._clearFx(),
            () => { if (isAlive(this._ui)) this._ui.active = false; },
            () => { if (isAlive(this._card)) this._card.active = false; },
            () => this._clearPlaques(),
        ]);
        this._fxSlots = [];
        this._live = [];
        this._runner = null;
        this._segId = null;
    }

    dispose(): void {
        if (this._destroyed) return;
        this._destroyed = true;
        this.stop();
        // Graphics 的 .node 在元件被銷毀後是 null，不可直接 .isValid
        destroyAlive([this._headsRoot, this._marker?.node, this._fx?.node, this._bubble, this._ui]);
    }

    /** 點到地圖空白處（不是 Q 頭）時由面板呼叫 */
    onBlankTap(): void {
        this._closeTalk();
    }

    /** 某組 Q 頭被點：展開該組對話（同時只展開一組）；回傳是否有這一組 */
    tapGroup(index: number): boolean {
        const g = this._live[index];
        if (!g) return false;
        const sameOpen = this._talkGroup === index;
        const d = dialogueFor(g.group, sameOpen ? g.taps + 1 : g.taps);
        if (sameOpen) g.taps++;
        this._talkGroup = index;
        this._showTalk(g, d.lines.map((l) => tr(l.key, l.zhTW)));
        return true;
    }

    update(dt: number): void {
        const runner = this._runner;
        if (!runner || this._destroyed) return;
        this._t += dt;
        this._relayout(false);
        if (this._faceWaitMs < SHOW_FACE_WAIT_MS && this._faceKeys.some((k) => !this._faces.settled(k))) {
            // 先等這段要用的臉載好（最多 1 秒），演出時間不走
            this._faceWaitMs += dt * 1000;
            return;
        }
        this._faceWaitMs = SHOW_FACE_WAIT_MS;
        if (this._pendingFaces.length > 0) this._retryFaces();
        runner.update(dt);
        const cur = runner.current;
        if (!cur) {
            const done = this._opts?.onFinish;
            this._flushCaptures();
            this.stop();
            if (done) done();
            return;
        }
        if (cur.id !== this._segId) this._enter(cur.id);
        this._animateHeads();
        this._updateFx(dt);
        const count = this._beatCount(cur.id);
        const beat = runner.beatIndex(count);
        if (beat !== this._beat) {
            this._beat = beat;
            this._showBeat(cur.id, beat);
        }
        this._stepEventShow(dt, cur.id);
        // 按鈕顯隱：S 級特寫不可略過本段；頭條只留「知道了」；「全部略過」在特寫全程可按（含 S 級）
        const isHeadline = cur.id === 'headline';
        this._btnSeg.active = cur.skippable && !runner.staticMode;
        this._btnAll.active = !runner.staticMode && !isHeadline && cur.id !== 'exit';
        this._btnSpeed.active = !runner.staticMode && !isHeadline && cur.id !== 'exit';
        this._btnAck.active = isHeadline && cur.dismissable;
        this._hint.node.active = (cur.id === 'worldMove' || cur.id === 'closeup') && !runner.staticMode && this._talkGroup < 0;
    }

    // ------------------------------------------------------------ 段落進出

    private _enter(id: SegmentId): void {
        this._segId = id;
        this._beat = -1;
        this._endEventShow();
        this._closeTalk();
        this._marker.clear();
        this._clearPlaques();
        const keepHeads = (id === 'worldMove' || id === 'closeup') && !this._runner?.staticMode;
        if (!keepHeads) this._releaseHeads();
        else if (this._live.length === 0) this._spawnHeads();
        this._stamp.active = false;
        if (id === 'headline') this._buildPlaques();
        this._card.active = id !== 'headline';
        this._card.setScale(1, 1, 1);
    }

    private _beatCount(id: SegmentId): number {
        const s = this._opts?.script;
        if (!s || !this._runner) return 1;
        if (this._runner.staticMode && id === 'closeup') return Math.max(1, s.planSkipAll.staticCards.length);
        switch (id) {
            case 'worldMove': return Math.max(1, s.worldCards.length);
            case 'closeup': return Math.max(1, s.closeups.length);
            case 'rumor': return Math.max(1, s.rumorCards.length);
            case 'verify': return Math.max(1, s.verifyCards.length);
            default: return 1;
        }
    }

    private _cityLabel(cityId?: string): string {
        if (!cityId) return '';
        const c = this._host.geo()?.cityById(cityId);
        return c ? cityName(c) : cityId;
    }

    private _setCard(title: string, body: string, stamp = ''): void {
        this._cardTitle.string = title;
        this._cardBody.string = body;
        this._stamp.active = stamp.length > 0;
        this._stampLabel.string = stamp;
    }

    private _showBeat(id: SegmentId, beat: number): void {
        const o = this._opts;
        if (!o) return;
        const s = o.script;
        this._marker.clear();
        if (id === 'entry') {
            this._setCard(fmt(t('season_show.banner.entry'), { season: o.seasonLabel }), '');
        } else if (id === 'worldMove') {
            const c = s.worldCards[beat];
            if (!c) { this._card.active = false; return; }
            this._fireCapture(c.eventId);
            this._card.active = true;
            this._setCard(`${this._cityLabel(c.cityId)}　${kindText(c.kind)}`, this._moreText(), c.grade === 'S' ? t('season_show.stamp.urgent') : '');
            if (!c.hasHeads) this._flag(c.cityId);
        } else if (id === 'closeup') {
            if (this._runner?.staticMode) {
                const sc = s.planSkipAll.staticCards[beat];
                const c = sc ? s.events.get(sc.eventId) : undefined;
                if (sc) this._fireCapture(sc.eventId);
                if (c) this._setCard(`${this._cityLabel(c.event.cityId)}　${kindText(c.event.kind)}`, t('season_show.closeup.detail'), t('season_show.stamp.urgent'));
                return;
            }
            const c = s.closeups[beat];
            if (!c) return;
            this._fireCapture(c.eventId);
            this._closeTalk();
            // 特寫改依序出場（規格「每件事的步驟」）：清場 → 標題 → 第一位 → 對手 → 結果 → 面板；一次只出一個焦點
            const idx = this._live.findIndex((g) => g.group.eventId === c.eventId);
            this._eventCard = c;
            this._eventIdx = idx;
            this._eventShow = createEventShowState({
                hasOpponent: idx >= 0 && this._live[idx].group.sides.length >= 2,
                hasMarch: false,
            });
            this._renderEventStep(currentEventShowStep(this._eventShow)!);
            this._tapArea.active = true;
        } else if (id === 'rumor') {
            const r = s.rumorCards[beat];
            if (!r) return;
            const text = fmt(tr(r.textKey, TEXTS[r.textKey] ?? r.textKey), { city: this._cityLabel(r.cityId), kind: kindText(r.kind) });
            this._setCard(`${this._cityLabel(r.cityId)}　${tr(kindKey(r.kind), kindText(r.kind))}`, text, t('season_show.stamp.rumor'));
            this._mist(r.cityId);
        } else if (id === 'verify') {
            const v = s.verifyCards[beat];
            if (!v) return;
            const ok = v.verdict === 'confirmed';
            this._setCard(t(ok ? 'season_show.reveal.confirmed' : 'season_show.reveal.refuted'), '', t(ok ? 'season_show.stamp.confirmed' : 'season_show.stamp.refuted'));
        }
    }

    private _fireCapture(eventId: string): void {
        const c = this._captures?.take(eventId);
        if (c) this._opts?.onCityCaptured?.(c);
    }

    private _flushCaptures(): void {
        const rest = this._captures?.takeRest() ?? [];
        rest.forEach((c) => this._opts?.onCityCaptured?.(c));
    }

    /** 特寫逐步演出：每幀推進；步驟換了才重畫（自動計時或點一下） */
    private _stepEventShow(dt: number, segId: SegmentId): void {
        const ev = this._eventShow;
        if (!ev) return;
        if (segId !== 'closeup' || this._runner?.staticMode) {
            this._endEventShow();
            return;
        }
        const next = tickEventShow(ev, dt * 1000);
        if (isEventShowDone(next)) {
            this._endEventShow();
            return;
        }
        const before = currentEventShowStep(ev);
        const now = currentEventShowStep(next);
        this._eventShow = next;
        if (now && now !== before) this._renderEventStep(now);
    }

    /** 點一下：前進一步；最後一步之後點擊即還原介面 */
    private _tapEventShow(): void {
        const ev = this._eventShow;
        if (!ev) return;
        const next = tapEventShow(ev);
        if (isEventShowDone(next)) {
            this._endEventShow();
            return;
        }
        this._eventShow = next;
        this._renderEventStep(currentEventShowStep(next)!);
    }

    /** 一步用現有元素呈現：清場 → 標題 → 第一位 → 對手 → 結果章 → 面板（一次一個焦點） */
    private _renderEventStep(id: EventShowStepId): void {
        const c = this._eventCard;
        if (!c) return;
        const title = `${this._cityLabel(c.cityId)}　${kindText(c.kind)}`;
        const urgent = c.grade === 'S' ? t('season_show.stamp.urgent') : '';
        switch (id) {
            case 'clear':
                this._setCleared(true);
                this._card.active = false;
                this._stamp.active = false;
                break;
            case 'push':
                this._card.active = true;
                this._setCard(title, '', '');
                break;
            case 'firstActor':
                // 例外：S 級特寫的當事人台詞自動出現（§3A 第 3 點）；其餘仍等玩家點
                if (this._eventIdx >= 0 && c.grade === 'S') this.tapGroup(this._eventIdx);
                break;
            case 'march':
            case 'opponent':
                // 對手焦點由 _animateHeads 依 closeup 焦點放大；行軍目前特寫沒有資料，不會走到
                break;
            case 'result':
                this._setCard(title, '', urgent);
                break;
            case 'panel':
                this._setCard(title, t('season_show.closeup.detail'), urgent);
                break;
        }
    }

    /** 結束逐步演出：還原清場、收點擊區與字卡；離開任何段或跳過都走這裡 */
    private _endEventShow(): void {
        const was = this._eventShow !== null;
        this._eventShow = null;
        this._eventCard = null;
        this._eventIdx = -1;
        if (isAlive(this._tapArea)) this._tapArea.active = false;
        if (was && isAlive(this._card)) {
            this._card.active = false;
            this._stamp.active = false;
        }
        this._setCleared(false);
    }

    private _setCleared(on: boolean): void {
        if (this._sceneCleared === on) return;
        this._sceneCleared = on;
        this._host.setSceneCleared?.(on);
    }

    private _moreText(): string {
        const s = this._opts?.script;
        if (!s) return '';
        const more = s.worldCards.filter((c) => !c.hasHeads).length;
        return more > 0 ? fmt(t('season_show.more'), { n: more }) : '';
    }

    // ------------------------------------------------------------ Q 頭

    private _point(cityId: string | undefined, fallbackIndex: number): { x: number; y: number } {
        const p: MapPt | null = cityId ? this._host.geo()?.cityPoint(cityId) ?? null : null;
        if (p) return { x: (p.x - 0.5) * this._host.mapW, y: (0.5 - p.y) * this._host.mapH };
        const a = fallbackIndex * 2.4;
        return { x: Math.cos(a) * 320, y: Math.sin(a) * 240 };
    }

    private _spawnHeads(): void {
        const groups = this._opts?.script.groups ?? [];
        groups.forEach((g, i) => {
            const a = this._pool.acquire();
            const b = this._pool.acquire();
            if (!a || !b) {
                if (a) this._pool.release(a);
                if (b) this._pool.release(b);
                return;
            }
            const pos = this._point(g.cityId, i);
            const live: LiveGroup = { group: g, heads: [a, b], cx: pos.x, cy: pos.y, taps: 0, phase: i * 0.7 };
            [a, b].forEach((v, side) => {
                this._setupHead(v, g.sides[side], side === 0);
                this._headsRoot.addChild(v.root);
                setLayer(v.root);
                v.root.active = true;
                v.head.on(Node.EventType.TOUCH_END, () => this.tapGroup(this._live.indexOf(live)), this);
            });
            this._live.push(live);
        });
        this._planFx();
    }

    private _setupHead(v: QHeadView, sideId: string, ally: boolean): void {
        const frame = this._faces.frameFor(sideId, false, v);
        const name = nationName(sideId) ?? '';
        if (frame) {
            v.setBoxHead(frame, HEAD_PX, {
                circular: true, frameColor: ally ? new Color(120, 170, 235, 255) : new Color(235, 120, 110, 255),
                outline: new Color(255, 255, 255, 255), ringPx: 3, outlinePx: 2, crop: { scale: 1, dy: 0 }, name, lift: 0.55 * HEAD_PX,
            });
        } else {
            // 臉還沒好：旗色圓＋姓氏，載好後 _retryFaces 換上真臉；不出現方塊
            v.setBadge(ally ? new Color(120, 170, 235, 255) : new Color(235, 120, 110, 255), HEAD_PX, surnameFor(sideId) || name.slice(0, 1));
            if (!this._pendingFaces.some((p) => p.v === v)) this._pendingFaces.push({ v, sideId, ally });
        }
    }

    private _retryFaces(): void {
        const list = this._pendingFaces;
        for (let i = list.length - 1; i >= 0; i--) {
            const p = list[i];
            if (this._faces.frameFor(p.sideId, false) === null) continue;
            list.splice(i, 1);
            this._setupHead(p.v, p.sideId, p.ally);
        }
    }

    /** 依腳本規劃交戰特效（只有 clash 組、同時 ≤3；上限可被 tuning.show.fxMaxConcurrent 壓低） */
    private _planFx(): void {
        const groups = this._opts?.script.groups ?? [];
        const cfg = this._opts?.tuning.show?.fxMaxConcurrent;
        this._fxSlots = planBattleFx(groups, DEFAULT_BATTLE_FX_TUNING, typeof cfg === 'number' ? cfg : undefined);
        this._fxMs = 0;
        this._fxAcc = 0;
    }

    private _clearFx(): void {
        this._fxSlots = [];
        if (this._fxDrawn && isAlive(this._fx) && isAlive(this._fx.node)) this._fx.clear();
        this._fxDrawn = false;
    }

    /** 30FPS 節流重畫；組在 live 才畫，離場（Q 頭收回）即清空 */
    private _updateFx(dt: number): void {
        if (this._fxSlots.length === 0 || this._live.length === 0) return;
        this._fxMs += dt * 1000;
        const [draw, acc] = fxShouldRedraw(this._fxAcc, dt, DEFAULT_BATTLE_FX_TUNING.fps);
        this._fxAcc = acc;
        if (!draw) return;
        const g = this._fx;
        g.clear();
        for (const slot of this._fxSlots) {
            const live = this._live.find((l) => l.group.eventId === slot.eventId);
            if (!live) continue;
            const f = fxFrameAt(slot.timeline, this._fxMs - slot.offsetMs);
            drawBattleFx(g, slot.timeline.kind, f, live.cx, live.cy + HEAD_PX * 0.7);
        }
        this._fxDrawn = true;
    }

    private _releaseHeads(): void {
        this._clearFx();
        this._pendingFaces = [];
        for (const g of this._live) {
            for (const v of g.heads) {
                v.head.targetOff(this);
                this._faces.releaseOwner(v);
                v.clearFaceFrames();
                this._pool.release(v);
            }
        }
        this._live = [];
    }

    private _animateHeads(): void {
        const T = this._t;
        const focus = this._segId === 'closeup' ? this._focusEventId() : null;
        for (const g of this._live) {
            const p = T * 6 + g.phase;
            const hop = Math.abs(Math.sin(p)) * 10;
            let dx = GROUP_GAP;
            let jitter = 0;
            let ang = 0;
            switch (g.group.anim) {
                case 'clash': dx = GROUP_GAP + 12 * Math.sin(p * 0.7); break;
                case 'bow': dx = GROUP_GAP; ang = 10 * Math.sin(T * 3 + g.phase); break;
                case 'bump': dx = GROUP_GAP * 0.5 + 14 * Math.abs(Math.sin(p * 0.5)); break;
                case 'cheer': dx = GROUP_GAP + 6; break;
                case 'flee': jitter = Math.sin(T * 40 + g.phase) * 3; break;
                default: dx = GROUP_GAP + 18 * Math.sin(T * 1.2 + g.phase);
            }
            const dim = focus !== null && focus !== g.group.eventId;
            const scale = focus === g.group.eventId ? 1.35 : dim ? 0.8 : 1;
            g.heads.forEach((v, side) => {
                const dir = side === 0 ? -1 : 1;
                v.root.setPosition(g.cx + dir * dx + jitter, g.cy + hop * (side === 0 ? 1 : 0.7), 0);
                v.root.setScale(scale, scale, 1);
                v.head.angle = g.group.anim === 'bow' ? ang * dir : g.group.anim === 'flee' ? Math.sin(T * 30 + side) * 8 : 0;
            });
        }
        if (this._talkGroup >= 0) this._placeBubble(this._live[this._talkGroup]);
    }

    private _focusEventId(): string | null {
        const s = this._opts?.script;
        const b = Math.max(0, this._beat);
        return s?.closeups[b]?.eventId ?? null;
    }

    // ------------------------------------------------------------ 對話

    private _showTalk(g: LiveGroup, lines: string[]): void {
        this._bubbleText.string = lines.join('\n');
        this._bubble.active = true;
        this._bubble.setSiblingIndex(this._host.content.children.length - 1);
        this._placeBubble(g);
    }

    private _placeBubble(g: LiveGroup | undefined): void {
        if (!g) return;
        const s = 1 / Math.max(0.2, this._host.mapScale());
        this._bubble.setScale(s, s, 1);
        this._bubble.setPosition(g.cx, g.cy + (HEAD_PX * 1.9 + 60 * 0.5) * s, 0);
    }

    private _closeTalk(): void {
        this._talkGroup = -1;
        if (isAlive(this._bubble)) this._bubble.active = false;
    }

    // ------------------------------------------------------------ 傳聞標記與旗

    private _mist(cityId?: string): void {
        const p = this._point(cityId, 0);
        const g = this._marker;
        g.clear();
        g.strokeColor = new Color(230, 220, 190, 220);
        g.lineWidth = 3;
        for (let i = 0; i < 12; i += 2) {
            const a0 = (i / 12) * Math.PI * 2;
            const a1 = ((i + 1) / 12) * Math.PI * 2;
            g.moveTo(p.x + Math.cos(a0) * 34, p.y + Math.sin(a0) * 34);
            g.lineTo(p.x + Math.cos(a1) * 34, p.y + Math.sin(a1) * 34);
        }
        g.stroke();
        g.fillColor = new Color(240, 236, 220, 70);
        g.circle(p.x, p.y, 30);
        g.fill();
    }

    private _flag(cityId?: string): void {
        const p = this._point(cityId, 3);
        const g = this._marker;
        g.fillColor = new Color(214, 70, 60, 255);
        g.moveTo(p.x, p.y);
        g.lineTo(p.x, p.y + 34);
        g.lineTo(p.x + 22, p.y + 26);
        g.lineTo(p.x, p.y + 18);
        g.close();
        g.fill();
    }

    // ------------------------------------------------------------ 頭條

    private _buildPlaques(): void {
        const list = this._opts?.script.headlines ?? [];
        list.forEach((h, i) => {
            const n = box(this._ui, `plaque_${i}`, 520, 104, new Color(92, 62, 36, 245), new Color(236, 206, 140, 255));
            const title = h.source === 'reveal'
                ? t(h.verdict === 'confirmed' ? 'season_show.reveal.confirmed' : 'season_show.reveal.refuted')
                : `${this._cityLabel(h.cityId)}　${tr(kindKey(h.kind), kindText(h.kind))}`;
            label(n, `${i + 1}．${title}`, 24, 0, 24, new Color(255, 240, 200, 255), 480);
            h.actions.slice(0, 3).forEach((a, k, arr) => {
                const b = box(n, `act_${a.id}`, 140, 34, new Color(60, 40, 26, 245), new Color(214, 188, 128, 255));
                b.setPosition((k - (arr.length - 1) / 2) * 150, -22, 0);
                label(b, t(`season_show.action.${a.id}`), 17, 0, 0, new Color(255, 240, 210, 255), 128);
                b.on(Node.EventType.TOUCH_END, () => this._opts?.onAction?.(a, h));
            });
            n.active = false;
            this._plaques.push(n);
        });
        this._relayout(true);
    }

    private _clearPlaques(): void {
        for (const n of this._plaques) if (n.isValid) n.destroy();
        this._plaques.length = 0;
    }

    private _updatePlaques(): void {
        // 木牌依進度逐塊落下
        const p = this._runner?.progress ?? 1;
        const n = this._plaques.length;
        this._plaques.forEach((pl, i) => {
            pl.active = p >= (i / Math.max(1, n)) * 0.6;
        });
    }

    // ------------------------------------------------------------ 版面與控制

    private _toggleSpeed(): void {
        const r = this._runner;
        if (!r) return;
        r.setDouble(!r.doubleSpeed);
        this._btnSpeedLabel.string = t(r.doubleSpeed ? 'season_show.btn.speedOn' : 'season_show.btn.speed');
    }

    private _relayout(force: boolean): void {
        const ui = this._host.root.getComponent(UITransform);
        if (!ui) return;
        if (this._segId === 'headline') this._updatePlaques();
        if (!force && ui.width === this._lastW && ui.height === this._lastH) return;
        this._lastW = ui.width;
        this._lastH = ui.height;
        const W = ui.width;
        const H = ui.height;
        this._tapArea.getComponent(UITransform)?.setContentSize(W, H);
        this._card.setPosition(0, H / 2 - 120, 0);
        this._hint.node.setPosition(0, -H / 2 + 92, 0);
        const y = -H / 2 + 40;
        this._btnSeg.setPosition(-BTN_W - 16, y, 0);
        this._btnAll.setPosition(0, y, 0);
        this._btnSpeed.setPosition(BTN_W + 16, y, 0);
        this._btnAck.setPosition(0, y, 0);
        this._plaques.forEach((p, i) => p.setPosition(0, H / 2 - 150 - i * 118, 0));
        void W;
    }
}
