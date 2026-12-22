// @spec-source → 季報信箱與日報新畫面（PROG-2-12399）
/**
 * UxPainter — 把 UxDraw 的畫面清單畫成節點。節點依種類各自重複使用，換頁、換信只改內容不重建；
 * 圖片只載正在看的，換掉或 clear() 時只清掉自己的 Sprite，不釋放共用快取的立繪。
 *
 * Unity 對照：一個帶物件池的 View，SetItems() 後把用不到的 GameObject 設 inactive。
 */
import { Button, Color, Graphics, Label, Mask, Node, Sprite, SpriteFrame, UIOpacity, UITransform } from 'cc';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import type { BigImageHandle } from '../../core/bigimage/BigImageCache';
import { services } from '../../core/managers/ServiceLoader';
import { avatarTalkFrameColor } from '../../core/systems/AvatarTalkHead';
import type { BondRingTier } from '../../core/systems/nurture/AcademyBondRing';
import { paintBondRing } from '../core/AcademyStageNodes';
import { academyIconCandidates, loadAcademyIcon } from '../core/AcademyIconMap';
import { generalGenderOf, loadAvatarTalkHead, loadGeneralAvatar, loadGeneralPortrait } from '../core/GeneralAvatarLoader';
import { uxCover, uxTextRaster, UX_LINE, type UxBox, type UxButton, type UxDot, type UxFrame, type UxHead, type UxIcon, type UxImage, type UxItem, type UxText } from './UxDraw';
import { UX_BOX, UX_BUTTON, UX_DISABLED, UX_FRAME, UX_HEAD, UX_TEXT, type UxPaint } from './UxStyle';

const hex = (value: string): Color => new Color().fromHEX(value);

interface Slot { node: Node }
interface BoxSlot extends Slot { g: Graphics }
interface TextSlot extends Slot { label: Label }
interface HeadSlot extends Slot { g: Graphics; face: Sprite; ring: Graphics; bond: Graphics; bondTier: BondRingTier; opacity: UIOpacity; id: string | null; size: number; square: boolean }
interface ImageSlot extends Slot { view: Node; mask: Mask | null; bg: Sprite; hero: Sprite; edge: Graphics; path: string; heroId: string; handle: BigImageHandle<SpriteFrame> | null; rect: UxImage | null; failed: boolean; miss: { paper: Graphics; label: Label } | null }
interface IconSlot extends Slot { sprite: Sprite; opacity: UIOpacity; miss: Label; key: string; loaded: boolean }
interface ButtonSlot extends Slot { g: Graphics; button: Button; label: Label; sub: Label; action: string; disabled: boolean }

export class UxPainter {
    public readonly node: Node;
    private readonly _boxes: BoxSlot[] = [];
    private readonly _dots: BoxSlot[] = [];
    private readonly _texts: TextSlot[] = [];
    private readonly _heads: HeadSlot[] = [];
    private readonly _icons: IconSlot[] = [];
    /** 滿版底圖與加框圖分開放，底圖不需要遮罩 */
    private readonly _images: ImageSlot[] = [];
    private readonly _framed: ImageSlot[] = [];
    private readonly _buttons: ButtonSlot[] = [];
    private _frame: UxFrame | null = null;

    constructor(parent: Node, private readonly _onAction: (action: string) => void) {
        this.node = this._child('UxPainter', parent);
    }

    /** 畫出整份清單；用不到的舊節點會藏起來並還掉圖片 */
    public render(frame: UxFrame, items: readonly UxItem[]): void {
        this._frame = frame;
        this.node.setScale(frame.scale, frame.scale, 1);
        this.node.getComponent(UITransform)!.setContentSize(frame.w, frame.h);
        const used = { box: 0, text: 0, head: 0, image: 0, framed: 0, button: 0, dot: 0, icon: 0 };
        items.forEach((item, order) => {
            let slot: Slot;
            switch (item.k) {
                case 'box': slot = this._box(used.box++, item); break;
                case 'dot': slot = this._dot(used.dot++, item); break;
                case 'text': slot = this._text(used.text++, item); break;
                case 'head': slot = this._head(used.head++, item); break;
                case 'icon': slot = this._icon(used.icon++, item); break;
                case 'image': slot = this._image(item.framed ? used.framed++ : used.image++, item); break;
                case 'button': slot = this._button(used.button++, item); break;
            }
            slot.node.active = true;
            this._place(slot.node, item.x, item.y, item.w, item.h);
            if (item.k === 'text') this._sharpen(slot.node, item.w, item.h);
            slot.node.setSiblingIndex(order);
        });
        this._hide(this._boxes, used.box);
        this._hide(this._dots, used.dot);
        this._hide(this._texts, used.text);
        this._hide(this._heads, used.head);
        this._hide(this._icons, used.icon);
        this._hide(this._buttons, used.button);
        for (const [pool, n] of [[this._images, used.image], [this._framed, used.framed]] as const) {
            this._hide(pool, n);
            pool.slice(n).forEach((slot) => this._releaseImage(slot));
        }
    }

    /** 關掉畫面時呼叫：大圖與立繪都還回去，節點留著下次用 */
    public clear(): void {
        for (const slot of [...this._images, ...this._framed]) this._releaseImage(slot);
        for (const slot of this._heads) { slot.id = null; slot.face.spriteFrame = null; }
        for (const slot of this._icons) { slot.key = ''; slot.loaded = false; slot.sprite.spriteFrame = null; }
    }

    private _hide(pool: readonly Slot[], from: number): void {
        for (let i = from; i < pool.length; i++) pool[i].node.active = false;
    }

    private _child(name: string, parent: Node): Node {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform);
        parent.addChild(node);
        return node;
    }

    private _place(node: Node, x: number, y: number, w: number, h: number): void {
        const f = this._frame!;
        node.getComponent(UITransform)!.setContentSize(w, h);
        node.setPosition(x + w / 2 - f.w / 2, f.h / 2 - y - h / 2, 0);
    }

    /** 文字點陣倍率：字級、行高照這個倍率放大產生，節點縮回 1/倍率，版面仍是邏輯尺寸（不糊） */
    private _raster(): number {
        return uxTextRaster(this._frame?.scale ?? 1);
    }

    /** 文字節點：內容框放大成 w×k、h×k，節點縮 1/k；位置仍用邏輯座標 */
    private _sharpen(node: Node, w: number, h: number): void {
        const k = this._raster();
        node.setScale(1 / k, 1 / k, 1);
        node.getComponent(UITransform)!.setContentSize(w * k, h * k);
    }

    private _paint(g: Graphics, w: number, h: number, paint: UxPaint): void {
        const k = this._frame!.portrait ? 0.5 : 1;
        g.clear();
        g.fillColor = hex(paint.fill);
        const inset = (paint.line * k) / 2;
        const radius = Math.min(paint.radius * k, w / 2, h / 2);
        if (radius > 0) g.roundRect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2, radius);
        else g.rect(-w / 2 + inset, -h / 2 + inset, w - inset * 2, h - inset * 2);
        g.fill();
        if (!paint.edge || paint.line <= 0) return;
        g.strokeColor = hex(paint.edge);
        g.lineWidth = paint.line * k;
        g.stroke();
    }

    private _dot(i: number, item: UxDot): BoxSlot {
        const slot = this._dots[i] ??= this._newGraphics('Dot');
        slot.g.clear();
        slot.g.fillColor = hex(item.color);
        slot.g.circle(0, 0, Math.min(item.w, item.h) / 2);
        slot.g.fill();
        return slot;
    }

    private _box(i: number, item: UxBox): BoxSlot {
        const slot = this._boxes[i] ??= this._newGraphics('Box');
        if (item.style !== 'header') { this._paint(slot.g, item.w, item.h, UX_BOX[item.style]); return slot; }
        // 標題列只有下緣一條金線
        const { fill, edge, line } = UX_BOX.header;
        const lw = line * (this._frame!.portrait ? 0.5 : 1);
        slot.g.clear();
        slot.g.fillColor = hex(fill);
        slot.g.rect(-item.w / 2, -item.h / 2, item.w, item.h);
        slot.g.fill();
        slot.g.fillColor = hex(edge!);
        slot.g.rect(-item.w / 2, -item.h / 2, item.w, lw);
        slot.g.fill();
        return slot;
    }

    private _newGraphics(name: string): BoxSlot {
        const node = this._child(name, this.node);
        return { node, g: node.addComponent(Graphics) };
    }

    private _newLabel(node: Node): Label {
        const label = node.addComponent(Label);
        label.overflow = Label.Overflow.SHRINK;
        return label;
    }

    private _text(i: number, item: UxText): TextSlot {
        let slot = this._texts[i];
        if (!slot) {
            const node = this._child('Text', this.node);
            slot = this._texts[i] = { node, label: this._newLabel(node) };
        }
        const { label } = slot;
        this._writeText(label, item);
        return slot;
    }

    private _writeText(label: Label, item: UxText): void {
        const k = this._raster();
        label.enableWrapText = !!item.wrap;
        label.fontSize = item.size * k;
        label.lineHeight = Math.round(item.size * (item.wrap ? UX_LINE : 1.25) * k);
        label.isBold = !!item.bold;
        label.color = hex(UX_TEXT[item.color]);
        label.horizontalAlign = item.align === 'center' ? Label.HorizontalAlign.CENTER : item.align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.LEFT;
        label.verticalAlign = item.valign === 'top' ? Label.VerticalAlign.TOP : Label.VerticalAlign.CENTER;
        label.string = item.text;
    }

    private _head(i: number, item: UxHead): HeadSlot {
        let slot = this._heads[i];
        if (!slot) {
            const node = this._child('Head', this.node);
            const g = node.addComponent(Graphics);
            const face = this._child('Face', node).addComponent(Sprite);
            face.sizeMode = Sprite.SizeMode.CUSTOM;
            const ring = this._child('Ring', node).addComponent(Graphics);
            const bond = this._child('BondRing', node).addComponent(Graphics);
            slot = this._heads[i] = { node, g, face, ring, bond, bondTier: 'none', opacity: node.addComponent(UIOpacity), id: null, size: 0, square: false };
        }
        slot.opacity.opacity = item.faded ? 150 : 255;
        const tier: BondRingTier = item.bond ?? 'none';
        if (slot.id === item.id && slot.size === item.w && slot.bondTier === tier && slot.square === !!item.square) return slot;
        slot.id = item.id;
        slot.size = item.w;
        slot.square = !!item.square;
        const r = item.w / 2;
        slot.face.spriteFrame = null;
        slot.face.node.getComponent(UITransform)!.setContentSize(item.w * 0.9, item.w * 0.9);
        this._drawDisc(slot.g, r, true);
        this._drawRing(slot.ring, r, undefined);
        slot.bondTier = tier;
        paintBondRing(slot.bond, r, tier);
        if (slot.square) {
            slot.ring.clear();
            slot.g.clear();
            slot.g.fillColor = new Color(201, 162, 75, 255);
            slot.g.rect(-r, -r, item.w, item.w);
            slot.g.fill();
            slot.g.fillColor = new Color(74, 54, 36, 255);
            slot.g.rect(-r * 0.94, -r * 0.94, item.w * 0.94, item.w * 0.94);
            slot.g.fill();
        }
        const id = item.id;
        if (!id) return slot;
        const same = (): boolean => slot.node.isValid && slot.id === id;
        void (slot.square ? loadGeneralAvatar(id, false) : loadAvatarTalkHead(id)).then((frame) => {
            if (!frame || !same()) return;
            if (!slot.square) this._drawDisc(slot.g, slot.size / 2, false);
            slot.face.spriteFrame = frame;
        }).catch(() => undefined);
        void generalGenderOf(id).then((gender) => { if (same() && !slot.square) this._drawRing(slot.ring, slot.size / 2, gender); }).catch(() => undefined);
        return slot;
    }

    /** 學府圖示：圖載入成功才顯示圖；缺圖或還沒載入時顯示 miss 文字（沒給 miss 就留空） */
    private _icon(i: number, item: UxIcon): IconSlot {
        let slot = this._icons[i];
        if (!slot) {
            const node = this._child('Icon', this.node);
            const sprite = this._child('Img', node).addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            const miss = this._newLabel(this._child('Miss', node));
            slot = this._icons[i] = { node, sprite, opacity: node.addComponent(UIOpacity), miss, key: '', loaded: false };
        }
        slot.opacity.opacity = item.faded ? 110 : 255;
        slot.sprite.node.getComponent(UITransform)!.setContentSize(item.w, item.h);
        const text = item.miss;
        slot.miss.node.active = !!text && !slot.loaded;
        if (text) {
            this._sharpen(slot.miss.node, text.w, text.h);
            slot.miss.node.setPosition(text.x + text.w / 2 - item.x - item.w / 2, item.y + item.h / 2 - text.y - text.h / 2, 0);
            this._writeText(slot.miss, text);
        }
        const key = `${item.group}:${item.key}`;
        if (slot.key === key) return slot;
        slot.key = key;
        slot.loaded = false;
        slot.sprite.spriteFrame = null;
        slot.miss.node.active = !!text;
        void loadAcademyIcon(academyIconCandidates(item.group, item.key), (path) => services().resource.loadSpriteFrame(path).catch(() => null)).then((frame) => {
            if (!frame || !slot.node.isValid || slot.key !== key) return;
            slot.sprite.spriteFrame = frame;
            slot.loaded = true;
            slot.miss.node.active = false;
        }).catch(() => undefined);
        return slot;
    }

    private _drawDisc(g: Graphics, r: number, silhouette: boolean): void {
        g.clear();
        g.fillColor = hex(UX_HEAD.disc);
        g.circle(0, 0, r * 0.96);
        g.fill();
        if (!silhouette) return;
        g.fillColor = hex(UX_HEAD.silhouette);
        g.circle(0, r * 0.2, r * 0.36);
        g.fill();
        g.ellipse(0, -r * 0.48, r * 0.58, r * 0.34);
        g.fill();
    }

    private _drawRing(g: Graphics, r: number, gender: string | undefined): void {
        const c = avatarTalkFrameColor(gender);
        g.clear();
        g.strokeColor = new Color(c.r, c.g, c.b, 255);
        g.lineWidth = r * 0.09;
        g.circle(0, 0, r * 0.955);
        g.stroke();
    }

    private _image(i: number, item: UxImage): ImageSlot {
        const pool = item.framed ? this._framed : this._images;
        let slot = pool[i];
        if (!slot) {
            const node = this._child(item.framed ? 'Picture' : 'Backdrop', this.node);
            const view = this._child('View', node);
            const mask = item.framed ? view.addComponent(Mask) : null;
            if (mask) mask.type = Mask.Type.GRAPHICS_RECT;
            const bg = this._child('Bg', view).addComponent(Sprite);
            const hero = this._child('Hero', view).addComponent(Sprite);
            for (const sprite of [bg, hero]) sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            const edge = this._child('Edge', node).addComponent(Graphics);
            slot = pool[i] = { node, view, mask, bg, hero, edge, path: '', heroId: '', handle: null, rect: null, failed: false, miss: null };
        }
        slot.rect = item;
        slot.view.getComponent(UITransform)!.setContentSize(item.w, item.h);
        const shade = Math.round(255 * item.bright);
        slot.bg.color = new Color(shade, shade, shade, 255);
        slot.edge.clear();
        if (item.framed) {
            const lw = UX_FRAME.line * (this._frame!.portrait ? 0.5 : 1);
            slot.edge.strokeColor = hex(UX_FRAME.edge!);
            slot.edge.lineWidth = lw;
            slot.edge.rect(-item.w / 2, -item.h / 2, item.w, item.h);
            slot.edge.stroke();
        }
        if (slot.path !== item.path) this._loadBg(slot, item.path);
        else this._fitBg(slot);
        this._showMiss(slot);
        this._hero(slot, item);
        return slot;
    }

    private _loadBg(slot: ImageSlot, path: string): void {
        slot.bg.spriteFrame = null;
        slot.handle?.release();
        slot.handle = null;
        slot.path = path;
        slot.failed = false;
        if (!path) return;
        slot.handle = getBigImageCache().acquire(path, {
            onFull: (frame) => {
                if (!slot.node.isValid || slot.path !== path) return;
                slot.bg.spriteFrame = frame;
                this._fitBg(slot);
            },
            onError: () => {
                if (!slot.node.isValid || slot.path !== path) return;
                slot.failed = true;
                this._showMiss(slot);
            },
        });
    }

    /** 圖載入失敗時畫紙底與名字，不留空格；換成別張圖或載入成功就收起來 */
    private _showMiss(slot: ImageSlot): void {
        const item = slot.rect;
        const text = slot.failed ? item?.miss : undefined;
        if (!item || !text) {
            if (slot.miss) slot.miss.paper.node.active = false;
            return;
        }
        if (!slot.miss) {
            const node = this._child('Miss', slot.node);
            slot.miss = { paper: node.addComponent(Graphics), label: this._newLabel(this._child('Name', node)) };
        }
        const { paper, label } = slot.miss;
        paper.node.active = true;
        this._paint(paper, item.w, item.h, UX_BOX.paper);
        this._sharpen(label.node, text.w, text.h);
        label.node.setPosition(text.x + text.w / 2 - item.x - item.w / 2, item.y + item.h / 2 - text.y - text.h / 2, 0);
        this._writeText(label, text);
    }

    private _fitBg(slot: ImageSlot): void {
        const frame = slot.bg.spriteFrame;
        const rect = slot.rect;
        if (!frame || !rect) return;
        const size = frame.originalSize;
        const fit = uxCover({ x: 0, y: 0, w: rect.w, h: rect.h }, size.width, size.height);
        slot.bg.node.getComponent(UITransform)!.setContentSize(fit.w, fit.h);
    }

    private _hero(slot: ImageSlot, item: UxImage): void {
        const hero = item.portrait;
        const id = hero?.id ?? '';
        if (hero) this._placeHero(slot, item);
        if (slot.heroId === id) return;
        this._releaseHero(slot);
        slot.heroId = id;
        if (!id) return;
        void loadGeneralPortrait(id).then((frame) => {
            if (!slot.node.isValid || slot.heroId !== id || !frame) return;
            slot.hero.spriteFrame = frame;
            if (slot.rect) this._placeHero(slot, slot.rect);
        }).catch(() => undefined);
    }

    /** 立繪放進指定框：預設拉滿框；contain＝依圖片比例縮到放得進框、底邊對齊、水平置中（不變形） */
    private _placeHero(slot: ImageSlot, item: UxImage): void {
        const hero = item.portrait;
        if (!hero) return;
        let { w, h } = hero;
        let x = hero.x;
        let y = hero.y;
        const size = slot.hero.spriteFrame?.originalSize;
        if (hero.contain && size && size.width > 0 && size.height > 0) {
            const k = Math.min(hero.w / size.width, hero.h / size.height);
            w = size.width * k;
            h = size.height * k;
            x = hero.x + (hero.w - w) / 2;
            y = hero.y + hero.h - h;
        }
        slot.hero.node.getComponent(UITransform)!.setContentSize(w, h);
        slot.hero.node.setPosition(x + w / 2 - item.x - item.w / 2, item.y + item.h / 2 - y - h / 2, 0);
    }

    /**
     * 只把自己的 Sprite 指向空，不對立繪快取呼叫 releaseAsset：
     * loadGeneralPortrait 與大廳主將、立繪展示等共用同一個快取 key，沒有逐使用者的引用計數，
     * 這裡若釋放，會把別處仍掛著的 SpriteFrame 銷毀（PROG-2-12481，大廳主將貼圖變 null、主迴圈凍結）。
     * 快取交給 ResourceManager 既有的 LRU 管理。
     */
    private _releaseHero(slot: ImageSlot): void {
        slot.heroId = '';
        slot.hero.spriteFrame = null;
    }

    private _releaseImage(slot: ImageSlot): void {
        this._releaseHero(slot);
        slot.bg.spriteFrame = null;
        slot.handle?.release();
        slot.handle = null;
        slot.path = '';
        slot.failed = false;
    }

    private _button(i: number, item: UxButton): ButtonSlot {
        let slot = this._buttons[i];
        if (!slot) {
            const node = this._child(item.name, this.node);
            const g = node.addComponent(Graphics);
            const label = this._newLabel(this._child('Text', node));
            const sub = this._newLabel(this._child('Sub', node));
            for (const l of [label, sub]) { l.horizontalAlign = Label.HorizontalAlign.CENTER; l.verticalAlign = Label.VerticalAlign.CENTER; l.enableWrapText = false; }
            const created: ButtonSlot = { node, g, button: node.addComponent(Button), label, sub, action: '', disabled: false };
            node.on(Button.EventType.CLICK, () => { if (!created.disabled) this._onAction(created.action); });
            slot = this._buttons[i] = created;
        }
        const portrait = this._frame!.portrait;
        const look = UX_BUTTON[item.style];
        const text = item.disabled ? UX_DISABLED.text : look.text;
        slot.node.name = item.name;
        slot.action = item.action;
        slot.disabled = !!item.disabled;
        slot.button.interactable = !item.disabled;
        this._paint(slot.g, item.w, item.h, item.disabled ? UX_DISABLED : look);
        const size = item.size ?? (portrait ? 15 : 34);
        // 箭頭自己畫，不用特殊符號字元
        let shift = 0;
        if (item.icon) {
            const a = portrait ? 5 : 12;
            const side = item.icon === 'left' ? -1 : 1;
            const cx = item.label || item.style.startsWith('row') ? side * (item.w / 2 - (portrait ? 14 : 34)) : 0;
            shift = item.label ? -side * (portrait ? 7 : 16) : 0;
            slot.g.strokeColor = hex(text);
            slot.g.lineWidth = portrait ? 2.5 : 6;
            slot.g.moveTo(cx - side * a * 0.5, a);
            slot.g.lineTo(cx + side * a * 0.5, 0);
            slot.g.lineTo(cx - side * a * 0.5, -a);
            slot.g.stroke();
        }
        const subSize = item.subSize ?? (portrait ? 13 : 29);
        const lift = item.sub ? subSize * 0.65 : 0;
        const inner = item.w - (portrait ? 12 : 28) - Math.abs(shift) * 2;
        this._buttonLabel(slot.label, item.label ?? '', size, text, inner, shift, lift, true);
        this._buttonLabel(slot.sub, item.sub ?? '', subSize, item.disabled ? text : look.sub, inner, shift, -size * 0.65, false);
        return slot;
    }

    private _buttonLabel(label: Label, text: string, size: number, color: string, w: number, x: number, y: number, bold: boolean): void {
        const k = this._raster();
        label.node.active = text !== '';
        label.string = text;
        label.fontSize = size * k;
        label.lineHeight = Math.round(size * 1.25 * k);
        label.isBold = bold;
        label.color = hex(color);
        this._sharpen(label.node, Math.max(1, w), Math.round(size * 1.35));
        label.node.setPosition(x, y, 0);
    }
}
