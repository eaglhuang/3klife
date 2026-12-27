// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §5、§7.3；任務新畫面（PROG-2-12393）
/**
 * MissionBoardScreen — 任務榜：分頁、正在進行的綠條、四張任務卡（插圖、一句話、誰拿手、可能拿到）。
 *
 * 只管畫和回報點擊；內容由 MissionBoardModel 算好。卡片節點固定四組，換頁只換內容；插圖收起時放開。
 *
 * Unity 對照：一個全螢幕 Panel 的 View 腳本。
 */
import { Graphics, Label, Node, Sprite } from 'cc';
import type { HallBoardKey } from '../../core/systems/HallMissionBoard';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import type { PickerRect } from '../core/GeneralPickerLayout';
import { BOARD_CARDS_PER_PAGE, BOARD_STRIPS_PER_PAGE, missionBoardLayout, type MissionBoardLayout } from './MissionBoardLayout';
import { buildMissionBoardScreen, type MissionBoardCard, type MissionBoardContext, type MissionBoardScreenView } from './MissionBoardModel';
import { C, hex, MissionSceneArt, MissionScreenBase } from './MissionScreenBase';

export interface MissionBoardScreenHandlers {
    /** 點任務卡：開詳情 */
    onOpen(missionId: string): void;
    /** 點綠條：開「正在進行」 */
    onRunning(missionId: string): void;
    onExtreme(): void;
    onClose(): void;
}

interface CardParts { art: MissionSceneArt; faces: GeneralRingAvatar[]; gain: Sprite }

const FACE = 72;
const CARD_EDGE = '#b3924f';
const GREEN = '#22351f';
const GREEN_EDGE = '#6fae78';
const GREEN_TEXT = '#a5eeb0';
const CARD_TEXTS = ['diff', 'left', 'name', 'short', 'goodAt', 'mayGet', 'gain'];

export class MissionBoardScreen extends MissionScreenBase<MissionBoardLayout> {
    private readonly _over: Graphics;
    private readonly _cards: CardParts[];
    private readonly _stripFaces: GeneralRingAvatar[];
    private readonly _lock: Graphics;
    private _wall: HallBoardKey = 'Domestic';
    private _page = 0;
    private _stripPage = 0;
    private _context: (() => MissionBoardContext) | null = null;
    private _handlers: MissionBoardScreenHandlers | null = null;
    private _view: MissionBoardScreenView | null = null;

    constructor(parent: Node) {
        super(parent, 'MissionBoardScreen');
        const arts = Array.from({ length: BOARD_CARDS_PER_PAGE }, (_, i) => new MissionSceneArt(this._root, `Scene${i}`));
        this._over = this._child('Over', this._root).addComponent(Graphics);
        this._cards = arts.map((art) => ({
            art, faces: [0, 1, 2].map((i) => new GeneralRingAvatar(this._root, FACE, `Expert${i}`)), gain: this._sprite('Gain', this._root),
        }));
        this._stripFaces = Array.from({ length: BOARD_STRIPS_PER_PAGE }, (_, i) => new GeneralRingAvatar(this._root, FACE, `Runner${i}`));
        this._lock = this._child('Lock', this._root).addComponent(Graphics);
    }

    /** context 每次重畫都會再呼叫一次，拿到最新的季節與庫存 */
    public show(wall: HallBoardKey, context: () => MissionBoardContext, handlers: MissionBoardScreenHandlers): void {
        this._context = context;
        this._handlers = handlers;
        this._wall = wall;
        this._page = 0;
        this._stripPage = 0;
        this._bringUp();
        this.refresh();
        this._fadeIn();
    }

    /** 重新讀任務並重畫；派人或換季後呼叫 */
    public refresh(): void {
        if (!this._context || !this.node.active) return;
        this._view = buildMissionBoardScreen(this._wall, this._page, this._stripPage, this._context());
        this._render(this._view);
    }

    public close(): void {
        if (!this.node.active) return;
        for (const card of this._cards) {
            card.art.release();
            card.faces.forEach((f) => f.clear());
        }
        this._stripFaces.forEach((f) => f.clear());
        this._context = null;
        this._handlers = null;
        this._view = null;
        this._hide();
    }

    protected _onResize(): void {
        if (this._view) this._render(this._view);
    }

    private _openTab(id: HallBoardKey | 'Extreme'): void {
        if (id === 'Extreme') {
            this._handlers?.onExtreme();
            return;
        }
        this._wall = id;
        this._page = 0;
        this.refresh();
    }

    private _turn(step: number): void {
        this._page = (this._view?.page ?? 0) + step;
        this.refresh();
    }

    private _render(v: MissionBoardScreenView): void {
        const L = this._beginPage((w, h) => missionBoardLayout(w, h, v.strips.length, v.more !== '', v.pages > 1));
        this._over.clear();
        this._lock.clear();
        this._header(L, v, null, () => this._handlers?.onClose());
        v.tabs.forEach((tab, i) => {
            // 鎖頭畫在字的右邊，先用全形空白讓出位置
            this._button(`tab${i}`, L.tabs[i], { label: tab.locked ? `${tab.label}　` : tab.label, size: 33, kind: tab.on ? 'gold' : 'dark', press: () => this._openTab(tab.id) });
            if (tab.locked) this._drawLock(L.tabs[i]);
        });
        this._stripFaces.forEach((face, i) => this._renderStrip(face, i, v, L));
        this._button('more', L.more, { label: v.more, size: 32, kind: 'dark', press: () => { this._stripPage += 1; this.refresh(); } });
        this._cards.forEach((parts, i) => this._renderCard(parts, i, v.cards[i] ?? null, L.cards[i], v));
        this._button('prev', L.prev, { label: '‹', size: 52, kind: 'dark', press: () => this._turn(-1) });
        this._button('next', L.next, { label: '›', size: 52, kind: 'dark', press: () => this._turn(1) });
        this._text('page', `${v.page + 1} / ${v.pages}`, L.pageText, 30, C.sub, 'center');
        this._text('empty', v.empty, L.empty, 34, C.sub, 'center');
    }

    private _renderStrip(face: GeneralRingAvatar, i: number, v: MissionBoardScreenView, L: MissionBoardLayout): void {
        const strip = v.strips[i];
        const r = strip ? L.strips[i] : null;
        face.node.active = !!r;
        this._hot(`strip${i}`, r, () => this._handlers?.onRunning(strip.missionId));
        this._text(`stripName${i}`, strip ? (L.portrait ? strip.fullTitle : strip.title) : '', r && { x: r.x + 100, y: r.y, w: r.w - 272, h: r.h }, 30, C.title, 'left', true);
        this._text(`stripLeft${i}`, strip?.left ?? '', r && { x: r.x + r.w - 164, y: r.y, w: 144, h: r.h }, 28, GREEN_TEXT, 'right', true);
        if (!r) {
            face.clear();
            return;
        }
        this._panel(r, 20, GREEN, GREEN_EDGE);
        this._place(face.node, { x: r.x + 14, y: r.y + (r.h - FACE) / 2, w: FACE, h: FACE });
        face.render({ generalId: strip.generalId, tier: 2, gain: 0, gainText: '' });
    }

    private _renderCard(parts: CardParts, i: number, card: MissionBoardCard | null, r: PickerRect, v: MissionBoardScreenView): void {
        const { art, faces, gain } = parts;
        art.node.active = !!card;
        gain.node.active = !!card;
        this._hot(`card${i}`, card && r, () => { if (card) this._handlers?.onOpen(card.id); });
        faces.forEach((face, k) => {
            face.node.active = !!card?.experts[k];
            if (!face.node.active) face.clear();
        });
        if (!card) {
            art.release();
            // 只隱藏不建立：label 的字級、對齊在第一次建立時就定了
            CARD_TEXTS.forEach((n) => this._hideText(`${n}${i}`));
            return;
        }
        const tall = this._layout.portrait;
        const pic = tall ? { x: r.x, y: r.y, w: 264, h: r.h } : { x: r.x, y: r.y, w: r.w, h: r.h - 272 };
        this._panel(r, 24, C.panel);
        this._place(art.node, pic);
        art.render(card.scene, pic.w, pic.h, 24, 0);
        const g = this._ink = this._over;
        g.strokeColor = hex(CARD_EDGE);
        g.lineWidth = 3;
        g.roundRect(r.x - this._layout.w / 2, this._layout.h / 2 - r.y - r.h, r.w, r.h, 24);
        g.stroke();
        // 標籤框寬要容得下英日文（如 3 seasons left），否則放大後又被縮回去
        const tag = { x: pic.x + 12, y: pic.y + 12, w: 156, h: 46 };
        const leftW = Math.min(230, pic.w - 24 - (tall ? 0 : tag.w + 8));
        const left = tall ? { x: tag.x, y: pic.y + pic.h - 58, w: leftW, h: 46 } : { x: pic.x + pic.w - 12 - leftW, y: tag.y, w: leftW, h: 46 };
        this._panel(tag, 16, C.cell, C.edge);
        this._panel(left, 16, C.cell, card.hot ? C.badEdge : C.edge);
        this._ink = this._bg;
        this._text(`diff${i}`, card.difficulty, tag, 31, C.accent, 'center', true);
        this._text(`left${i}`, card.left, left, 31, C.accent, 'center', true).color = hex(card.hot ? C.bad : C.accent);

        const x = tall ? pic.x + pic.w + 22 : r.x + 22;
        const w = r.x + r.w - 20 - x;
        const top = tall ? r.y + 10 : pic.y + pic.h + 10;
        const foot = r.y + r.h - 12 - FACE;
        this._text(`name${i}`, card.name, { x, y: top, w, h: 50 }, 36, C.title, 'left', true);
        const short = this._text(`short${i}`, card.short, { x, y: top + 50, w, h: Math.min(76, foot - 40 - top - 50) }, 27, C.sub, 'left');
        short.enableWrapText = true;
        short.verticalAlign = Label.VerticalAlign.TOP;
        this._text(`goodAt${i}`, card.experts.length > 0 ? v.goodAt : '', { x, y: foot - 40, w: w / 2, h: 40 }, 31, C.sub, 'left');
        card.experts.forEach((who, k) => {
            this._place(faces[k].node, { x: x + k * 62, y: foot, w: FACE, h: FACE });
            faces[k].render({ generalId: who.id, tier: who.tier, gain: 0, gainText: '' });
        });
        this._text(`mayGet${i}`, v.mayGet, { x: x + w / 2, y: foot - 40, w: w / 2, h: 40 }, 31, C.sub, 'right');
        const gains = this._text(`gain${i}`, card.gainText, { x: x + w - 150, y: foot, w: 150, h: FACE }, 28, C.accent, 'left', true, Label.Overflow.NONE);
        const used = this._widthOf(gains);
        gains.node.setPosition(x + w - used / 2 - this._layout.w / 2, gains.node.position.y, 0);
        this._place(gain.node, { x: x + w - used - 72, y: foot + 4, w: 64, h: 64 });
        this._setIcon(gain, card.gainIcon);
    }

    /** 分頁右側的小鎖頭 */
    private _drawLock(tab: PickerRect): void {
        const g = this._lock;
        const x = tab.x + tab.w / 2 + 42 - this._layout.w / 2;
        const y = this._layout.h / 2 - tab.y - tab.h / 2 - 12;
        g.strokeColor = hex(C.sub);
        g.lineWidth = 5;
        g.moveTo(x - 8, y + 16);
        g.lineTo(x - 8, y + 24);
        g.bezierCurveTo(x - 8, y + 35, x + 8, y + 35, x + 8, y + 24);
        g.lineTo(x + 8, y + 16);
        g.stroke();
        g.fillColor = hex(C.sub);
        g.roundRect(x - 14, y - 4, 28, 22, 4);
        g.fill();
        g.node.setSiblingIndex(this._root.children.length - 1);
    }
}
