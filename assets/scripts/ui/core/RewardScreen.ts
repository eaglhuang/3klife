/**
 * RewardScreen — the shared "you received something" screen. Thin cc view over RewardScreenLogic,
 * built on the mission report's base, palette and reveal rhythm.
 *
 * It never grants or saves: callers credit first, then hand the amounts here. While it is open the
 * top resource bar shows the old values (RewardHold) and rolls up as the numbers land.
 *
 * Which entry to use: inside the lobby call LobbyEventModals.reward(), which also waits for season
 * and domestic popups. A full-screen flow outside that queue (an academy festival) creates its own
 * RewardScreen, awaits show() and destroys it. Never do both for one gain. Two reward screens never
 * overlap (rewardStage), but a screen of its own does not wait for other kinds of popup.
 */
import { Graphics, Label, Node, Sprite, Tween, tween, UITransform, Vec3 } from 'cc';
import {
    isResourceRow, REWARD_NAME, REWARD_TEXT, RewardFlow, RewardHold, rewardGradeText, rewardItems, rewardSourceText, rewardStage, rewardSubtitle,
    rewardTitle, rolledAmount,
    type RewardGoods, type RewardItem, type RewardNote, type RewardNotice, type RewardResource, type RewardText,
} from '../../core/reward/RewardScreenLogic';
import { services } from '../../core/managers/ServiceLoader';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import type { MissionIcon } from '../mission/MissionIconModel';
import { C, hex, MissionSceneArt, MissionScreenBase, type Cell } from '../mission/MissionScreenBase';
import { flashGlow, GAIN_AT, GAIN_STEP, popNode } from './RewardMotion';
import { rewardGoodsIcon, rewardGoodsName, rewardGoodsValue } from './RewardGoodsView';
import { rewardScreenLayout, type RewardScreenLayout } from './RewardScreenLayout';
import { SPOTLIGHT_CSS, spotlightLayout } from './RewardSpotlightLayout';
import { MaterialPlate } from '../components/MaterialPlate';
import { currentScreenCssScale } from './ReadableText';

export interface RewardScreenDeps {
    /** Translation with a zh-TW fallback (I18nSystem.tr) */
    tr(key: string, zhTW: string, ...args: string[]): string;
    onLocaleChanged(handler: () => void): () => void;
    /** Label of this resource in the top bar; null or omitted when there is none, so nothing flies */
    flyTarget?(res: RewardResource): Node | null;
    /** Redraw the top bar, which reads its values through `hold` */
    refreshBar?(): void;
    /** 設計 px → CSS px；省略時讀目前畫面 */
    cssScale?(): number;
}

const ICON: Readonly<Record<RewardResource, MissionIcon>> = { gold: 'gold', grain: 'grain', troops: 'troops', silver: 'silver', gems: 'gems', morale: 'fame', blindbox: 'chestMedium', knowledge: 'generalExp' };
const SCENE = { yamen: 'gov_hall', town: 'mkt_street' } as const;
const GLOW = '#ffcf4d';
/** 白瓷材質載入前的淺底色 */
const SPOT_PAPER = '#fbf6ea';
const ART_AT = 0.6;
const MAX_FACES = 5;
const ROW_FACE = 60;
const FLY_SECONDS = 0.55;
const ROLL_SECONDS = 0.6;

export class RewardScreen extends MissionScreenBase<RewardScreenLayout> {
    public readonly hold = new RewardHold();
    private readonly _flow = new RewardFlow();
    private readonly _scene: MissionSceneArt;
    private readonly _faces: GeneralRingAvatar[] = [];
    private readonly _faceRoot: Node;
    private readonly _flash: Node;
    private readonly _cells: Cell[] = [];
    private readonly _flyRoot: Node;
    /** Avatars of affinity rows, by cell index */
    private readonly _rowFaces: GeneralRingAvatar[] = [];
    /** Small source lines under resource rows, by cell index */
    private readonly _rowNotes: Label[] = [];
    /** Sprite frame path each goods row is waiting for, by cell index */
    private readonly _rowArt: string[] = [];
    /** Timers of the reveal and of the collect phase */
    private readonly _clock = { t: 0 };
    /** 單一數值版型的跳動進度 */
    private readonly _spot = { p: 0 };
    private readonly _plates = new Map<string, Node>();
    private readonly _raiser = { t: 0 };
    private readonly _unsubscribe: () => void;
    private _waiters: Array<() => void> = [];
    /** Count-up tween of the top bar; a plain object, so the engine does not stop it with the node */
    private _roll: { p: number } | null = null;
    /** Set once the node is being destroyed (scene change): nothing may draw or wait after that */
    private _gone = false;

    constructor(parent: Node, private readonly _deps: RewardScreenDeps) {
        super(parent, 'RewardScreen');
        this._scene = new MissionSceneArt(this._root);
        this._faceRoot = this._child('Faces', this._root);
        this._flash = this._child('Flash', this._root);
        this._flash.addComponent(Graphics);
        this._flyRoot = this._child('Fly', this.node);
        this.node.on(Node.EventType.TOUCH_END, this._onTap, this);
        // Fires before the children are destroyed, and also when nobody calls destroy()
        this.node.once(Node.EventType.NODE_DESTROYED, this._onNodeDestroyed, this);
        this._unsubscribe = _deps.onLocaleChanged(() => { if (this.alive() && this.node.active && this._flow.current && this._flow.phase !== 'collecting') this._render(); });
    }

    /** A reward is open or waiting for another reward screen to close */
    public get isBusy(): boolean {
        return this._flow.phase !== 'idle';
    }

    public alive(): boolean {
        return !this._gone && this.node.isValid;
    }

    /** The top bar keeps the old values from now on, for a notice that is shown later with `reserved` */
    public reserve(notice: RewardNotice): void {
        if (!this.alive()) return;
        this.hold.hold(notice.amounts);
        this._deps.refreshBar?.();
    }

    /** Queue one reward; resolves when the screen has been collected and is gone */
    public show(notice: RewardNotice | null, reserved = false): Promise<void> {
        if (!notice || !this.alive()) return Promise.resolve();
        const done = new Promise<void>((resolve) => { this._waiters.push(resolve); });
        if (!reserved) this.reserve(notice);
        if (this._flow.push(notice)) rewardStage.take(this, () => this._open());
        return done;
    }

    /**
     * Numbers only, no card: for a reward another screen has just presented (the mission report).
     * Does nothing while the card is open or waiting, or when the top bar shows none of these resources.
     */
    public fly(notice: RewardNotice | null): Promise<void> {
        if (!notice || !this.alive() || this.node.active || this.isBusy) return Promise.resolve();
        const items = rewardItems(notice.amounts, notice.affinity, notice.items);
        if (!items.some((item) => this._flyTarget(item))) return Promise.resolve();
        const done = new Promise<void>((resolve) => { this._waiters.push(resolve); });
        this.reserve(notice);
        this._flow.push(notice);
        this._flow.tap();
        this._flow.tap();
        this._alignToParent();
        this._bringUp();
        this._fadeIn();
        this._collect((i) => new Vec3((i - (items.length - 1) / 2) * 220, 0, 0));
        return done;
    }

    public close(): void {
        const wasBusy = this.isBusy;
        this._stop();
        Tween.stopAllByTarget(this._raiser);
        this._stopRoll();
        this._flow.reset();
        this.hold.clear();
        this._clearFlights();
        [...this._faces, ...this._rowFaces].forEach((face) => face?.clear());
        this._scene.release();
        if (this.alive() && this.node.active) this._hide();
        // A screen closed while still waiting for its turn was holding old values too.
        // Not while being destroyed: the top bar belongs to the same dying scene.
        if (wasBusy && !this._gone) this._deps.refreshBar?.();
        rewardStage.leave(this);
        const waiters = this._waiters;
        this._waiters = [];
        waiters.forEach((resolve) => resolve());
    }

    public override destroy(): void {
        this._unsubscribe();
        super.destroy();
    }

    private _onNodeDestroyed(): void {
        this._gone = true;
        this._unsubscribe();
        this.close();
    }

    /** A destroyed node has no child list any more */
    private _clearFlights(): void {
        if (!this._flyRoot.isValid) return;
        this._flyRoot.children.forEach((node) => Tween.stopAllByTarget(node));
        this._flyRoot.destroyAllChildren();
    }

    private _stopRoll(): void {
        if (this._roll) Tween.stopAllByTarget(this._roll);
        this._roll = null;
    }

    protected _onResize(): void {
        if (!this.alive() || !this.node.active || !this._flow.current || this._flow.phase === 'collecting') return;
        this._render();
    }

    private _open(): void {
        if (!this.alive()) return;
        this._stop();
        const wasClosed = !this.node.active;
        this._bringUp();
        this._root.active = true;
        this._shade.node.active = true;
        this._render();
        this._play();
        if (wasClosed) this._fadeIn();
        // Panels opened later (daily news, season popups) must not cover an uncollected reward
        Tween.stopAllByTarget(this._raiser);
        tween(this._raiser).delay(0.2).call(() => { if (this.node.isValid) this.node.setSiblingIndex(this._parent.children.length - 1); }).union().repeatForever().start();
    }

    private _stop(): void {
        Tween.stopAllByTarget(this._clock);
        Tween.stopAllByTarget(this._spot);
        for (const node of [this._flash, this._faceRoot, this._scene.node, ...this._cells.map((c) => c.node)]) Tween.stopAllByTarget(node);
    }

    private _play(): void {
        if (this._flow.current?.spotlight) { this._playSpotlight(); return; }
        const items = this._items();
        const title = this._title();
        this._flash.active = false;
        this._cells.forEach((c) => { c.node.active = false; });
        popNode(title.node, 1.9, 1);
        this._faceRoot.setScale(0, 0, 1);
        const at = (time: number, run: () => void): void => { tween(this._clock).delay(time).call(run).start(); };
        at(ART_AT, () => popNode(this._faceRoot, 0.3, 1.14));
        items.forEach((item, i) => at(GAIN_AT + i * GAIN_STEP, () => this._popGain(i)));
        at(GAIN_AT + items.length * GAIN_STEP, () => {
            this._flow.animationDone();
            this._renderHint();
        });
    }

    private _popGain(i: number): void {
        const node = this._cells[i].node;
        node.active = true;
        popNode(node, 0.3, 1.14);
        const r = this._layout.gains[i];
        this._place(this._flash, r);
        flashGlow(this._flash, r.w, r.h, (g) => { g.fillColor = hex(GLOW, 42); });
    }

    private _showAll(): void {
        this._stop();
        if (this._flow.current?.spotlight) {
            this._spotValue(1);
            return;
        }
        this._flash.active = false;
        this._faceRoot.setScale(1, 1, 1);
        this._items().forEach((_, i) => {
            const node = this._cells[i].node;
            node.setScale(1, 1, 1);
            node.active = true;
        });
        this._renderHint();
    }

    private _onTap(): void {
        const tap = this._flow.tap();
        if (tap === 'finish') this._showAll();
        else if (tap === 'collect') this._collect();
    }

    private _tr(text: RewardText, ...args: string[]): string {
        return this._deps.tr(text.key, text.zhTW, ...args);
    }

    private _items(): RewardItem[] {
        const notice = this._flow.current!;
        return rewardItems(notice.amounts, notice.affinity, notice.items);
    }

    private _flyTarget(item: RewardItem): Node | null {
        return isResourceRow(item) ? this._deps.flyTarget?.(item.res) ?? null : null;
    }

    private _title(): Label {
        return this._text('title', this._tr(rewardTitle(this._flow.current!)), this._layout.title, 58, C.title, 'center', true);
    }

    private _renderHint(): void {
        this._text('hint', this._tr(this._flow.phase === 'animating' ? REWARD_TEXT.tapShow : REWARD_TEXT.tapCollect), this._layout.hint, 30, C.sub, 'center');
    }

    /** Draws texts and art only; which rewards are visible belongs to the reveal */
    private _render(): void {
        const notice = this._flow.current!;
        if (notice.spotlight) { this._renderSpotlight(); return; }
        const items = this._items();
        const grade = rewardGradeText(notice);
        const subtitle = rewardSubtitle(notice);
        const L = this._beginPage((w, h) => rewardScreenLayout(w, h, items.length, { grade: !!grade, subtitle: !!subtitle }));
        this._dimShade();
        this._panel(L.card, 30, C.panel, C.gold);
        this._title();
        // Long text shrinks to the card width (the labels use SHRINK); without data nothing is shown
        if (L.grade) this._text('grade', this._tr(grade!), L.grade, 46, notice.grade === 'fail' ? C.sub : C.title, 'center', true);
        else this._text('grade', '', null, 46, C.sub, 'center', true);
        this._text('subtitle', subtitle ?? '', L.subtitle, 28, C.sub, 'center');
        this._renderArt(notice);
        this._text('source', this._tr(rewardSourceText(notice)), L.source, 34, C.sub, 'center');
        items.forEach((item, i) => {
            this._cells[i] ??= this._makeCell();
            this._renderRow(i, item, isResourceRow(item) ? notice.notes?.[item.res] : undefined);
        });
        this._renderHint();
    }

    /** 共用白瓷材質板（不自畫）；節點同名重用 */
    private _plate(name: string, r: RewardScreenLayout['card'], kind: 'panel' | 'main', cssScale: number): void {
        let node = this._plates.get(name);
        if (!node) {
            node = this._child(name, this._layer);
            this._plates.set(name, node);
        }
        this._place(node, r);
        MaterialPlate.attach(node, { material: 'porcelain', kind, cssScale });
    }

    /** 半透明遮罩底 */
    private _dimShade(): void {
        this._shade.clear();
        this._shade.fillColor = hex(C.back, 215);
        const size = this.node.getComponent(UITransform)!.contentSize;
        this._shade.rect(-size.width / 2, -size.height / 2, size.width, size.height);
        this._shade.fill();
    }

    /** 數值由 0 跳到定值 */
    private _playSpotlight(): void {
        this._spot.p = 0;
        this._spotValue(0);
        popNode(this._faceRoot, 0.3, 1.14);
        const spot = this._spot;
        tween(spot).to(ROLL_SECONDS, { p: 1 }, { onUpdate: () => { if (this.alive()) this._spotValue(spot.p); } })
            .call(() => { if (!this.alive()) return; this._spotValue(1); this._flow.animationDone(); }).start();
    }

    private _spotValue(p: number): void {
        const spot = this._flow.current!.spotlight!;
        this._spot.p = p;
        const layout = this._layout as ReturnType<typeof spotlightLayout>;
        this._text('spotValue', this._tr(REWARD_TEXT.amount, `${rolledAmount(spot.amount, p)}${spot.suffix}`), layout.gains[0], SPOTLIGHT_CSS.value * layout.unit, C.ink, 'center', true);
    }

    private _renderSpotlight(): void {
        const notice = this._flow.current!;
        const spot = notice.spotlight!;
        const cssScale = this._deps.cssScale?.() ?? currentScreenCssScale();
        const L = this._beginPage((w, h) => spotlightLayout(w, h, cssScale)) as ReturnType<typeof spotlightLayout>;
        const font = (css: number): number => Math.round(css * L.unit);
        this._dimShade();
        // 淺色白瓷（spec-1227b 通用）：材質圖載好前先用淺底墊著
        this._panel(L.card, 30, SPOT_PAPER, C.gold);
        this._plate('SpotCard', L.card, 'panel', L.scale * cssScale);
        this._text('title', this._tr(spot.title), L.title, font(SPOTLIGHT_CSS.title), C.ink, 'center', true);
        const line = this._text('spotLine', this._tr(spot.line), L.source, font(SPOTLIGHT_CSS.line), C.ink, 'center');
        line.enableWrapText = true;
        line.lineHeight = Math.round(font(SPOTLIGHT_CSS.line) * 1.3);
        this._scene.node.active = false;
        this._place(this._faceRoot, L.art);
        const ids = notice.art.generalIds.slice(0, 2);
        const face = Math.min(L.art.h, L.art.w / 2.3);
        ids.forEach((id, i) => {
            this._faces[i] ??= new GeneralRingAvatar(this._faceRoot, face, `Face${i}`);
            this._faces[i].node.active = true;
            this._faces[i].resize(face);
            this._faces[i].node.setPosition((i - (ids.length - 1) / 2) * face * 1.15, 0, 0);
            this._faces[i].render({ generalId: id, tier: 1, gain: 0, gainText: '' });
        });
        // 主鈕只是提示：點任何地方都算（點擊由整個畫面處理，按鈕不另外接一次）
        this._panel(L.hint, L.hint.h / 2, SPOT_PAPER, C.gold);
        this._plate('SpotButton', L.hint, 'main', L.scale * cssScale);
        this._text('spotButton', this._tr(spot.button), L.hint, font(SPOTLIGHT_CSS.button), C.ink, 'center', true);
        this._spotValue(this._spot.p);
    }

    /** Affinity rows show the general's face where other rows show the resource icon */
    private _renderRow(i: number, item: RewardItem, note?: RewardNote): void {
        const cell = this._cells[i];
        this._rowArt[i] = '';
        if (item.res === 'item') {
            this._renderGoodsRow(i, item.goods);
            return;
        }
        const person = item.res === 'affinity' ? item : null;
        const icon: MissionIcon = item.res !== 'affinity' ? ICON[item.res] : item.amount < 0 ? 'relationDown' : 'friend';
        const label = person?.name ? this._tr(REWARD_TEXT.affinityOf, person.name) : this._tr(REWARD_NAME[item.res]);
        const tone = person && person.amount < 0 ? 'short' : undefined;
        this._renderCell(cell, { icon, value: this._amountText(item), label, tone }, this._layout.gains[i], this._layout.portrait);
        cell.icon.node.active = !person;
        this._renderRowNote(i, cell, note);
        if (!person) {
            if (this._rowFaces[i]) this._rowFaces[i].node.active = false;
            return;
        }
        const face = this._rowFaces[i] ??= new GeneralRingAvatar(cell.node, ROW_FACE, 'RowFace');
        face.node.active = true;
        face.node.setPosition(cell.icon.node.position);
        face.render({ generalId: person.generalId, tier: 1, gain: 0, gainText: '' });
    }

    private _renderGoodsRow(i: number, goods: RewardGoods): void {
        const cell = this._cells[i];
        const art = rewardGoodsIcon(goods);
        const value = rewardGoodsValue(goods);
        const name = this._tr(rewardGoodsName(goods));
        this._renderCell(cell, { icon: art.icon, value: value ? this._tr(value.text, ...value.args) : name, label: value ? name : '' }, this._layout.gains[i], this._layout.portrait);
        cell.icon.node.active = true;
        this._renderRowNote(i, cell, undefined);
        if (this._rowFaces[i]) this._rowFaces[i].node.active = false;
        if (art.path) this._loadRowArt(i, cell.icon, art.path);
    }

    /** A missing picture keeps the default icon */
    private _loadRowArt(i: number, sprite: Sprite, path: string): void {
        this._rowArt[i] = path;
        void services().resource.loadSpriteFrame(path).then((frame) => {
            if (!frame || !this.alive() || !sprite.isValid || this._rowArt[i] !== path) return;
            // Forget the sheet icon so a late load of it cannot cover this picture
            Reflect.set(sprite, '_missionIcon', undefined);
            sprite.spriteFrame = frame;
        }).catch(() => undefined);
    }

    /** Small line under the row's label; hidden when the row has no source note */
    private _renderRowNote(i: number, cell: Cell, note: RewardNote | undefined): void {
        const label = this._rowNotes[i] ??= this._label('RowNote', cell.node, 22, C.sub, 'left');
        label.node.active = !!note;
        if (!note) return;
        const at = cell.label.node.position;
        label.node.setPosition(at.x, at.y - 30, 0);
        label.node.getComponent(UITransform)!.setContentSize(cell.label.node.getComponent(UITransform)!.width, 26);
        label.string = this._tr(note, note.arg ?? '');
    }

    private _amountText(item: RewardItem): string {
        const text = item.amount < 0 ? REWARD_TEXT.amountLoss : REWARD_TEXT.amount;
        return this._tr(text, Math.abs(item.amount).toLocaleString('en-US'));
    }

    private _renderArt(notice: RewardNotice): void {
        const r = this._layout.art;
        const kind = notice.art.kind;
        const faces = notice.art.generalIds.slice(0, MAX_FACES);
        this._scene.node.active = !notice.artName;
        this._text('artName', notice.artName ?? '', notice.artName ? r : null, 46, C.title, 'center', true);
        this._place(this._scene.node, r);
        this._scene.render(SCENE[kind === 'yamen' ? 'yamen' : 'town'], r.w, r.h, 24, 0, faces.length > 0 ? 130 : 0);
        this._place(this._faceRoot, r);
        const size = faces.length > 0 ? Math.min(r.h * 0.7, 260, (r.w - 40) / (faces.length * 1.1)) : 0;
        faces.forEach((id, i) => {
            this._faces[i] ??= new GeneralRingAvatar(this._faceRoot, size, `Face${i}`);
            const face = this._faces[i];
            face.node.active = true;
            face.resize(size);
            face.node.setPosition((i - (faces.length - 1) / 2) * size * 1.1, 0, 0);
            face.render({ generalId: id, tier: 1, gain: 0, gainText: '' });
        });
        for (const face of this._faces.slice(faces.length)) face.node.active = false;
    }

    /** Numbers fly to the top bar, which then rolls up to the real balance */
    private _collect(startAt?: (i: number) => Vec3): void {
        this._stop();
        Tween.stopAllByTarget(this._raiser);
        const items = this._items();
        const space = this._flyRoot.parent!.getComponent(UITransform)!;
        const flights = items.map((item, i) => {
            const from = startAt ? startAt(i) : space.convertToNodeSpaceAR(this._cells[i].node.worldPosition);
            const target = this._flyTarget(item);
            // A resource the top bar does not show stays where it is collected from
            const to = target?.isValid ? space.convertToNodeSpaceAR(target.worldPosition) : null;
            return { item, from, to };
        });
        // Clear the card so the top bar is visible while it counts
        this._root.active = false;
        this._shade.node.active = false;
        const released = items.map(() => 0);
        // No top bar to count into: nothing to wait for
        if (flights.every(({ to }) => !to)) {
            this._finishCollect(items, released);
            return;
        }
        flights.forEach(({ item, from, to }, i) => {
            if (!to) return;
            const label = this._label(`Fly${i}`, this._flyRoot, 44, C.title, 'center', true);
            label.overflow = Label.Overflow.NONE;
            label.string = this._amountText(item);
            label.node.setPosition(from);
            tween(label.node).delay(i * 0.06).to(FLY_SECONDS, { position: to }, { easing: 'quadIn' }).call(() => { label.node.active = false; }).start();
        });
        const landed = FLY_SECONDS + items.length * 0.06;
        const roll = this._roll = { p: 0 };
        tween(this._clock).delay(landed).call(() => {
            tween(roll).to(ROLL_SECONDS, { p: 1 }, {
                onUpdate: () => {
                    if (!this.alive()) return;
                    items.forEach((item, i) => {
                        if (!isResourceRow(item)) return;
                        const done = rolledAmount(item.amount, roll.p);
                        this.hold.release(item.res, done - released[i]);
                        released[i] = done;
                    });
                    this._deps.refreshBar?.();
                },
            }).start();
        }).delay(ROLL_SECONDS + 0.1).call(() => this._finishCollect(items, released)).start();
    }

    private _finishCollect(items: readonly RewardItem[], released: readonly number[]): void {
        if (!this.alive()) return;
        items.forEach((item, i) => {
            if (isResourceRow(item)) this.hold.release(item.res, item.amount - released[i]);
        });
        this._deps.refreshBar?.();
        this._clearFlights();
        if (!this._flow.collected()) {
            this.close();
            return;
        }
        // Numbers-only flights hold no turn, so the queued card may have to wait for another screen
        let opened = false;
        rewardStage.take(this, () => { opened = true; this._open(); });
        if (!opened) this._hide();
    }
}
