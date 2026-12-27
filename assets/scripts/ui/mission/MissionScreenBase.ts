// @spec-source → 任務新畫面（PROG-2-12393）
/**
 * MissionScreenBase — 任務榜、進行中、詳情、結果共用的底層：整頁底色、按設計尺寸縮放、按鈕、格子、文字、插圖。
 *
 * 節點依名稱只建一次，重畫時只換內容；座標原點在左上角、y 往下，和排版表一致。
 *
 * Unity 對照：共用的 UI 基底 MonoBehaviour，子畫面繼承後只寫自己的排版。
 */
import { fullBleedSide } from '../core/FullBleedInsets';
import { BlockInputEvents, Color, Graphics, Label, Mask, Node, Rect, Size, Sprite, SpriteFrame, Texture2D, Tween, tween, UIOpacity, UITransform } from 'cc';
import type { BigImageHandle } from '../../core/bigimage/BigImageCache';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import { sceneArtPath } from '../../core/life/LifeSceneArt';
import { services } from '../../core/managers/ServiceLoader';
import { markSelfRedrawing } from '../core/SelfRedrawingScreens';
import type { PickerRect } from '../core/GeneralPickerLayout';
import type { MissionHeaderLayout } from './MissionBoardLayout';
import type { MissionCell, MissionHeaderView } from './MissionDetailModel';
import { pageOffsetInParent } from './MissionPageOffset';
import { MISSION_ICON_SHEET_PATH, missionIconRect, type MissionIcon } from './MissionIconModel';

export const C = {
    back: '#1c130e', panel: '#33211a', cell: '#1a110c', edge: '#8c7040', dim: '#6b5430', gold: '#e2b44e', goldTop: '#f7d883', goldEdge: '#fff0b8', goldLow: '#6e4a14',
    dark: '#4a3121', darkEdge: '#a88a4e', off: '#5a5049', offText: '#cfc5ba', title: '#f6ead0', sub: '#dcc596', accent: '#ffe3a0',
    ink: '#2d1b0c', bubble: '#f8ebcb', rank: '#8a5a24', chance: '#2f7a3c', bad: '#ff9a86', badEdge: '#c0503c',
};
export const hex = (value: string, alpha = 255): Color => {
    const color = new Color().fromHEX(value);
    color.a = alpha;
    return color;
};

export interface Button { node: Node; bg: Graphics; label: Label; sub: Label; icon: Sprite; enabled: boolean; press: () => void }
export interface Cell { node: Node; bg: Graphics; icon: Sprite; value: Label; label: Label }

/** 每頁排版表都要有的尺寸 */
export interface MissionPageSize { portrait: boolean; scale: number; w: number; h: number }

let _icons: Promise<Map<MissionIcon, SpriteFrame>> | null = null;
/** 圖集只載一次，用到的格子才切；失敗下次重試 */
export function loadIcon(icon: MissionIcon): Promise<SpriteFrame> {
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

/** 一格插圖：圓角裁切、下半部漸暗、金框。走大圖快取，換圖或收起時放開。 */
export class MissionSceneArt {
    public readonly node: Node;
    private readonly _art: Sprite;
    private readonly _fade: Graphics;
    private _handle: BigImageHandle<SpriteFrame> | null = null;
    private _path = '';

    constructor(parent: Node, name = 'Scene') {
        const child = (n: string, p: Node): Node => {
            const node = new Node(n);
            node.layer = parent.layer;
            node.addComponent(UITransform);
            p.addChild(node);
            return node;
        };
        this.node = child(name, parent);
        const mask = this.node.addComponent(Mask);
        mask.type = Mask.Type.GRAPHICS_STENCIL;
        this._art = child('Art', this.node).addComponent(Sprite);
        this._art.sizeMode = Sprite.SizeMode.CUSTOM;
        this._art.trim = false;
        this._fade = child('Fade', this.node).addComponent(Graphics);
    }

    /** 節點位置由畫面擺好；fade 是漸暗的高度，all 是整張再壓暗的程度（0～255） */
    public render(scene: string, w: number, h: number, radius: number, fade: number, all = 0): void {
        const shape = this.node.getComponent(Graphics)!;
        shape.clear();
        shape.fillColor = Color.WHITE;
        if (radius > 0) shape.roundRect(-w / 2, -h / 2, w, h, radius);
        else shape.rect(-w / 2, -h / 2, w, h);
        shape.fill();
        const g = this._fade;
        g.clear();
        if (all > 0) {
            g.fillColor = hex(C.back, all);
            g.rect(-w / 2, -h / 2, w, h);
            g.fill();
        }
        // 越往下越暗，字才看得清楚：每層都從底部畫起、疊越多越暗，不會有接縫
        g.fillColor = hex(C.back, 22);
        for (let i = 1; fade > 0 && i <= 28; i++) {
            g.rect(-w / 2, -h / 2, w, fade * i / 28);
            g.fill();
        }
        const path = sceneArtPath(scene) ?? '';
        this.node.getComponent(UITransform)!.setContentSize(w, h);
        if (!path || path === this._path) {
            this._fit();
            return;
        }
        this.release();
        this._path = path;
        this._handle = getBigImageCache().acquire(path.replace(/\/spriteFrame$/, ''), {
            onFull: (frame) => {
                if (!this.node.isValid || this._path !== path) return;
                this._art.spriteFrame = frame;
                this._fit();
            },
        });
    }

    public release(): void {
        // 先從畫面拿掉再放開，貼圖才真的釋放
        this._art.spriteFrame = null;
        this._handle?.release();
        this._handle = null;
        this._path = '';
    }

    /** 填滿不留邊，多的裁掉 */
    private _fit(): void {
        const frame = this._art.spriteFrame;
        if (!frame) return;
        const r = this.node.getComponent(UITransform)!.contentSize;
        const k = Math.max(r.width / frame.originalSize.width, r.height / frame.originalSize.height);
        this._art.node.getComponent(UITransform)!.setContentSize(frame.originalSize.width * k, frame.originalSize.height * k);
    }
}

export abstract class MissionScreenBase<L extends MissionPageSize> {
    public readonly node: Node;
    protected readonly _parent: Node;
    protected readonly _root: Node;
    protected readonly _shade: Graphics;
    protected readonly _bg: Graphics;
    /** 目前畫在哪一層；同一頁要疊第二層時換掉，畫完換回來 */
    protected _layer: Node;
    protected _ink: Graphics;
    protected _layout!: L;
    /** 背景鋪滿時版面左右各讓出的寬（版面座標）；整頁底圖、壓暗層要多畫這一段。開關沒開是 0 */
    protected _bleed = 0;
    private readonly _texts = new Map<string, Label>();
    private readonly _buttons = new Map<string, Button>();
    private readonly _hots = new Map<string, { node: Node; press: () => void }>();

    constructor(parent: Node, name: string) {
        this._parent = parent;
        this.node = this._child(name, parent);
        // Every screen on this base redraws itself on a size change (`_onResize`)
        markSelfRedrawing(this.node);
        this.node.addComponent(BlockInputEvents);
        this.node.addComponent(UIOpacity);
        this._shade = this._child('Shade', this.node).addComponent(Graphics);
        this._root = this._child('Root', this.node);
        this._bg = this._child('Bg', this._root).addComponent(Graphics);
        this._layer = this._root;
        this._ink = this._bg;
        parent.on(Node.EventType.SIZE_CHANGED, this._onResize, this);
        this.node.active = false;
    }

    public get isOpen(): boolean {
        return this.node.active;
    }

    public abstract close(): void;

    public destroy(): void {
        this.close();
        if (this._parent.isValid) this._parent.off(Node.EventType.SIZE_CHANGED, this._onResize, this);
        // A scene change destroys child nodes before the owner's onDestroy runs
        if (this.node.isValid !== false) this.node.destroy();
    }

    /** 畫面大小變了：用手上的資料重畫 */
    protected abstract _onResize(): void;

    protected _bringUp(): void {
        this.node.active = true;
        this.node.setSiblingIndex(this._parent.children.length - 1);
    }

    protected _fadeIn(): void {
        const opacity = this.node.getComponent(UIOpacity)!;
        Tween.stopAllByTarget(opacity);
        opacity.opacity = 0;
        tween(opacity).to(0.14, { opacity: 255 }).start();
    }

    protected _hide(): void {
        if (this.node.isValid === false) return;
        Tween.stopAllByTarget(this.node.getComponent(UIOpacity)!);
        this.node.active = false;
    }

    /** Centres the page on the parent, whatever the parent's anchor is. */
    protected _alignToParent(): void {
        const parent = this._parent.getComponent(UITransform);
        if (!parent) return;
        const { x, y } = pageOffsetInParent(parent.contentSize.width, parent.contentSize.height, parent.anchorX, parent.anchorY);
        this.node.setPosition(x, y, 0);
    }

    /** 依螢幕大小取排版、鋪底色、清掉底圖層 */
    protected _beginPage(layoutOf: (w: number, h: number) => L): L {
        const size = this._parent.getComponent(UITransform)!.contentSize;
        const side = fullBleedSide();
        const page = this._layout = layoutOf(size.width - side * 2, size.height);
        this._bleed = side / page.scale;
        this._alignToParent();
        this.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        this._shade.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
        this._shade.clear();
        this._shade.fillColor = hex(C.back);
        this._shade.rect(-size.width / 2, -size.height / 2, size.width, size.height);
        this._shade.fill();
        this._root.setScale(page.scale, page.scale, 1);
        this._root.getComponent(UITransform)!.setContentSize(page.w, page.h);
        this._bg.clear();
        return page;
    }

    /** 一個畫面有好幾頁時，重畫前先把文字、按鈕、點擊區全藏起來；這次有畫到的會自己再打開 */
    protected _clearItems(): void {
        this._texts.forEach((label) => { label.node.active = false; });
        this._buttons.forEach((button) => { button.node.active = false; });
        this._hots.forEach((hot) => { hot.node.active = false; });
    }

    protected _renderCell(cell: Cell, data: MissionCell, r: PickerRect, stacked: boolean): void {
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

    protected _makeCell(): Cell {
        const node = this._child('Cell', this._layer);
        const bg = this._child('Bg', node).addComponent(Graphics);
        return { node, bg, icon: this._sprite('Icon', node), value: this._label('Value', node, 35, C.title, 'left', true), label: this._label('Label', node, 27, C.sub, 'left') };
    }

    protected _setIcon(sprite: Sprite, icon: MissionIcon): void {
        const tagged = sprite as Sprite & { _missionIcon?: MissionIcon };
        if (tagged._missionIcon === icon && sprite.spriteFrame) return;
        tagged._missionIcon = icon;
        void loadIcon(icon).then((frame) => {
            if (sprite.isValid && tagged._missionIcon === icon) sprite.spriteFrame = frame;
        }).catch(() => undefined);
    }

    protected _button(name: string, r: PickerRect | null, view: { label: string; sub?: string; icon?: MissionIcon; size: number; kind: 'gold' | 'dark' | 'off'; press: () => void }): void {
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

    protected _hideText(name: string): void {
        const label = this._texts.get(name);
        if (label) label.node.active = false;
    }

    /** 同名文字重用同一個節點；rect 為 null 就藏起來 */
    protected _text(name: string, text: string, r: PickerRect | null, size: number, color: string, align: 'left' | 'center' | 'right', bold = false, overflow = Label.Overflow.SHRINK): Label {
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

    /** 不縮放的單行文字（Overflow.NONE）畫出來的寬度 */
    protected _widthOf(label: Label): number {
        return label.string ? label.node.getComponent(UITransform)!.width : 0;
    }

    protected _panel(r: PickerRect, radius: number, fill: string, stroke?: string): void {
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

    protected _box(g: Graphics, w: number, h: number, radius: number, fill: string, stroke: string): void {
        g.clear();
        g.fillColor = hex(fill);
        g.strokeColor = hex(stroke);
        g.lineWidth = 3;
        g.roundRect(-w / 2, -h / 2, w, h, radius);
        g.fill();
        g.stroke();
    }

    protected _place(node: Node, r: Readonly<PickerRect>): void {
        node.getComponent(UITransform)!.setContentSize(r.w, r.h);
        node.setPosition(r.x + r.w / 2 - this._layout.w / 2, this._layout.h / 2 - r.y - r.h / 2, 0);
    }

    protected _label(name: string, parent: Node, size: number, color: string, align: 'left' | 'center' | 'right', bold = false): Label {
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

    protected _sprite(name: string, parent: Node): Sprite {
        const sprite = this._child(name, parent).addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.trim = false;
        return sprite;
    }

    protected _child(name: string, parent: Node): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    /** 一塊可以點的透明區域，按住時微微變亮；內容由畫面另外畫 */
    protected _hot(name: string, r: PickerRect | null, press: () => void): void {
        let hot = this._hots.get(name);
        if (!hot) {
            const node = this._child(`Hot_${name}`, this._layer);
            const glow = node.addComponent(Graphics);
            const light = (on: boolean): void => {
                glow.clear();
                if (!on) return;
                const size = node.getComponent(UITransform)!.contentSize;
                glow.fillColor = hex(C.goldEdge, 34);
                glow.roundRect(-size.width / 2, -size.height / 2, size.width, size.height, 22);
                glow.fill();
            };
            const made = { node, press };
            node.on(Node.EventType.TOUCH_START, () => light(true));
            node.on(Node.EventType.TOUCH_CANCEL, () => light(false));
            node.on(Node.EventType.TOUCH_END, () => {
                light(false);
                made.press();
            });
            this._hots.set(name, made);
            hot = made;
        }
        hot.node.active = !!r;
        hot.press = press;
        if (r) this._place(hot.node, r);
    }

    /** 上方列：返回（可省）、關閉、標題、年季、資源 */
    protected _header(L: MissionHeaderLayout, v: MissionHeaderView, onBack: (() => void) | null, onClose: () => void): void {
        this._button('back', onBack && L.back, { label: '‹', size: 60, kind: 'dark', press: () => onBack?.() });
        this._button('close', L.close, { label: '✕', size: 44, kind: 'dark', press: onClose });
        const shift = onBack ? 0 : L.title.x - L.back.x;
        this._text('title', v.title, { ...L.title, x: L.title.x - shift }, 46, C.title, 'left', true);
        this._text('season', v.seasonText, { ...L.season, x: L.season.x - shift }, 27, C.sub, 'left');
        const w = (L.stock.w - 24) / 3;
        v.stock.forEach((item, i) => {
            const box = { x: L.stock.x + i * (w + 12), y: L.stock.y, w, h: L.stock.h };
            this._panel(box, 14, C.cell, C.dim);
            this._text(`stock${i}`, item.label, { ...box, y: box.y + 6, h: 36 }, 26, C.sub, 'center');
            this._text(`stockv${i}`, item.value, { ...box, y: box.y + 42, h: 44 }, 33, C.title, 'center', true);
        });
    }

    /** 說話框：左側或上方有一個指向武將的小三角；tip 是三角離左上角多遠 */
    protected _bubble(r: PickerRect, side: 'left' | 'up', tip: number): void {
        this._panel(r, 20, C.bubble);
        const g = this._ink;
        const x = r.x - this._layout.w / 2;
        const y = this._layout.h / 2 - r.y;
        g.fillColor = hex(C.bubble);
        if (side === 'left') {
            g.moveTo(x + 2, y - tip + 18);
            g.lineTo(x - 18, y - tip);
            g.lineTo(x + 2, y - tip - 18);
        } else {
            g.moveTo(x + tip - 18, y - 2);
            g.lineTo(x + tip, y + 18);
            g.lineTo(x + tip + 18, y - 2);
        }
        g.close();
        g.fill();
    }

    /** 插圖上的小標籤；g 的節點要先用 _place 擺在 area 上 */
    protected _chip(g: Graphics, r: PickerRect, area: PickerRect, edge = C.darkEdge): void {
        g.fillColor = hex(C.cell, 210);
        g.strokeColor = hex(edge);
        g.lineWidth = 2.5;
        g.roundRect(r.x - area.x - area.w / 2, area.h / 2 - (r.y - area.y) - r.h, r.w, r.h, Math.min(20, r.h / 2));
        g.fill();
        g.stroke();
    }
}
