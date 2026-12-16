// @spec-source → 大廳任務規格 doc_spec_1178 §9（結算回報）；任務新畫面（PROG-2-12393）
/**
 * MissionResultScreen — 任務回報：先蓋章、武將說一句話、獎勵一個一個跳出來，最後按鈕才亮。
 *
 * 點畫面任何地方就全部顯示。一季有多件時一件一件看，也可以「全部收下」。
 * 光暈和星星用大小變化收掉：Graphics 不吃 UIOpacity。獎勵在結算時已經入帳，這裡只是顯示，提早關掉不會少拿。
 *
 * Unity 對照：一個全螢幕 Panel 的 View 腳本，逐項顯示用 DOTween Sequence。
 */
import { Graphics, Label, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { isGoodTier, type HallMissionReportCardWithLine } from '../../core/mission/MissionReactionCards';
import type { MissionTier } from '../../core/mission/MissionTypes';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import type { PickerRect } from '../core/GeneralPickerLayout';
import type { MissionCell } from './MissionDetailModel';
import { missionResultLayout, type MissionResultLayout } from './MissionResultLayout';
import { buildMissionResultScreen, textUnits, type MissionResultContext, type MissionResultView } from './MissionResultModel';
import { C, hex, MissionSceneArt, MissionScreenBase, type Cell } from './MissionScreenBase';

interface Look { card: string; edge: string; stamp: string; stampEdge: string; stampText: string }
const LOOK: Readonly<Record<MissionTier, Look>> = {
    critical: { card: '#4b301a', edge: '#ffe28a', stamp: '#b3261e', stampEdge: '#ffe28a', stampText: '#fff0b8' },
    success: { card: C.panel, edge: C.gold, stamp: '#7d2417', stampEdge: '#ff8d6b', stampText: '#ffe3c9' },
    fail: { card: '#2a2624', edge: '#75808c', stamp: '#3b4652', stampEdge: '#93a3b3', stampText: '#dde6ee' },
    disaster: { card: '#2a2624', edge: C.badEdge, stamp: '#2b2022', stampEdge: C.badEdge, stampText: C.bad },
};
const GLOW = '#ffcf4d';
const STAMP_TILT = 6;
const STAMP_SIZE = 72;
/** 蓋章後多久武將開口、第一個獎勵再等多久、獎勵之間隔多久（秒） */
const SAY_AT = 0.6;
const GAIN_AT = 1.2;
const GAIN_STEP = 0.42;
const STARS = 10;

export class MissionResultScreen extends MissionScreenBase<MissionResultLayout> {
    private readonly _scene: MissionSceneArt;
    private readonly _tap: Node;
    private readonly _card: Graphics;
    private readonly _avatar: GeneralRingAvatar;
    private readonly _stamp: Node;
    private readonly _stampText: Label;
    private readonly _stars: Node;
    private readonly _say: Node;
    private readonly _flash: Node;
    private readonly _gainRoot: Node;
    private readonly _cells: Cell[] = [];
    /** 逐項顯示的計時；收起或略過時停掉 */
    private readonly _clock = { t: 0 };
    private _cards: readonly HallMissionReportCardWithLine[] = [];
    private _index = 0;
    private _done = true;
    private _view: MissionResultView | null = null;
    private _context: (() => MissionResultContext) | null = null;
    private _resolve: (() => void) | null = null;

    constructor(parent: Node) {
        super(parent, 'MissionResultScreen');
        this._scene = new MissionSceneArt(this._root);
        // 放在按鈕底下的兄弟節點：按鈕的點擊不會傳到這裡
        this._tap = this._child('Tap', this._root);
        this._tap.on(Node.EventType.TOUCH_END, () => this._showAll());
        this._card = this._child('Card', this._root).addComponent(Graphics);
        this._avatar = new GeneralRingAvatar(this._root, 210, 'Who');
        this._stars = this._child('Stars', this._root);
        this._stamp = this._child('Stamp', this._root);
        this._stamp.addComponent(Graphics);
        this._stampText = this._label('Text', this._stamp, STAMP_SIZE, C.title, 'center', true);
        this._stampText.overflow = Label.Overflow.NONE;
        this._say = this._child('Say', this._root);
        this._say.addComponent(Graphics);
        this._gainRoot = this._child('Gains', this._root);
        this._flash = this._child('Flash', this._gainRoot);
        this._flash.addComponent(Graphics);
    }

    /** 一季的回報一件一件看；全部看完、全部收下或關閉時完成。沒有回報就立刻完成 */
    public show(cards: readonly HallMissionReportCardWithLine[], context: () => MissionResultContext): Promise<void> {
        this.close();
        if (cards.length === 0) return Promise.resolve();
        this._cards = cards;
        this._context = context;
        this._index = 0;
        this._bringUp();
        this._open();
        this._fadeIn();
        return new Promise<void>((resolve) => { this._resolve = resolve; });
    }

    public close(): void {
        if (!this.node.active) return;
        this._stop();
        this._avatar.clear();
        this._scene.release();
        this._cards = [];
        this._view = null;
        this._context = null;
        this._hide();
        const resolve = this._resolve;
        this._resolve = null;
        resolve?.();
    }

    protected _onResize(): void {
        if (!this._context) return;
        this._stop();
        this._render();
        this._showAll();
    }

    private _open(): void {
        this._stop();
        this._play(this._render());
    }

    private _next(): void {
        if (!this._done) {
            this._showAll();
            return;
        }
        this._index += 1;
        if (this._index >= this._cards.length) this.close();
        else this._open();
    }

    private _stop(): void {
        Tween.stopAllByTarget(this._clock);
        for (const node of [this._stamp, this._stars, this._flash, ...this._cells.map((c) => c.node)]) Tween.stopAllByTarget(node);
    }

    // ── 逐項顯示 ──────────────────────────────────────────

    private _play(v: MissionResultView): void {
        this._done = false;
        this._say.active = false;
        this._flash.active = false;
        this._cells.forEach((c) => { c.node.active = false; });
        this._renderGo(v, false);
        this._pop(this._stamp, 1.9, 1);
        if (v.tier === 'critical') this._burst();
        else this._stars.active = false;
        const at = (time: number, run: () => void): void => { tween(this._clock).delay(time).call(run).start(); };
        at(SAY_AT, () => {
            this._say.active = true;
        });
        v.gains.forEach((gain, i) => at(GAIN_AT + i * GAIN_STEP, () => this._popGain(i, gain)));
        at(GAIN_AT + v.gains.length * GAIN_STEP, () => this._showAll());
    }

    private _popGain(i: number, gain: MissionCell): void {
        const node = this._cells[i].node;
        node.active = true;
        node.setSiblingIndex(this._gainRoot.children.length - 1);
        this._pop(node, 0.3, 1.14);
        const r = this._layout.gains[i];
        const g = this._flash.getComponent(Graphics)!;
        this._flash.active = true;
        this._place(this._flash, r);
        g.clear();
        g.fillColor = hex(gain.tone === 'short' ? C.badEdge : GLOW, 42);
        for (const pad of [12, 22, 32, 42]) {
            g.roundRect(-r.w / 2 - pad, -r.h / 2 - pad, r.w + pad * 2, r.h + pad * 2, 22 + pad);
            g.fill();
        }
        Tween.stopAllByTarget(this._flash);
        this._flash.setScale(1.06, 1.06, 1);
        tween(this._flash).delay(0.12).to(GAIN_STEP - 0.14, { scale: new Vec3(0.7, 0.7, 1) }).call(() => { this._flash.active = false; }).start();
    }

    /** 從 from 倍彈到 peak 倍，再回到原本大小 */
    private _pop(node: Node, from: number, peak: number): void {
        Tween.stopAllByTarget(node);
        node.setScale(from, from, 1);
        tween(node).to(0.16, { scale: new Vec3(peak, peak, 1) }, { easing: 'quadOut' }).to(0.14, { scale: new Vec3(1, 1, 1) }).start();
    }

    private _burst(): void {
        this._stars.active = true;
        this._stars.setScale(0.35, 0.35, 1);
        tween(this._stars).to(0.7, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
            .to(0.35, { scale: new Vec3(0, 0, 1) }, { easing: 'quadIn' }).call(() => { this._stars.active = false; }).start();
    }

    private _showAll(): void {
        if (this._done) return;
        Tween.stopAllByTarget(this._clock);
        this._done = true;
        this._say.active = true;
        this._cells.slice(0, this._layout.gains.length).forEach((c) => {
            if (!c.node.active) c.node.setScale(1, 1, 1);
            c.node.active = true;
        });
        this._renderGo(this._view!, true);
    }

    /** 還在一個一個跳時按鈕先暗著；這時按下去是全部顯示 */
    private _renderGo(v: MissionResultView, ready: boolean): void {
        this._button('go', this._layout.go, { label: v.go, size: 44, kind: ready ? 'gold' : 'dark', press: () => this._next() });
    }

    // ── 畫 ──────────────────────────────────────────────

    private _render(): MissionResultView {
        const v = buildMissionResultScreen(this._cards, this._index, this._context!())!;
        const look = LOOK[v.tier];
        // 直式卡內每行約 21 個字
        const lines = v.story ? Math.max(1, Math.min(4, Math.ceil(textUnits(v.story) / 21))) : 0;
        const L = this._beginPage((w, h) => missionResultLayout(w, h, v.gains.length, lines, v.all !== ''));
        const page = { x: 0, y: 0, w: L.w, h: L.h };
        this._place(this._scene.node, page);
        this._scene.render(v.scene, L.w, L.h, 0, 0, 190);
        this._place(this._tap, page);
        this._header(L, v, null, () => this.close());

        const g = this._ink = this._card;
        g.clear();
        this._renderProgress(v, L);
        if (v.tier === 'critical') {
            g.fillColor = hex(GLOW, 16);
            for (const pad of [8, 16, 24, 32]) {
                g.roundRect(L.card.x - pad - L.w / 2, L.h / 2 - L.card.y - L.card.h - pad, L.card.w + pad * 2, L.card.h + pad * 2, 30 + pad);
                g.fill();
            }
        }
        this._panel(L.card, 30, look.card, look.edge);
        this._place(this._avatar.node, L.avatar);
        this._avatar.resize(L.avatar.w);
        this._avatar.render({ generalId: v.who.id, tier: v.who.tier, gain: 0, gainText: '' });

        const name = this._text('name', v.name, L.name, 44, C.title, 'left', true, Label.Overflow.NONE);
        const tagW = textUnits(v.tag) * 26 + 40;
        const tag = v.tag ? { x: L.name.x + this._widthOf(name) + 20, y: L.name.y + 7, w: tagW, h: 46 } : null;
        if (tag) this._panel(tag, 16, C.cell, C.edge);
        this._text('tag', v.tag, tag, 26, C.accent, 'center', true);
        const story = this._text('story', v.story, v.story ? L.story : null, 31, C.title, 'left');
        story.enableWrapText = true;
        this._renderStamp(v.stamp, look, L.stamp);
        this._renderStars(L.stamp);
        this._renderSay(v, L);
        this._renderGains(v, L);
        this._button('all', L.all, { label: v.all, size: 32, kind: 'dark', press: () => this.close() });
        this._renderGo(v, true);
        this._view = v;
        this._ink = this._bg;
        return v;
    }

    private _renderProgress(v: MissionResultView, L: MissionResultLayout): void {
        const x = L.back.x + textUnits(v.title) * 46 + 36;
        const y = L.title.y + L.title.h / 2;
        this._text('progress', v.progress, v.progress ? { x: x + Math.min(8, v.total) * 30 + 6, y: L.title.y, w: 300, h: L.title.h } : null, 28, C.sub, 'left');
        for (let i = 0; v.progress && i < Math.min(8, v.total); i++) this._panel({ x: x + i * 30, y: y - 10, w: 20, h: 20 }, 10, i <= v.index ? C.accent : C.dim);
    }

    private _renderStamp(text: string, look: Look, r: PickerRect): void {
        const label = this._stampText;
        label.string = text;
        label.color = hex(look.stampText);
        // 長一點的譯文縮小字，不超出印章區
        label.fontSize = Math.min(STAMP_SIZE, Math.floor((r.w - 40) / Math.max(1, textUnits(text))));
        label.lineHeight = Math.round(label.fontSize * 1.25);
        const w = Math.min(r.w, textUnits(text) * label.fontSize + 60);
        this._place(this._stamp, r);
        this._stamp.angle = STAMP_TILT;
        this._stamp.setScale(1, 1, 1);
        const g = this._stamp.getComponent(Graphics)!;
        g.clear();
        g.fillColor = hex(look.stamp);
        g.strokeColor = hex(look.stampEdge);
        g.lineWidth = 8;
        g.roundRect(-w / 2, -r.h / 2, w, r.h, 20);
        g.fill();
        g.stroke();
    }

    private _renderStars(r: PickerRect): void {
        this._place(this._stars, r);
        const g = this._stars.getComponent(Graphics) ?? this._stars.addComponent(Graphics);
        g.clear();
        g.fillColor = hex(LOOK.critical.edge);
        for (let i = 0; i < STARS; i++) {
            const a = (i / STARS) * Math.PI * 2;
            const x = Math.cos(a) * 210;
            const y = Math.sin(a) * 130;
            const s = i % 2 === 0 ? 24 : 15;
            g.moveTo(x, y + s);
            for (const [dx, dy] of [[0.28, 0.28], [1, 0], [0.28, -0.28], [0, -1], [-0.28, -0.28], [-1, 0], [-0.28, 0.28]]) g.lineTo(x + dx * s, y + dy * s);
            g.close();
            g.fill();
        }
    }

    private _renderSay(v: MissionResultView, L: MissionResultLayout): void {
        const r = L.bubble;
        const layer = this._layer;
        this._layer = this._say;
        this._ink = this._say.getComponent(Graphics)!;
        this._ink.clear();
        this._place(this._say, { x: 0, y: 0, w: L.w, h: L.h });
        const who = { x: L.avatar.x + L.avatar.w / 2, y: L.avatar.y + L.avatar.h / 2 };
        if (L.portrait) this._bubble(r, 'up', who.x - r.x);
        else this._bubble(r, 'left', Math.max(40, Math.min(r.h - 40, who.y - r.y)));
        // 只有一行時上下留白一樣多
        const top = textUnits(v.line) * 31 <= r.w - 48 ? (r.h - 94) / 2 : 10;
        this._text('whoName', v.who.name, { x: r.x + 24, y: r.y + top, w: r.w - 48, h: 42 }, 31, C.ink, 'left', true);
        const line = this._text('whoLine', v.line, { x: r.x + 24, y: r.y + top + 42, w: r.w - 48, h: r.h - top - 50 }, 31, C.ink, 'left', true);
        line.enableWrapText = true;
        line.verticalAlign = Label.VerticalAlign.TOP;
        this._layer = layer;
        this._ink = this._card;
    }

    private _renderGains(v: MissionResultView, L: MissionResultLayout): void {
        this._place(this._gainRoot, { x: 0, y: 0, w: L.w, h: L.h });
        const layer = this._layer;
        this._layer = this._gainRoot;
        while (this._cells.length < v.gains.length) this._cells.push(this._makeCell());
        this._layer = layer;
        this._cells.forEach((cell, i) => {
            const gain = v.gains[i];
            cell.node.active = !!gain;
            cell.node.setScale(1, 1, 1);
            if (!gain) return;
            const r = L.gains[i];
            // 還沒跳出來之前先留空格
            this._panel(r, 20, emptyFill(v.tier), C.dim);
            this._renderCell(cell, gain, r, L.portrait);
            const bad = gain.tone === 'short';
            this._box(cell.bg, r.w, r.h, 20, bad ? '#3a1612' : C.cell, bad ? C.badEdge : '#b3924f');
            cell.value.color = hex(bad ? C.bad : C.accent);
            this._enlarge(cell, r, L.portrait);
        });
    }

    /** 回報的格子比詳情大，字和圖跟著放大 */
    private _enlarge(cell: Cell, r: PickerRect, stacked: boolean): void {
        const box = (node: Node, w: number, h: number, x: number, y: number): void => {
            node.getComponent(UITransform)!.setContentSize(w, h);
            node.setPosition(x, y, 0);
        };
        const big = r.h > 140;
        cell.value.fontSize = big ? 46 : 40;
        cell.value.lineHeight = 58;
        if (stacked) {
            const icon = r.h > 180 ? 84 : 62;
            box(cell.icon.node, icon, icon, 0, r.h / 2 - icon / 2 - 12);
            box(cell.value.node, r.w - 16, 56, 0, -r.h / 2 + 74);
            box(cell.label.node, r.w - 16, 36, 0, -r.h / 2 + 30);
            return;
        }
        const icon = big ? 88 : 68;
        const text = Math.min(r.w - icon - 48, Math.max(textUnits(cell.value.string) * cell.value.fontSize, textUnits(cell.label.string) * 27) + 8);
        const left = -(icon + 16 + text) / 2;
        box(cell.icon.node, icon, icon, left + icon / 2, 0);
        box(cell.value.node, text, 58, left + icon + 16 + text / 2, big ? 22 : 18);
        box(cell.label.node, text, 36, left + icon + 16 + text / 2, big ? -28 : -26);
    }
}

/** 空格的底色：比卡片再暗一點 */
const emptyFill = (tier: MissionTier): string => (isGoodTier(tier) ? '#2a1a13' : '#221e1c');
