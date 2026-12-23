// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；武將詳情新畫面（PROG-2-12426、PROG-2-12473）
/**
 * GeneralDetailScreen — 武將詳情新畫面：五個分頁（能力、技能、裝備、關係、故事），加上升星、星階兩頁與一個小視窗。
 *
 * 只管畫和回報點擊；內容由 GeneralDetailModel 算好，送禮、點亮、換人由呼叫端做完後再呼叫 refresh()。
 * 裝備頁的內容是舊畫面的 ContentSlot，由呼叫端 attachEmbed() 放進來，離開分頁時 detachEmbed() 還回去。
 * 節點只建一次，重畫時只換內容；背景走大圖快取，立繪和技能小圖換掉或關閉時放開。
 *
 * Unity 對照：一個全螢幕 Panel 的 View 腳本。
 */
import { BlockInputEvents, Game, game, Graphics, Label, Mask, Node, resources, ScrollView, Sprite, SpriteFrame, Texture2D, UITransform, Vec3 } from 'cc';
import type { BigImageHandle } from '../../core/bigimage/BigImageCache';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import { hasSkillPopupArt, skillPopupArtTexturePath } from '../../core/life/LifeSkillArtPaths';
import { resolveGeneralPortraitResources } from '../../core/systems/GeneralArtPaths';
import { LordDwellTimer } from '../../shared/LordDwellTimer';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import type { PickerRect } from '../core/GeneralPickerLayout';
import { C, hex, MissionSceneArt, MissionScreenBase } from '../mission/MissionScreenBase';
import {
    bondRects, CARDS_PER_PAGE, embedRect, generalDetailLayout, lifeRects, moveColumns, MOVES_PER_PAGE, popupRects, skillSwitchRects, stageRects, starUpRects,
    statsRects, storyRects,
    type GeneralDetailLayout, type MoveColumn,
} from './GeneralDetailLayout';
import {
    buildBonds, buildHead, buildLife, buildSkills, buildStage, buildStarUp, buildStats, buildStory, pageOf,
    type BondRow, type GeneralDetailContext, type KeyValue, type MoveView, type StepTone,
} from './GeneralDetailModel';
import { generalDetailText, type GeneralDetailTextId } from './GeneralDetailUxText';

/** 分頁：stats 能力、skills 技能（life 是技能裡的生活技能）、gear 裝備、bonds 關係、story 故事；star、stage 是升星、星階 */
export type GeneralDetailPage = 'stats' | 'skills' | 'life' | 'gear' | 'bonds' | 'story' | 'star' | 'stage';

export interface GeneralDetailHandlers {
    onBack(): void;
    /** -1 上一位、1 下一位；呼叫端換好人之後呼叫 refresh() */
    onCycle(step: -1 | 1): void;
    /** 改看另一位（關係小視窗的金鈕） */
    onLookAt(generalId: string): void;
    /** 換了分頁；裝備頁要在這裡把舊內容接進來 */
    onPageChange(page: GeneralDetailPage, prev: GeneralDetailPage): void;
    onMore(): void;
    onGift(generalId: string): void;
    onGacha(): void;
    /** 點亮下一階；等待期間不收第二次點擊，做完自動重畫 */
    onAwaken(generalId: string): void | Promise<unknown>;
    /** 關係頁入口鈕：開「武將詳情・關係」獨立頁 */
    onOpenRelations?(): void;
    /** 停留結算（只算前景，3 秒以上才有）；呼叫端把它記成主公互動 visit */
    onDwell?(generalId: string, sec: number): void;
}

type Popup = { kind: 'bond'; row: BondRow } | { kind: 'move'; move: MoveView } | { kind: 'bio'; text: string };

const TABS: ReadonlyArray<{ id: GeneralDetailTextId; page: GeneralDetailPage }> = [
    { id: 'tab_stats', page: 'stats' },
    { id: 'tab_skills', page: 'skills' },
    { id: 'tab_gear', page: 'gear' },
    { id: 'tab_bonds', page: 'bonds' },
    { id: 'tab_story', page: 'story' },
];
/** 選中的分頁：米色底、深色字 */
const PICKED = '#f1dcae';
const BAR_FILL = '#e0a84a';
const STAR_OFF = '#7d6a4c';
const DIM_TEXT = '#8f7a58';
const noop = (): void => undefined;

/** 一格技能小圖；png 的 meta 是 texture 型別，要載 Texture2D 再包成 SpriteFrame */
class SkillIcon {
    private _path = '';
    constructor(public readonly sprite: Sprite) {}

    public show(skillId: string): void {
        const path = hasSkillPopupArt(skillId) ? skillPopupArtTexturePath(skillId) ?? '' : '';
        if (path === this._path) return;
        this.clear();
        this._path = path;
        if (!path) return;
        resources.load(path, Texture2D, (error, texture) => {
            if (error || !texture || !this.sprite.isValid || this._path !== path) return;
            texture.addRef();
            const frame = new SpriteFrame();
            frame.texture = texture;
            this.sprite.spriteFrame = frame;
        });
    }

    public clear(): void {
        const texture = this.sprite.spriteFrame?.texture as Texture2D | undefined;
        this.sprite.spriteFrame = null;
        texture?.decRef();
        this._path = '';
    }
}

/** 裝備頁接進來的舊節點，離開時要還原到原位 */
interface EmbedHome { node: Node; parent: Node; index: number; scale: Vec3; position: Vec3; anchor: { x: number; y: number } }

export class GeneralDetailScreen extends MissionScreenBase<GeneralDetailLayout> {
    private readonly _scene: MissionSceneArt;
    private readonly _figure: Sprite;
    private _figureHandle: BigImageHandle<SpriteFrame> | null = null;
    private _figureFor = '';
    private readonly _front: Graphics;
    private readonly _faces: GeneralRingAvatar[] = [];
    private readonly _icons: SkillIcon[] = [];
    /** 小視窗：蓋在整頁上的另一層，用同一套畫法 */
    private readonly _pop: Node;
    private readonly _popInk: Graphics;
    private readonly _popFaces: GeneralRingAvatar[];
    /** 裝備頁的容器：捲動＋遮罩；內容是接進來的舊節點 */
    private readonly _embedScroll: Node;
    private readonly _embedView: Node;
    private readonly _embedContent: Node;
    private _embedded: EmbedHome | null = null;
    private _context: (() => GeneralDetailContext | null) | null = null;
    private _handlers: GeneralDetailHandlers | null = null;
    private _page: GeneralDetailPage = 'stats';
    private _popup: Popup | null = null;
    /** 各清單看到第幾頁 */
    private readonly _pages = { tactics: 0, ultimates: 0, life: 0, bonds: 0 };
    private _busy = false;
    /** 停留計時：開啟、換人、關閉、切前後景時接線 */
    private readonly _dwell = new LordDwellTimer({
        now: () => Date.now(),
        commit: (id, sec) => this._handlers?.onDwell?.(id, sec),
    });
    /** 遊戲前景與本畫面是否露出（外層 onMore 藏起時為 false）；兩者都成立才計時 */
    private _gameFg = true;
    private _panelShown = true;
    private readonly _onHide = (): void => { this._gameFg = false; this._applyDwell(); };
    private readonly _onShow = (): void => { this._gameFg = true; this._applyDwell(); };

    constructor(parent: Node) {
        super(parent, 'GeneralDetailScreen');
        this._scene = new MissionSceneArt(this._root);
        this._figure = this._sprite('Figure', this._root);
        this._front = this._child('Front', this._root).addComponent(Graphics);
        for (let i = 0; i < CARDS_PER_PAGE; i++) {
            this._faces.push(new GeneralRingAvatar(this._root, 80, `Face${i}`));
            this._icons.push(new SkillIcon(this._sprite(`Icon${i}`, this._root)));
        }
        this._pop = this._child('Popup', this._root);
        this._pop.addComponent(BlockInputEvents);
        this._popInk = this._child('Bg', this._pop).addComponent(Graphics);
        this._popFaces = ['Left', 'Right'].map((name) => new GeneralRingAvatar(this._pop, 152, name));
        this._pop.active = false;

        this._embedScroll = this._child('EmbedScroll', this._root);
        this._embedScroll.addComponent(ScrollView);
        this._embedView = this._child('EmbedView', this._embedScroll);
        this._embedView.addComponent(Mask).type = Mask.Type.RECT;
        this._embedContent = this._child('EmbedContent', this._embedView);
        this._embedContent.getComponent(UITransform)!.setAnchorPoint(0.5, 1);
        const scroll = this._embedScroll.getComponent(ScrollView)!;
        scroll.content = this._embedContent;
        scroll.vertical = true;
        scroll.horizontal = false;
        this._embedScroll.active = false;
    }

    private _applyDwell(): void {
        this._dwell.setForeground(this._gameFg && this._panelShown);
    }

    /** 外層把本畫面藏起來（例如 onMore）時呼叫 false 暫停停留；露出時呼叫 true 續算。看不到就不算。 */
    public setDwellVisible(on: boolean): void {
        this._panelShown = on;
        this._applyDwell();
    }

    private _startDwell(): void {
        const id = this._context?.()?.general.id;
        if (id) this._dwell.start(id);
    }

    private _watchFocus(on: boolean): void {
        if (on) {
            game.on(Game.EVENT_HIDE, this._onHide);
            game.on(Game.EVENT_SHOW, this._onShow);
        } else {
            game.off(Game.EVENT_HIDE, this._onHide);
            game.off(Game.EVENT_SHOW, this._onShow);
        }
    }

    /** 現在停在哪一頁（裝備頁的呼叫端要先看這個，免得接到已經離開的頁） */
    public get page(): GeneralDetailPage {
        return this._page;
    }

    /** context 每次重畫都會再呼叫一次，拿到最新的武將；回 null 代表人不在了，畫面關掉 */
    public show(context: () => GeneralDetailContext | null, handlers: GeneralDetailHandlers, page: GeneralDetailPage = 'stats'): boolean {
        this._context = context;
        this._handlers = handlers;
        this._busy = false;
        this._bringUp();
        this._go(page);
        if (!this.node.active) return false;
        this._fadeIn();
        this._watchFocus(true);
        this._startDwell();
        return true;
    }

    /** 重新讀資料並重畫；換人後也呼叫這個 */
    public refresh(): boolean {
        if (!this.node.active) return false;
        const context = this._context?.();
        if (!context) {
            this.close();
            return false;
        }
        this._render(context);
        this._dwell.start(context.general.id);
        return true;
    }

    public close(): void {
        if (!this.node.active) return;
        this._dwell.stop();
        this._watchFocus(false);
        this.detachEmbed();
        this._popup = null;
        for (const face of this._faces.concat(this._popFaces)) face.clear();
        for (const icon of this._icons) icon.clear();
        this._releaseFigure();
        this._scene.release();
        this._context = null;
        this._handlers = null;
        this._embedScroll.active = false;
        this._hide();
    }

    /**
     * 把舊的內容節點（裝備頁）接進分頁：寬度撐滿、太高就上下捲。
     * 只在裝備頁有效；離開分頁或關畫面時會自動還原。
     */
    public attachEmbed(node: Node): boolean {
        if (!node.isValid || this._page !== 'gear' || !this.node.active) return false;
        this.detachEmbed();
        const ui = node.getComponent(UITransform);
        const parent = node.parent;
        if (!ui || !parent) return false;
        this._embedded = {
            node, parent, index: node.getSiblingIndex(), scale: node.scale.clone(), position: node.position.clone(),
            anchor: { x: ui.anchorPoint.x, y: ui.anchorPoint.y },
        };
        ui.setAnchorPoint(0.5, 1);
        node.setParent(this._embedContent, false);
        node.active = true;
        this._fitEmbed(this._layout);
        return true;
    }

    /** 還原接進來的舊節點到原來的父節點與順序 */
    public detachEmbed(): void {
        const home = this._embedded;
        if (!home) return;
        this._embedded = null;
        if (home.node.isValid && home.parent.isValid) {
            home.node.setParent(home.parent, false);
            home.node.setSiblingIndex(home.index);
            home.node.setScale(home.scale);
            home.node.setPosition(home.position);
            home.node.getComponent(UITransform)?.setAnchorPoint(home.anchor.x, home.anchor.y);
        }
    }

    protected _onResize(): void {
        this.refresh();
    }

    private _go(page: GeneralDetailPage): void {
        const prev = this._page;
        this._page = page;
        this._popup = null;
        this._pages.tactics = this._pages.ultimates = this._pages.life = this._pages.bonds = 0;
        if (prev === 'gear' && page !== 'gear') this.detachEmbed();
        this.refresh();
        if (prev !== page) this._handlers?.onPageChange(page, prev);
    }

    private _open(popup: Popup | null): void {
        this._popup = popup;
        this.refresh();
    }

    /** 換人：清單從第一頁看起，小視窗收掉 */
    private _switchTo(change: () => void, page = this._page): void {
        change();
        this._go(page);
    }

    private async _awaken(generalId: string): Promise<void> {
        if (this._busy) return;
        this._busy = true;
        try {
            await this._handlers?.onAwaken(generalId);
        } finally {
            this._busy = false;
        }
        this.refresh();
    }

    private _render(ctx: GeneralDetailContext): void {
        // 子嗣沒有升星頁，換人換到子嗣時回能力頁
        const starUp = this._page === 'star' ? buildStarUp(ctx) : null;
        if (this._page === 'star' && !starUp) this._page = 'stats';
        const L = this._beginPage(generalDetailLayout);
        this._clearItems();
        this._front.clear();
        this._ink = this._front;
        this._layer = this._root;
        for (const face of this._faces) face.node.active = false;
        for (const icon of this._icons) icon.sprite.node.active = false;
        this._embedScroll.active = this._page === 'gear';

        this._place(this._scene.node, L.art);
        this._scene.render('gov_hall', L.art.w, L.art.h, 0, 0, 110);
        this._showFigure(ctx, L.figure);
        this._panel(L.bar, 0, '#2c1c13');
        this._panel({ x: 0, y: L.bar.h - 3, w: L.w, h: 3 }, 0, C.edge);
        if (L.sheet) {
            this._panel(L.sheet, 0, '#2a1a12');
            this._panel({ ...L.sheet, h: 3 }, 0, C.edge);
        }

        const t = (id: GeneralDetailTextId, ...args: Array<string | number>): string => generalDetailText(ctx.lookup, id, ...args);
        const name = ctx.general.name;
        const head = buildHead(ctx);
        const inner = this._page === 'star' || this._page === 'stage';
        const body = inner ? L.tall : L.panel;
        this._panel(body, 22, '#291910', C.edge);

        if (starUp) {
            this._head(L, t('back_to', name), t('star_title'), starUp.sub, () => this._go('stats'));
            this._renderStarUp(L, starUp, t);
        } else if (this._page === 'stage') {
            const stage = buildStage(ctx);
            const fromStar = buildStarUp(ctx) !== null;
            this._head(L, t('back_to', fromStar ? t('star_title') : name), t('stage_title'), stage.sub, () => this._go(fromStar ? 'star' : 'stats'));
            this._renderStage(L, stage, ctx.general.id);
        } else {
            this._head(L, t('back_roster'), head.name, head.sub, () => this._handlers?.onBack());
            if (head.nthText) {
                this._panel(L.nth, 10, C.cell);
                this._text('nth', head.nthText, L.nth, 28, C.title, 'center', true);
            } else {
                this._hot('nth', null, noop);
            }
            this._button('prev', head.canCycle ? L.prev : null, { label: '‹', size: 52, kind: 'dark', press: () => this._switchTo(() => this._handlers?.onCycle(-1)) });
            this._button('next', head.canCycle ? L.next : null, { label: '›', size: 52, kind: 'dark', press: () => this._switchTo(() => this._handlers?.onCycle(1)) });
            this._renderTags(L, ctx, head.tags);
            TABS.forEach((tab, i) => {
                const on = tab.page === this._page || (tab.page === 'skills' && this._page === 'life');
                this._pick(`tab${i}`, L.tabs[i], t(tab.id), on, () => this._go(tab.page));
            });
            this._button('more', L.more, { label: t('more'), size: 36, kind: 'dark', press: () => this._handlers?.onMore() });
            this._button('gift', L.main, { label: t('gift', name), size: 42, kind: 'gold', press: () => this._handlers?.onGift(ctx.general.id) });
            if (this._page === 'stats') this._renderStats(L, ctx, t);
            else if (this._page === 'bonds') this._renderBonds(L, ctx, t);
            else if (this._page === 'story') this._renderStory(L, ctx, t);
            else if (this._page === 'gear') this._fitEmbed(L);
            else {
                skillSwitchRects(L).forEach((r, i) => {
                    const page = i === 0 ? 'skills' : 'life';
                    this._pick(`switch${i}`, r, t(i === 0 ? 'tactic' : 'life'), page === this._page, () => this._go(page));
                });
                if (this._page === 'skills') this._renderSkills(L, ctx, t);
                else this._renderLife(L, ctx, t);
            }
        }
        this._renderPopup(L, ctx, t);
    }

    private _head(L: GeneralDetailLayout, back: string, title: string, sub: string, press: () => void): void {
        this._button('back', L.back, { label: back, size: 32, kind: 'dark', press });
        this._text('title', title, L.title, 46, C.accent, 'left', true);
        this._text('sub', sub, L.sub, 30, C.sub, 'left');
    }

    /** 頭部的稀有度、將階小牌；將階能升星時點了去升星頁 */
    private _renderTags(L: GeneralDetailLayout, ctx: GeneralDetailContext, tags: [string, string]): void {
        const canStar = buildStarUp(ctx) !== null;
        this._tag('tagRarity', L.tags[0], tags[0], null);
        this._tag('tagRank', L.tags[1], canStar ? `${tags[1]} ›` : tags[1], canStar ? () => this._go('star') : null);
    }

    private _tag(name: string, r: PickerRect, text: string, press: (() => void) | null): void {
        this._panel(r, 16, '#2c1c13', press ? C.goldEdge : C.edge);
        this._text(name, text, { x: r.x + 8, y: r.y, w: r.w - 16, h: r.h }, 32, C.title, 'center', true);
        this._hot(name, press ? r : null, press ?? noop);
    }

    /** 能力：六項一行一項，最後是兵種適性（沒有資料就不畫） */
    private _renderStats(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildStats(ctx);
        const R = statsRects(L);
        view.stats.forEach((row, i) => this._fact(`stat${i}`, row, R.stats[i]));
        if (view.troopsText) this._paragraph('troops', t('troops_line', view.troopsText), R.troops, 36, C.accent, 'left');
    }

    /** 故事：聽說、六格小故事（沒開的寫還沒解鎖）、生平（點開看全文） */
    private _renderStory(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildStory(ctx);
        const R = storyRects(L);
        if (view.rumor) {
            this._text('rumorHead', t('rumor'), R.rumorHead, 38, C.accent, 'left', true);
            this._card(R.rumor);
            this._paragraph('rumor', view.rumor, { x: R.rumor.x + 24, y: R.rumor.y + 12, w: R.rumor.w - 48, h: R.rumor.h - 24 }, 32, C.title, 'left');
        }
        this._text('bitsHead', t('bits'), R.bitsHead, 38, C.accent, 'left', true);
        if (view.progress) this._text('progress', view.progress, R.progress, 30, C.sub, 'right');
        view.bits.forEach((bit, i) => {
            const r = R.bits[i];
            this._card(r);
            this._paragraph(`bit${i}`, bit.open ? bit.text : t('bit_locked'), { x: r.x + 24, y: r.y + 6, w: r.w - 48, h: r.h - 12 }, 30, bit.open ? C.title : C.sub, 'left');
        });
        if (view.bio) {
            const r = R.bio;
            this._card(r);
            this._text('bioHead', t('bio'), { x: r.x + 24, y: r.y + 8, w: r.w * 0.5, h: 40 }, 32, C.accent, 'left', true);
            this._text('bioMore', t('read'), { x: r.x + r.w - 200, y: r.y + 8, w: 176, h: 40 }, 28, C.accent, 'right');
            this._paragraph('bio', view.bio, { x: r.x + 24, y: r.y + 50, w: r.w - 48, h: r.h - 60 }, 28, C.title, 'left');
            this._hot('bio', r, () => this._open({ kind: 'bio', text: view.bio }));
        } else {
            this._hot('bio', null, noop);
        }
    }

    private _renderStarUp(L: GeneralDetailLayout, view: NonNullable<ReturnType<typeof buildStarUp>>, t: (id: GeneralDetailTextId) => string): void {
        const R = starUpRects(L);
        this._stars(R.stars, view.stars);
        this._text('cardsBig', view.cardsText, R.cards, 42, C.accent, 'right', true);
        this._bar(R.bar, view.ratio);
        this._paragraph('line', view.line, R.line, 35, C.title, 'left');
        this._text('each', t('star_each'), R.head, 38, C.accent, 'left', true);
        view.steps.forEach((step, i) => {
            const r = R.steps[i];
            this._step(r, step.tone);
            this._text(`stepA${i}`, step.title, { x: r.x + 6, y: r.y + 12, w: r.w - 12, h: 50 }, 36, C.accent, 'center', true);
            this._text(`stepB${i}`, step.need, { x: r.x + 6, y: r.y + 62, w: r.w - 12, h: 42 }, 32, C.title, 'center', true);
            this._text(`stepC${i}`, step.state, { x: r.x + 6, y: r.y + 106, w: r.w - 12, h: 40 }, 28, C.sub, 'center');
        });
        const r = R.use;
        this._card(r);
        this._text('use', t('star_use'), { x: r.x + 26, y: r.y + 10, w: r.w - 250, h: r.h / 2 - 8 }, 33, C.title, 'left', true);
        this._text('useSub', t('star_use_sub'), { x: r.x + 26, y: r.y + r.h / 2, w: r.w - 250, h: r.h / 2 - 10 }, 29, C.sub, 'left');
        this._text('seeStage', t('see_stage'), { x: r.x + r.w - 196, y: r.y, w: 174, h: r.h }, 31, C.accent, 'right');
        this._hot('stage', r, () => this._go('stage'));
        this._button('gacha', view.canGacha ? L.wide : null, { label: t('go_gacha'), size: 42, kind: 'gold', press: () => this._handlers?.onGacha() });
    }

    private _renderStage(L: GeneralDetailLayout, view: ReturnType<typeof buildStage>, generalId: string): void {
        const R = stageRects(L);
        this._text('stageHead', view.head, R.head, 38, C.accent, 'left', true);
        view.steps.forEach((step, i) => {
            const r = R.steps[i];
            this._step(r, step.tone);
            const dim = step.tone === 'later';
            this._text(`stageA${i}`, step.title, { x: r.x + 4, y: r.y + 14, w: r.w - 8, h: 52 }, 40, C.accent, 'center', true).color = hex(dim ? DIM_TEXT : C.accent);
            this._text(`stageB${i}`, step.state, { x: r.x + 4, y: r.y + r.h - 56, w: r.w - 8, h: 40 }, 28, C.title, 'center').color = hex(dim ? DIM_TEXT : C.title);
        });
        this._text('needHead', view.needTitle, R.needHead, 38, C.accent, 'left', true);
        view.needs.forEach((need, i) => this._fact(`need${i}`, need, R.needs[i]));
        this._text('stageNote', view.note, R.note, 30, C.sub, 'center');
        this._button('awaken', view.action && L.wide, {
            label: view.action?.label ?? '', size: 42, kind: view.action?.enabled ? 'gold' : 'off', press: () => { void this._awaken(generalId); },
        });
    }

    private _renderSkills(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildSkills(ctx);
        const columns = moveColumns(L);
        this._moves('tactics', columns.tactics, t('tactic'), view.tactics, t('tactic_none'), t);
        this._moves('ultimates', columns.ultimates, view.ultimateTitle, view.ultimates, view.leftNote || t('ultimate_none'), t);
    }

    /** 一欄招式；第二格空著時寫 note */
    private _moves(list: 'tactics' | 'ultimates', R: MoveColumn, title: string, moves: readonly MoveView[], note: string, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const page = pageOf(moves, this._pages[list], MOVES_PER_PAGE);
        this._text(`${list}Head`, title, R.head, 38, C.accent, 'left', true);
        this._pager(list, R.pager, page.page, page.pages, t);
        page.items.forEach((move, i) => {
            const r = R.cells[i];
            this._card(r);
            const half = move.brief ? r.h / 2 - 8 : r.h - 20;
            this._text(`${list}A${i}`, move.name, { x: r.x + 24, y: r.y + 10, w: r.w - 84, h: half }, 33, C.title, 'left', true);
            this._text(`${list}B${i}`, move.brief, { x: r.x + 24, y: r.y + r.h / 2, w: r.w - 84, h: r.h / 2 - 12 }, 28, C.sub, 'left');
            if (!move.full) return;
            this._text(`${list}C${i}`, '›', { x: r.x + r.w - 52, y: r.y, w: 32, h: r.h }, 36, C.accent, 'center');
            this._hot(`${list}${i}`, r, () => this._open({ kind: 'move', move }));
        });
        const empty = moves.length === 0;
        const only = list === 'ultimates' && moves.length === 1;
        if (empty || only) this._paragraph(`${list}Note`, note, R.cells[empty ? 0 : 1], 30, C.sub, 'left');
    }

    private _renderLife(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildLife(ctx);
        const R = lifeRects(L);
        const page = pageOf(view.rows, this._pages.life, CARDS_PER_PAGE);
        page.items.forEach((item, i) => {
            const r = R.cells[i];
            this._card(r);
            const icon = this._icons[i];
            const size = r.h - 20;
            icon.sprite.node.active = true;
            this._place(icon.sprite.node, { x: r.x + 14, y: r.y + 10, w: size, h: size });
            icon.show(item.skillId);
            const x = r.x + size + 30;
            const w = r.w - size - 52;
            const tag = item.hobby ? 92 : 0;
            const nameW = (w - tag) * 0.64;
            this._text(`lifeA${i}`, item.name, { x, y: r.y + 10, w: nameW, h: r.h / 2 - 8 }, 33, C.title, 'left', true);
            this._text(`lifeB${i}`, item.level, { x: x + nameW + 8, y: r.y + 10, w: w - tag - nameW - 12, h: r.h / 2 - 8 }, 31, C.accent, 'left');
            if (item.hobby) {
                const box = { x: x + w - 82, y: r.y + 14, w: 82, h: 42 };
                this._panel(box, 8, '#b3261e');
                this._text(`lifeC${i}`, t('hobby'), box, 27, '#ffffff', 'center', true);
            }
            this._bar({ x, y: r.y + r.h / 2 + 12, w, h: 24 }, item.ratio);
        });
        for (let i = page.items.length; i < this._icons.length; i++) this._icons[i].clear();
        this._pager('life', R.pager, page.page, page.pages, t);
        const note = page.items.length === 0 ? { ...R.cells[0], w: R.note.w + 220 } : page.pages > 1 ? R.note : { ...R.note, w: R.note.w + 230 };
        this._paragraph('lifeNote', view.note, note, 30, C.sub, 'left');
    }

    private _renderBonds(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const view = buildBonds(ctx);
        const R = bondRects(L);
        this._text('withYou', t('with_you'), R.head, 38, C.accent, 'left', true);
        this._text('bondValue', `${view.stage}　${view.valueText}`, R.value, 35, C.title, 'right', true);
        this._bar(R.bar, view.ratio);
        this._text('bondHint', view.hint, R.hint, 30, C.sub, 'left');
        this._text('withOthers', t('with_others'), R.others, 38, C.accent, 'left', true);
        const page = pageOf(view.rows, this._pages.bonds, CARDS_PER_PAGE);
        this._pager('bonds', R.pager, page.page, page.pages, t);
        page.items.forEach((item, i) => {
            const r = R.cells[i];
            this._card(r);
            const size = r.h - 26;
            this._face(this._faces[i], item.id, { x: r.x + 18, y: r.y + 13, w: size, h: size });
            const x = r.x + size + 36;
            const w = r.w - size - 222;
            this._text(`bondA${i}`, item.name, { x, y: r.y + 12, w, h: item.intimacy ? r.h / 2 - 8 : r.h - 24 }, 34, C.title, 'left', true);
            this._text(`bondB${i}`, item.intimacy, { x, y: r.y + r.h / 2, w, h: r.h / 2 - 12 }, 28, C.sub, 'left');
            this._text(`bondC${i}`, `${item.relation} ›`, { x: r.x + r.w - 180, y: r.y, w: 158, h: r.h }, 31, C.accent, 'right');
            this._hot(`bond${i}`, r, () => this._open({ kind: 'bond', row: item }));
        });
        this._button('bondsAll', R.all, { label: t('bonds_all'), size: 30, kind: 'dark', press: () => this._handlers?.onOpenRelations?.() });
        if (view.rows.length > 0) return;
        const r = R.empty;
        this._card(r);
        this._text('bondsNone', t('bonds_none'), { x: r.x + 24, y: r.y + 34, w: r.w - 48, h: 56 }, 36, C.title, 'center', true);
        this._paragraph('bondsNoneSub', t('bonds_none_sub'), { x: r.x + 12, y: r.y + 94, w: r.w - 24, h: 96 }, 28, C.sub, 'center');
    }

    private _renderPopup(L: GeneralDetailLayout, ctx: GeneralDetailContext, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        const popup = this._popup;
        this._pop.active = !!popup;
        if (!popup) {
            for (const face of this._popFaces) face.clear();
            return;
        }
        const bond = popup.kind === 'bond' ? popup.row : null;
        const R = popupRects(L, !!bond, popup.kind === 'bio');
        this._place(this._pop, { x: 0, y: 0, w: L.w, h: L.h });
        // 這頁後來才建的文字和按鈕會排在小視窗前面，所以每次都抬到最上層
        this._pop.setSiblingIndex(this._root.children.length - 1);
        this._layer = this._pop;
        this._ink = this._popInk;
        this._popInk.clear();
        // 比設計尺寸再大一圈，螢幕兩側的空邊也一起變暗
        this._popInk.fillColor = hex('#0d0704', 200);
        this._popInk.rect(-L.w, -L.h, L.w * 2, L.h * 2);
        this._popInk.fill();
        this._panel(R.box, 24, '#291910', C.edge);
        this._popFaces.forEach((face) => { face.node.active = !!bond; });
        if (bond) {
            this._text('popTitle', t('pair', ctx.general.name, bond.name), R.title, 42, C.accent, 'center', true);
            this._face(this._popFaces[0], ctx.general.id, R.left);
            this._face(this._popFaces[1], bond.id, R.right);
            this._text('popRelation', bond.relation, R.relation, 42, C.accent, 'center', true);
            this._paragraph('popBody', bond.comboText || bond.intimacy, R.body, 34, C.title, 'center');
        } else if (popup.kind === 'move') {
            this._text('popTitle', popup.move.name, R.title, 42, C.accent, 'center', true);
            this._paragraph('popMove', popup.move.full, R.body, 34, C.title, 'left');
        } else if (popup.kind === 'bio') {
            this._text('popTitle', t('bio'), R.title, 42, C.accent, 'center', true);
            this._paragraph('popBio', popup.text, R.body, 32, C.title, 'left');
        }
        const canGo = !!bond?.canOpen;
        this._button('popClose', canGo ? R.close : R.wide, { label: t('close'), size: 36, kind: 'dark', press: () => this._open(null) });
        this._button('popGo', canGo ? R.go : null, {
            label: bond ? t('see_other', bond.name) : '', size: 40, kind: 'gold',
            press: () => { if (bond) this._switchTo(() => this._handlers?.onLookAt(bond.id), 'bonds'); },
        });
        this._layer = this._root;
        this._ink = this._front;
    }

    /** 裝備頁的容器：寬度撐滿、高度不夠就捲；接進來的內容等比放大 */
    private _fitEmbed(L: GeneralDetailLayout): void {
        const r = embedRect(L);
        this._embedScroll.active = true;
        this._place(this._embedScroll, r);
        this._embedView.setPosition(0, 0, 0);
        this._embedView.getComponent(UITransform)!.setContentSize(r.w, r.h);
        let height = r.h;
        const home = this._embedded;
        if (home?.node.isValid) {
            const ui = home.node.getComponent(UITransform)!;
            const s = r.w / (ui.width || r.w);
            home.node.setScale(s, s, 1);
            home.node.setPosition(0, 0, 0);
            height = Math.max(r.h, (ui.height || r.h) * s);
        }
        this._embedContent.getComponent(UITransform)!.setContentSize(r.w, height);
        this._embedContent.setPosition(0, r.h / 2, 0);
    }

    // ── 小零件 ──

    private _card(r: PickerRect): void {
        this._panel(r, 16, '#3a261b', C.dim);
    }

    private _step(r: PickerRect, tone: StepTone): void {
        this._panel(r, 16, tone === 'now' ? '#7a5122' : tone === 'done' ? '#3a261b' : '#24170f', tone === 'now' ? C.goldTop : C.dim);
    }

    /** 選中是米色、沒選是深色的切換鈕 */
    private _pick(name: string, r: PickerRect, text: string, on: boolean, press: () => void): void {
        this._panel(r, 18, on ? PICKED : '#2c1c13', on ? C.goldEdge : C.edge);
        this._text(name, text, { x: r.x + 6, y: r.y, w: r.w - 12, h: r.h }, 34, C.title, 'center', true).color = hex(on ? C.ink : C.title);
        this._hot(name, r, press);
    }

    /** 一行：左邊名稱、右邊內容、下面一條細線 */
    private _fact(name: string, fact: KeyValue, r: PickerRect): void {
        this._text(`${name}L`, fact.label, { ...r, w: r.w * 0.42 }, 32, C.sub, 'left');
        this._text(`${name}V`, fact.value, { ...r, x: r.x + r.w * 0.42, w: r.w * 0.58 }, 32, C.title, 'right', true);
        this._panel({ x: r.x, y: r.y + r.h - 2, w: r.w, h: 2 }, 0, '#4a3526');
    }

    /** 會換行的文字；放不下才縮小 */
    private _paragraph(name: string, text: string, r: PickerRect, size: number, color: string, align: 'left' | 'center'): void {
        const label = this._text(name, text, r, size, color, align, false, Label.Overflow.SHRINK);
        label.enableWrapText = true;
        label.lineHeight = Math.round(size * 1.4);
    }

    private _bar(r: PickerRect, ratio: number): void {
        this._panel(r, r.h / 2, '#150c07', '#8d6a35');
        const w = (r.w - 6) * Math.max(0, Math.min(1, ratio));
        // 太短畫不出圓角，就不畫
        if (w >= 4) this._panel({ x: r.x + 3, y: r.y + 3, w, h: r.h - 6 }, Math.min(w, r.h - 6) / 2, BAR_FILL);
    }

    private _stars(r: PickerRect, lit: number): void {
        const step = r.w / 5;
        const radius = Math.min(step / 2 - 2, r.h / 2);
        const g = this._ink;
        for (let i = 0; i < 5; i++) {
            const cx = r.x + step * (i + 0.5) - this._layout.w / 2;
            const cy = this._layout.h / 2 - r.y - r.h / 2;
            g.fillColor = hex(i < lit ? '#ffd45c' : STAR_OFF);
            for (let p = 0; p < 10; p++) {
                const far = p % 2 === 0 ? radius : radius * 0.42;
                const angle = Math.PI / 2 + p * Math.PI / 5;
                const x = cx + far * Math.cos(angle);
                const y = cy + far * Math.sin(angle);
                if (p === 0) g.moveTo(x, y);
                else g.lineTo(x, y);
            }
            g.close();
            g.fill();
        }
    }

    private _face(face: GeneralRingAvatar, generalId: string, r: PickerRect): void {
        face.node.active = true;
        face.resize(r.w);
        face.render({ generalId, tier: 0, gain: 0, gainText: '' });
        this._place(face.node, r);
    }

    /** 上一頁、下一頁；只有一頁時不出現 */
    private _pager(list: keyof GeneralDetailScreen['_pages'], r: PickerRect, page: number, pages: number, t: (id: GeneralDetailTextId, ...args: Array<string | number>) => string): void {
        if (pages <= 1) return;
        const turn = (step: number) => (): void => {
            this._pages[list] = page + step;
            this.refresh();
        };
        this._button(`${list}Prev`, { ...r, w: 62 }, { label: '‹', size: 38, kind: page > 0 ? 'dark' : 'off', press: turn(-1) });
        this._button(`${list}Next`, { ...r, x: r.x + r.w - 62, w: 62 }, { label: '›', size: 38, kind: page < pages - 1 ? 'dark' : 'off', press: turn(1) });
        this._text(`${list}Page`, t('page', page + 1, pages), { ...r, x: r.x + 66, w: r.w - 132 }, 28, C.title, 'center');
    }

    /** 立繪：同一位不重載；第一個路徑沒有圖就試下一個 */
    private _showFigure(ctx: GeneralDetailContext, r: PickerRect): void {
        this._place(this._figure.node, r);
        const general = ctx.general;
        if (this._figureFor === general.id) return;
        this._releaseFigure();
        this._figureFor = general.id;
        const art = resolveGeneralPortraitResources(general);
        this._tryFigure([art.primary].concat(art.fallbacks), general.id);
    }

    private _tryFigure(paths: readonly string[], generalId: string): void {
        if (paths.length === 0 || !this.node.isValid || this._figureFor !== generalId) return;
        this._figureHandle = getBigImageCache().acquire(paths[0].replace(/\/spriteFrame$/, ''), {
            onFull: (frame) => {
                if (this.node.isValid && this._figureFor === generalId) this._figure.spriteFrame = frame;
            },
            onError: () => {
                // 晚一拍再換下一張：失敗可能在 acquire 還沒回傳時就通知
                void Promise.resolve().then(() => {
                    if (this._figureFor !== generalId) return;
                    this._figureHandle?.release();
                    this._figureHandle = null;
                    this._tryFigure(paths.slice(1), generalId);
                });
            },
        });
    }

    private _releaseFigure(): void {
        // 先從畫面拿掉再放開，貼圖才真的釋放
        this._figure.spriteFrame = null;
        this._figureHandle?.release();
        this._figureHandle = null;
        this._figureFor = '';
    }
}
