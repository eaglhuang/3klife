// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §5、§6；任務新畫面（PROG-2-12393）
/**
 * MissionDetailScreen — 任務詳情新畫面：插圖、底細、派誰去、要花與可得、出發；換人時從下方滑出選人板。
 *
 * 只管畫和回報點擊；內容由 MissionDetailModel 算好，扣資源與派遣由呼叫端做完後再呼叫 refresh()。
 * 節點只建一次，重畫時只換內容；插圖走大圖快取，關閉時放開。
 *
 * Unity 對照：一個全螢幕 Panel 的 View 腳本。
 */
import { BlockInputEvents, Color, Graphics, Label, Mask, Node, Rect, Size, Sprite, SpriteFrame, Texture2D, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import type { BigImageHandle } from '../../core/bigimage/BigImageCache';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import { sceneArtPath } from '../../core/life/LifeSceneArt';
import { services } from '../../core/managers/ServiceLoader';
import { GeneralPickerSheet } from '../components/GeneralPickerSheet';
import { GeneralRingAvatar } from '../components/GeneralRingAvatar';
import type { PickerRect } from '../core/GeneralPickerLayout';
import { buildMissionDetailScreen, type MissionCell, type MissionDetailContext, type MissionDetailScreenView, type MissionSideButton } from './MissionDetailModel';
import { missionCellRects, missionConfirmLayout, missionDetailLayout, MISSION_ROW_LABEL_W, type MissionDetailLayout } from './MissionDetailLayout';
import { MISSION_ICON_SHEET_PATH, missionIconRect, type MissionIcon } from './MissionIconModel';

export interface MissionDetailScreenHandlers {
    /** 打聽、多留一季、出發；做完由呼叫端 refresh()，等待期間不收第二次點擊 */
    onAction(action: 're-scout' | 'wait' | 'execute', generalId: string | null): void | Promise<unknown>;
    onClose(): void;
}

const C = {
    back: '#1c130e', panel: '#33211a', cell: '#1a110c', edge: '#8c7040', dim: '#6b5430', gold: '#e2b44e', goldTop: '#f7d883', goldEdge: '#fff0b8', goldLow: '#6e4a14',
    dark: '#4a3121', darkEdge: '#a88a4e', off: '#5a5049', offText: '#cfc5ba', title: '#f6ead0', sub: '#dcc596', accent: '#ffe3a0',
    ink: '#2d1b0c', bubble: '#f8ebcb', rank: '#8a5a24', chance: '#2f7a3c', bad: '#ff9a86', badEdge: '#c0503c',
};
const hex = (value: string, alpha = 255): Color => {
    const color = new Color().fromHEX(value);
    color.a = alpha;
    return color;
};

interface Button { node: Node; bg: Graphics; label: Label; sub: Label; icon: Sprite; enabled: boolean; press: () => void }
interface Cell { node: Node; bg: Graphics; icon: Sprite; value: Label; label: Label }

let _icons: Promise<Map<MissionIcon, SpriteFrame>> | null = null;
/** 圖集只載一次，用到的格子才切；失敗下次重試 */
function loadIcon(icon: MissionIcon): Promise<SpriteFrame> {
    _icons ??= Promise.resolve(new Map<MissionIcon, SpriteFrame>());
    return Promise.all([_icons, services().resource.loadSpriteFrame(MISSION_ICON_SHEET_PATH)]).then(([cache, source]) => {
        let frame = cache.get(icon);
        if (!frame) {
            const r = missionIconRect(icon);
            frame = new SpriteFrame();
            // 先給貼圖再設範圍：設貼圖會把範圍重設成整張
            frame.texture = source.texture as Texture2D;
            frame.rect = new Rect(r.x, r.y, r.width, r.height);
            frame.originalSize = new Size(r.width, r.height);
            cache.set(icon, frame);
        }
        return frame;
    });
}

export class MissionDetailScreen {
    public readonly node: Node;
    private readonly _parent: Node;
    private readonly _root: Node;
    private readonly _shade: Graphics;
    private readonly _bg: Graphics;
    private readonly _texts = new Map<string, Label>();
    private readonly _sceneMask: Mask;
    private readonly _scene: Sprite;
    private readonly _sceneFade: Graphics;
    private readonly _sceneOver: Graphics;
    private readonly _avatar: GeneralRingAvatar;
    private readonly _buttons = new Map<string, Button>();
    private readonly _cells: Cell[] = [];
    /** 出發確認：蓋在詳情上的另一層，用同一套畫法 */
    private readonly _confirm: Node;
    private readonly _confirmInk: Graphics;
    private readonly _confirmAvatar: GeneralRingAvatar;
    private readonly _confirmCells: Cell[] = [];
    /** 目前畫在哪一層：詳情或確認 */
    private _layer: Node;
    private _ink: Graphics;
    private readonly _picker: GeneralPickerSheet;
    private _layout: MissionDetailLayout = missionDetailLayout(1920, 886);
    private _missionId = '';
    private _context: (() => MissionDetailContext) | null = null;
    private _handlers: MissionDetailScreenHandlers | null = null;
    private _selectedId: string | null = null;
    private _view: MissionDetailScreenView | null = null;
    private _busy = false;
    private _art: BigImageHandle<SpriteFrame> | null = null;
    private _artPath = '';

    constructor(parent: Node) {
        this._parent = parent;
        this.node = this._child('MissionDetailScreen', parent);
        this.node.addComponent(BlockInputEvents);
        this.node.addComponent(UIOpacity);
        this._shade = this._child('Shade', this.node).addComponent(Graphics);
        this._root = this._child('Root', this.node);
        this._bg = this._child('Bg', this._root).addComponent(Graphics);
        const mask = this._child('Scene', this._root);
        this._sceneMask = mask.addComponent(Mask);
        this._sceneMask.type = Mask.Type.GRAPHICS_STENCIL;
        this._scene = this._sprite('Art', mask);
        this._sceneFade = this._child('Fade', mask).addComponent(Graphics);
        this._sceneOver = this._child('SceneOver', this._root).addComponent(Graphics);
        this._avatar = new GeneralRingAvatar(this._root, 172, 'Who');
        this._avatar.node.on(Node.EventType.TOUCH_END, this._openPicker, this);
        this._confirm = this._child('Confirm', this._root);
        this._confirm.addComponent(BlockInputEvents);
        this._confirmInk = this._child('Bg', this._confirm).addComponent(Graphics);
        this._confirmAvatar = new GeneralRingAvatar(this._confirm, 176, 'Who');
        this._confirm.active = false;
        this._layer = this._root;
        this._ink = this._bg;
        this._picker = new GeneralPickerSheet(this.node);
        parent.on(Node.EventType.SIZE_CHANGED, this._onResize, this);
        this.node.active = false;
    }

    public get isOpen(): boolean {
        return this.node.active;
    }

    /** context 每次重畫都會再呼叫一次，拿到最新的季節與庫存。任務不存在回 false */
    public show(missionId: string, context: () => MissionDetailContext, handlers: MissionDetailScreenHandlers, selectedId: string | null = null): boolean {
        this._missionId = missionId;
        this._context = context;
        this._handlers = handlers;
        this._selectedId = selectedId;
        this._busy = false;
        this._confirm.active = false;
        this.node.active = true;
        this.node.setSiblingIndex(this._parent.children.length - 1);
        if (!this.refresh()) {
            this.close();
            return false;
        }
        const opacity = this.node.getComponent(UIOpacity)!;
        Tween.stopAllByTarget(opacity);
        opacity.opacity = 0;
        tween(opacity).to(0.14, { opacity: 255 }).start();
        return true;
    }

    /** 重新讀任務資料並重畫；選人板開著就一起更新 */
    public refresh(): boolean {
        if (!this._context || !this.node.active) return false;
        const built = buildMissionDetailScreen(this._missionId, this._selectedId, this._context());
        if (!built) return false;
        this._view = built.view;
        this._selectedId = built.view.selectedId;
        this._render(built.view);
        if (this._picker.isOpen) {
            if (built.view.changeLabel === null) this._picker.close();
            else this._showPicker(built.picker);
        }
        return true;
    }

    /** 打聽或多留一季之後，在底細數字旁飄一行字 */
    public playIntelGain(text: string): void {
        const L = this._layout;
        const label = this._text('gain', text, { x: L.intel.x + 180, y: L.intel.y + 4, w: 420, h: 48 }, 34, C.accent, 'left', true);
        const node = label.node;
        node.setSiblingIndex(this._root.children.length - 1);
        const opacity = node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
        Tween.stopAllByTarget(node);
        Tween.stopAllByTarget(opacity);
        opacity.opacity = 255;
        const from = node.position.clone();
        tween(node).to(1.2, { position: new Vec3(from.x, from.y + 60, 0) }, { easing: 'quadOut' }).start();
        tween(opacity).delay(0.7).to(0.5, { opacity: 0 }).call(() => { node.active = false; }).start();
    }

    public close(): void {
        if (!this.node.active) return;
        this._picker.close();
        this._closeConfirm();
        this._avatar.clear();
        this._releaseArt();
        Tween.stopAllByTarget(this.node.getComponent(UIOpacity)!);
        this._context = null;
        this._handlers = null;
        this._view = null;
        this.node.active = false;
    }

    public destroy(): void {
        this.close();
        this._picker.destroy();
        if (this._parent.isValid) this._parent.off(Node.EventType.SIZE_CHANGED, this._onResize, this);
        this.node.destroy();
    }

    private _onResize(): void {
        if (this._view) this._render(this._view);
    }

    private _openPicker(): void {
        if (!this._view?.changeLabel || !this._context || this._busy) return;
        const built = buildMissionDetailScreen(this._missionId, this._selectedId, this._context());
        if (built) this._showPicker(built.picker);
    }

    private _showPicker(view: Parameters<GeneralPickerSheet['show']>[0]): void {
        this._picker.show(view, {
            onSelect: (id) => this._select(id),
            onButton: (id) => { if (id === 'ami') this._select(null); else this._openConfirm(); },
            onClose: () => this._picker.close(),
        });
    }

    /** null＝交給引導官挑：挑好只換人，玩家看過再出發 */
    private _select(id: string | null): void {
        if (this._busy) return;
        this._selectedId = id;
        this.refresh();
    }

    private _openConfirm(): void {
        if (this._busy || !this._view?.confirm) return;
        this._picker.close();
        this._confirm.active = true;
        this._render(this._view);
    }

    private _closeConfirm(): void {
        if (!this._confirm.active) return;
        this._confirm.active = false;
        this._confirmAvatar.clear();
    }

    /** 打聽完留在確認畫面；出發後才收起來 */
    private async _act(action: 're-scout' | 'wait' | 'execute'): Promise<void> {
        if (this._busy || !this._handlers) return;
        this._busy = true;
        try {
            await this._handlers.onAction(action, this._selectedId);
        } finally {
            this._busy = false;
        }
        if (action === 'execute') this._closeConfirm();
        this.refresh();
    }

    // ── 畫面 ──

    private _render(v: MissionDetailScreenView): void {
        const size = this._parent.getComponent(UITransform)!.contentSize;
        const L = this._layout = missionDetailLayout(size.width, size.height);
        this.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        this._shade.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        this._shade.clear();
        this._shade.fillColor = hex(C.back);
        this._shade.rect(-size.width / 2, -size.height / 2, size.width, size.height);
        this._shade.fill();
        this._root.setScale(L.scale, L.scale, 1);
        this._root.getComponent(UITransform)!.setContentSize(L.w, L.h);
        this._bg.clear();

        this._button('back', L.back, { label: '‹', size: 60, kind: 'dark', press: () => this._handlers?.onClose() });
        this._button('close', L.close, { label: '✕', size: 44, kind: 'dark', press: () => this._handlers?.onClose() });
        this._text('title', v.title, L.title, 46, C.title, 'left', true);
        this._text('season', v.seasonText, L.season, 27, C.sub, 'left');
        v.stock.forEach((item, i) => {
            const box = L.stock ? { x: L.stock.x + i * 162, y: L.stock.y, w: 150, h: L.stock.h } : null;
            if (box) this._panel(box, 14, C.cell, C.dim);
            this._text(`stock${i}`, item.label, box && { ...box, y: box.y + 6, h: 36 }, 26, C.sub, 'center');
            this._text(`stockv${i}`, item.value, box && { ...box, y: box.y + 42, h: 44 }, 33, C.title, 'center', true);
        });
        this._renderScene(v, L.scene);
        this._renderIntel(v, L.intel);
        this._renderWho(v, L.who);
        this._renderCells(v, L);
        this._button('ami', v.ami ? L.ami : null, { label: v.ami ?? '', size: 31, kind: 'dark', press: () => this._select(null) });
        const goRect = v.ami ? L.go : { ...L.go, x: L.ami.x, w: L.go.x + L.go.w - L.ami.x };
        this._button('go', goRect, { label: v.go.label, size: 46, kind: v.go.enabled ? 'gold' : 'off', press: () => { if (v.go.close) this._handlers?.onClose(); else this._openConfirm(); } });
        this._renderConfirm(v);
    }

    private _renderConfirm(v: MissionDetailScreenView): void {
        const c = v.confirm;
        if (!c) this._closeConfirm();
        if (!c || !this._confirm.active) return;
        const L = this._layout;
        const R = missionConfirmLayout(L, !!c.tip);
        this._confirm.getComponent(UITransform)!.setContentSize(L.w, L.h);
        this._confirm.setSiblingIndex(this._root.children.length - 1);
        this._layer = this._confirm;
        this._ink = this._confirmInk;
        this._ink.clear();
        this._ink.fillColor = hex('#000000', 166);
        this._ink.rect(-L.w / 2, -L.h / 2, L.w, L.h);
        this._ink.fill();
        // 下緣多畫一截藏在畫面外，只留上面兩個圓角
        this._panel({ x: -4, y: R.sheet.y, w: L.w + 8, h: R.sheet.h + 60 }, 34, '#2f1e15', '#c8963c');
        this._place(this._confirmAvatar.node, R.avatar);
        this._confirmAvatar.resize(R.avatar.w);
        this._confirmAvatar.render({ generalId: v.who?.id ?? null, tier: v.who?.tier ?? 0, gain: 0, gainText: '', raising: v.who?.raising });
        this._text('cfChanceLabel', c.chanceLabel, R.chanceLabel, 29, C.sub, 'center');
        this._text('cfChance', c.chance, R.chance, 40, C.accent, 'center', true);
        this._text('cfTitle', c.title, R.title, 47, C.title, 'left', true);
        const rects = missionCellRects(R.costs, c.costs.length, 14, 0, 2);
        while (this._confirmCells.length < rects.length) this._confirmCells.push(this._makeCell());
        this._confirmCells.forEach((cell, i) => {
            cell.node.active = i < rects.length;
            if (i < rects.length) this._renderCell(cell, c.costs[i], rects[i], L.portrait);
        });
        const time = this._text('cfTime', c.time, R.time, 29, C.accent, 'left', true, Label.Overflow.NONE);
        const used = time.node.getComponent(UITransform)!.width + 10;
        this._text('cfNote', c.note, { ...R.time, x: R.time.x + used, w: R.time.w - used }, 29, C.title, 'left');
        this._text('cfRisk', c.risk, R.risk, 29, C.title, 'left');
        if (c.tip) this._panel(R.tip, 18, '#543410', C.gold);
        const bw = 280;
        this._text('cfTip', c.tip?.text ?? '', c.tip && { x: R.tip.x + 24, y: R.tip.y, w: R.tip.w - bw - 60, h: R.tip.h }, 29, C.title, 'left').enableWrapText = true;
        this._button('cfRecon', c.tip ? { x: R.tip.x + R.tip.w - bw - 16, y: R.tip.y + 14, w: bw, h: R.tip.h - 28 } : null, {
            label: c.tip?.button.label ?? '', sub: c.tip?.button.sub, size: 30, kind: 'dark', press: () => { void this._act('re-scout'); },
        });
        this._button('cfThink', R.think, { label: c.think, size: 31, kind: 'dark', press: () => this._closeConfirm() });
        this._button('cfGo', R.go, { label: c.go, size: 46, kind: 'gold', press: () => { void this._act('execute'); } });
        this._layer = this._root;
        this._ink = this._bg;
    }

    private _renderScene(v: MissionDetailScreenView, r: PickerRect): void {
        const node = this._sceneMask.node;
        this._place(node, r);
        const shape = node.getComponent(Graphics)!;
        shape.clear();
        shape.fillColor = Color.WHITE;
        shape.roundRect(-r.w / 2, -r.h / 2, r.w, r.h, 22);
        shape.fill();
        this._loadArt(v.scene, r);
        const g = this._sceneOver;
        this._place(g.node, r);
        g.clear();
        // 下半部越往下越暗，字才看得清楚：每層都從底部畫起、疊越多越暗，不會有接縫
        const fade = this._sceneFade;
        fade.clear();
        fade.fillColor = hex(C.back, 22);
        const fadeH = Math.min(r.h * 0.6, 290);
        for (let i = 1; i <= 28; i++) {
            fade.rect(-r.w / 2, -r.h / 2, r.w, fadeH * i / 28);
            fade.fill();
        }
        g.strokeColor = hex(C.darkEdge);
        g.lineWidth = 5;
        g.roundRect(-r.w / 2, -r.h / 2, r.w, r.h, 22);
        g.stroke();
        const top = { x: r.x + 18, y: r.y + 16, w: 110, h: 50 };
        const right = { x: r.x + r.w - 148, y: top.y, w: 130, h: 50 };
        this._chip(top, r);
        this._chip(right, r);
        this._text('difficulty', v.difficulty, top, 27, C.title, 'center', true);
        this._text('left', v.left, right, 27, C.title, 'center', true);
        const x = r.x + 30;
        const w = r.w - 60;
        const bottom = r.y + r.h;
        this._text('name', v.name, { x, y: bottom - 178, w, h: 66 }, 54, C.title, 'left', true);
        this._text('short', v.short, { x, y: bottom - 110, w, h: 44 }, 31, C.title, 'left');
        const label = this._text('todoLabel', v.todo ? v.todoLabel : '', { x, y: bottom - 62, w: 96, h: 44 }, 31, C.accent, 'left', true, Label.Overflow.NONE);
        const used = label.node.getComponent(UITransform)!.width;
        this._text('todo', v.todo, { x: x + used, y: bottom - 62, w: w - used, h: 44 }, 31, C.title, 'left');
    }

    private _chip(r: PickerRect, scene: PickerRect): void {
        const g = this._sceneOver;
        g.fillColor = hex(C.cell, 210);
        g.strokeColor = hex(C.darkEdge);
        g.lineWidth = 2.5;
        g.roundRect(r.x - scene.x - scene.w / 2, scene.h / 2 - (r.y - scene.y) - r.h, r.w, r.h, 20);
        g.fill();
        g.stroke();
    }

    private _loadArt(scene: string, r: PickerRect): void {
        const path = sceneArtPath(scene);
        const fit = (): void => {
            const frame = this._scene.spriteFrame;
            if (!frame) return;
            // 填滿不留邊，多的裁掉
            const k = Math.max(r.w / frame.originalSize.width, r.h / frame.originalSize.height);
            this._scene.node.getComponent(UITransform)!.setContentSize(frame.originalSize.width * k, frame.originalSize.height * k);
        };
        if (!path || path === this._artPath) {
            fit();
            return;
        }
        this._releaseArt();
        this._artPath = path;
        this._art = getBigImageCache().acquire(path.replace(/\/spriteFrame$/, ''), {
            onFull: (frame) => {
                if (!this.node.isValid || this._artPath !== path) return;
                this._scene.spriteFrame = frame;
                const L = this._layout;
                r = L.scene;
                fit();
            },
        });
    }

    private _releaseArt(): void {
        // 先從畫面拿掉再放開，貼圖才真的釋放
        this._scene.spriteFrame = null;
        this._art?.release();
        this._art = null;
        this._artPath = '';
    }

    private _renderIntel(v: MissionDetailScreenView, r: PickerRect): void {
        this._panel(r, 22, C.panel, C.edge);
        const x = r.x + 26;
        const w = r.w - 52;
        const head = !v.recon && !v.wait ? r.y + r.h / 2 - 46 : r.h > 250 ? r.y + 28 : r.y + 14;
        const a = this._text('intelLabel', v.intelLabel, { x, y: head, w: 80, h: 48 }, 30, C.title, 'left', true, Label.Overflow.NONE);
        const ax = x + a.node.getComponent(UITransform)!.width + 16;
        const b = this._text('intel', `${v.intel}%`, { x: ax, y: head, w: 100, h: 48 }, 42, C.accent, 'left', true, Label.Overflow.NONE);
        const bx = ax + b.node.getComponent(UITransform)!.width + 16;
        this._text('intelHint', v.intelHint, { x: bx, y: head, w: x + w - bx, h: 48 }, 28, C.sub, 'left');
        const bar = { x, y: head + 60, w, h: 26 };
        this._panel(bar, 13, '#0e0906', C.dim);
        const fill = Math.max(0, Math.min(100, v.intel)) / 100 * (w - 6);
        if (fill > 0) this._panel({ x: x + 3, y: bar.y + 3, w: Math.max(20, fill), h: 20 }, 10, C.gold);
        for (const mark of v.intelMarks) this._panel({ x: x + w * mark / 100 - 2, y: bar.y - 5, w: 4, h: 36 }, 0, '#d8cdb9');
        const bh = 102;
        const by = r.y + r.h - bh - 20;
        const half = (w - 14) / 2;
        const side = (name: string, data: MissionSideButton | null, rect: PickerRect, icon: MissionIcon, action: 're-scout' | 'wait'): void => {
            this._button(name, data ? rect : null, {
                label: data?.label ?? '', sub: data?.sub, icon, size: 31, kind: data?.enabled ? 'dark' : 'off', press: () => { void this._act(action); },
            });
        };
        side('recon', v.recon, { x, y: by, w: half, h: bh }, 'scout', 're-scout');
        side('wait', v.wait, { x: x + half + 14, y: by, w: half, h: bh }, 'time', 'wait');
    }

    private _renderWho(v: MissionDetailScreenView, r: PickerRect): void {
        this._panel(r, 22, C.panel, C.edge);
        const A = this._layout.avatar;
        const pill = 52;
        const block = v.changeLabel ? A + 22 + pill : A;
        const ay = r.y + (r.h - block) / 2;
        const ax = r.x + 32;
        this._place(this._avatar.node, { x: ax, y: ay, w: A, h: A });
        this._avatar.resize(A);
        const who = v.who;
        this._avatar.render({ generalId: who?.id ?? null, tier: who?.tier ?? 0, gain: 0, gainText: '', raising: who?.raising && !!v.changeLabel });
        this._button('change', v.changeLabel ? { x: ax + A / 2 - 55, y: ay + A + 22, w: 110, h: pill } : null, { label: v.changeLabel ?? '', size: 28, kind: 'dark', press: () => this._openPicker() });
        const speech = v.speech;
        const bx = ax + A + 38;
        const bubble = speech && { x: bx, y: r.y + r.h / 2 - 90, w: r.x + r.w - 24 - bx, h: 180 };
        if (bubble) {
            this._panel(bubble, 20, C.bubble);
            const g = this._bg;
            const px = bubble.x - this._layout.w / 2;
            const py = this._layout.h / 2 - bubble.y - bubble.h / 2;
            g.fillColor = hex(C.bubble);
            g.moveTo(px + 2, py + 18);
            g.lineTo(px - 18, py);
            g.lineTo(px + 2, py - 18);
            g.close();
            g.fill();
        }
        const line = bubble && { x: bubble.x + 24, y: bubble.y + 18, w: bubble.w - 48, h: 44 };
        const name = this._text('whoName', who?.name ?? '', line, 33, C.ink, 'left', true, Label.Overflow.NONE);
        const nameW = name.node.getComponent(UITransform)!.width;
        this._text('whoRank', speech?.rank ?? '', line && { ...line, x: line.x + nameW + 14 }, 27, C.rank, 'left', false, Label.Overflow.NONE);
        this._text('whoChance', speech?.side ?? '', line && { ...line, x: line.x + line.w / 2, w: line.w / 2 }, 28, C.chance, 'right', true);
        const say = this._text('whoLine', speech?.line ?? '', bubble && { x: bubble.x + 24, y: bubble.y + 66, w: bubble.w - 48, h: 98 }, 31, C.ink, 'left', true);
        say.enableWrapText = true;
    }

    private _renderCells(v: MissionDetailScreenView, L: MissionDetailLayout): void {
        this._text('costLabel', v.costLabel, { x: L.costs.x, y: L.costs.y, w: MISSION_ROW_LABEL_W - 12, h: L.costs.h }, 30, C.accent, 'left', true);
        const stars = v.stars > 0;
        this._text('gainLabel', v.gainLabel, { x: L.gains.x, y: L.gains.y + (stars ? 8 : 0), w: MISSION_ROW_LABEL_W - 12, h: stars ? L.gains.h / 2 : L.gains.h }, 30, C.accent, 'left', true);
        this._text('stars', '★'.repeat(v.stars), stars ? { x: L.gains.x, y: L.gains.y + L.gains.h / 2, w: MISSION_ROW_LABEL_W - 12, h: L.gains.h / 2 - 8 } : null, 26, C.accent, 'left');
        const costRects = missionCellRects(L.costs, v.costs.length);
        const gainRects = missionCellRects(L.gains, v.gains.length);
        const all: Array<[MissionCell, PickerRect]> = [...v.costs.map((c, i) => [c, costRects[i]] as [MissionCell, PickerRect]), ...v.gains.map((c, i) => [c, gainRects[i]] as [MissionCell, PickerRect])];
        while (this._cells.length < all.length) this._cells.push(this._makeCell());
        this._cells.forEach((cell, i) => {
            cell.node.active = i < all.length;
            if (i < all.length) this._renderCell(cell, all[i][0], all[i][1], L.portrait);
        });
    }

    private _renderCell(cell: Cell, data: MissionCell, r: PickerRect, stacked: boolean): void {
        this._place(cell.node, r);
        const short = data.tone === 'short';
        this._box(cell.bg, r.w, r.h, 16, short ? '#3d1712' : C.cell, short ? C.badEdge : data.tone === 'secret' ? C.darkEdge : C.dim);
        this._setIcon(cell.icon, data.icon);
        const icon = stacked ? 46 : 58;
        cell.icon.node.getComponent(UITransform)!.setContentSize(icon, icon);
        cell.value.string = data.value;
        cell.label.string = data.label;
        cell.label.color = hex(short ? C.bad : C.sub);
        cell.value.color = hex(short ? C.bad : C.title);
        const put = (label: Label, w: number, h: number, x: number, y: number): void => {
            label.node.getComponent(UITransform)!.setContentSize(w, h);
            label.node.setPosition(x, y, 0);
            label.horizontalAlign = stacked ? Label.HorizontalAlign.CENTER : Label.HorizontalAlign.LEFT;
        };
        if (stacked) {
            cell.icon.node.setPosition(0, r.h / 2 - 34, 0);
            put(cell.value, r.w - 12, 42, 0, -10);
            put(cell.label, r.w - 12, 34, 0, -46);
            return;
        }
        const pad = Math.max(10, Math.min(26, r.w * 0.08));
        const left = -r.w / 2 + pad + icon + 12;
        const w = r.w / 2 - 8 - left;
        cell.icon.node.setPosition(-r.w / 2 + pad + icon / 2, 0, 0);
        put(cell.value, w, 46, left + w / 2, 19);
        put(cell.label, w, 36, left + w / 2, -22);
    }

    private _makeCell(): Cell {
        const node = this._child('Cell', this._layer);
        const bg = this._child('Bg', node).addComponent(Graphics);
        return { node, bg, icon: this._sprite('Icon', node), value: this._label('Value', node, 35, C.title, 'left', true), label: this._label('Label', node, 27, C.sub, 'left') };
    }

    private _setIcon(sprite: Sprite, icon: MissionIcon): void {
        const tagged = sprite as Sprite & { _missionIcon?: MissionIcon };
        if (tagged._missionIcon === icon && sprite.spriteFrame) return;
        tagged._missionIcon = icon;
        void loadIcon(icon).then((frame) => {
            if (sprite.isValid && tagged._missionIcon === icon) sprite.spriteFrame = frame;
        }).catch(() => undefined);
    }

    private _button(name: string, r: PickerRect | null, view: { label: string; sub?: string; icon?: MissionIcon; size: number; kind: 'gold' | 'dark' | 'off'; press: () => void }): void {
        let button = this._buttons.get(name);
        if (!button) {
            const node = this._child(`Btn_${name}`, this._layer);
            const bg = this._child('Bg', node).addComponent(Graphics);
            const made: Button = { node, bg, label: this._label('Label', node, view.size, C.title, 'center', true), sub: this._label('Sub', node, 26, C.sub, view.icon ? 'left' : 'center'), icon: this._sprite('Icon', node), enabled: true, press: view.press };
            const scale = (on: boolean): void => node.setScale(on ? 0.97 : 1, on ? 0.97 : 1, 1);
            node.on(Node.EventType.TOUCH_START, () => { if (made.enabled) scale(true); });
            node.on(Node.EventType.TOUCH_CANCEL, () => scale(false));
            node.on(Node.EventType.TOUCH_END, () => {
                scale(false);
                if (made.enabled) made.press();
            });
            this._buttons.set(name, made);
            button = made;
        }
        button.node.active = !!r;
        if (!r) return;
        button.enabled = view.kind !== 'off';
        button.press = view.press;
        this._place(button.node, r);
        const gold = view.kind === 'gold';
        const off = view.kind === 'off';
        const g = button.bg;
        g.clear();
        if (gold) {
            g.fillColor = hex(C.goldLow);
            g.roundRect(-r.w / 2, -r.h / 2 - 9, r.w, r.h, 24);
            g.fill();
        }
        const radius = Math.min(24, r.h / 2);
        g.fillColor = hex(gold ? C.gold : off ? C.off : C.dark);
        g.roundRect(-r.w / 2, -r.h / 2, r.w, r.h, radius);
        g.fill();
        if (gold) {
            g.fillColor = hex(C.goldTop, 150);
            g.roundRect(-r.w / 2 + 4, 0, r.w - 8, r.h / 2 - 4, 20);
            g.fill();
        }
        g.strokeColor = hex(gold ? C.goldEdge : off ? '#80746a' : C.darkEdge);
        g.lineWidth = 3;
        g.roundRect(-r.w / 2, -r.h / 2, r.w, r.h, radius);
        g.stroke();
        const withIcon = !!view.icon;
        button.icon.node.active = withIcon;
        button.sub.node.active = !!view.sub;
        const left = withIcon ? -r.w / 2 + 92 : -r.w / 2 + 12;
        const w = r.w / 2 - 10 - left;
        if (view.icon) {
            this._setIcon(button.icon, view.icon);
            button.icon.node.getComponent(UITransform)!.setContentSize(56, 56);
            button.icon.node.setPosition(-r.w / 2 + 50, 0, 0);
            button.icon.color = off ? new Color(150, 150, 150, 255) : Color.WHITE;
        }
        button.label.string = view.label;
        button.label.color = hex(gold ? C.ink : off ? C.offText : C.title);
        button.label.horizontalAlign = withIcon ? Label.HorizontalAlign.LEFT : Label.HorizontalAlign.CENTER;
        button.label.node.getComponent(UITransform)!.setContentSize(w, view.sub ? 44 : r.h - 8);
        button.label.node.setPosition(left + w / 2, view.sub ? 20 : 0, 0);
        button.sub.string = view.sub ?? '';
        button.sub.color = hex(off ? C.offText : C.sub);
        button.sub.node.getComponent(UITransform)!.setContentSize(w, 36);
        button.sub.node.setPosition(left + w / 2, -22, 0);
    }

    /** 同名文字重用同一個節點；rect 為 null 就藏起來 */
    private _text(name: string, text: string, r: PickerRect | null, size: number, color: string, align: 'left' | 'center' | 'right', bold = false, overflow = Label.Overflow.SHRINK): Label {
        let label = this._texts.get(name);
        if (!label) {
            label = this._label(`Txt_${name}`, this._layer, size, color, align, bold);
            label.overflow = overflow;
            this._texts.set(name, label);
        }
        label.node.active = !!r && text.length > 0;
        label.string = text;
        if (!r) return label;
        if (overflow === Label.Overflow.NONE) {
            label.updateRenderData(true);
            const w = label.node.getComponent(UITransform)!.width;
            label.node.setPosition(r.x + w / 2 - this._layout.w / 2, this._layout.h / 2 - r.y - r.h / 2, 0);
        } else this._place(label.node, r);
        return label;
    }

    private _panel(r: PickerRect, radius: number, fill: string, stroke?: string): void {
        const g = this._ink;
        const x = r.x - this._layout.w / 2;
        const y = this._layout.h / 2 - r.y - r.h;
        g.fillColor = hex(fill);
        if (radius > 0) g.roundRect(x, y, r.w, r.h, radius);
        else g.rect(x, y, r.w, r.h);
        g.fill();
        if (!stroke) return;
        g.strokeColor = hex(stroke);
        g.lineWidth = 3;
        g.stroke();
    }

    private _box(g: Graphics, w: number, h: number, radius: number, fill: string, stroke: string): void {
        g.clear();
        g.fillColor = hex(fill);
        g.strokeColor = hex(stroke);
        g.lineWidth = 3;
        g.roundRect(-w / 2, -h / 2, w, h, radius);
        g.fill();
        g.stroke();
    }

    private _place(node: Node, r: Readonly<PickerRect>): void {
        node.getComponent(UITransform)!.setContentSize(r.w, r.h);
        node.setPosition(r.x + r.w / 2 - this._layout.w / 2, this._layout.h / 2 - r.y - r.h / 2, 0);
    }

    private _label(name: string, parent: Node, size: number, color: string, align: 'left' | 'center' | 'right', bold = false): Label {
        const label = this._child(name, parent).addComponent(Label);
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.3);
        label.isBold = bold;
        label.color = hex(color);
        label.horizontalAlign = align === 'left' ? Label.HorizontalAlign.LEFT : align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.SHRINK;
        label.enableWrapText = false;
        return label;
    }

    private _sprite(name: string, parent: Node): Sprite {
        const sprite = this._child(name, parent).addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.trim = false;
        return sprite;
    }

    private _child(name: string, parent: Node): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }
}
