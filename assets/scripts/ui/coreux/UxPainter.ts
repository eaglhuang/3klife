// @spec-source → 季報信箱與日報新畫面（PROG-2-12399）
/**
 * UxPainter — 把 UxDraw 的畫面清單畫成節點。節點依種類各自重複使用，換頁、換信只改內容不重建；
 * 圖片只載正在看的，換掉或 clear() 時先清掉 Sprite 再還給快取。
 *
 * Unity 對照：一個帶物件池的 View，SetItems() 後把用不到的 GameObject 設 inactive。
 */
import { Button, Color, Graphics, Label, Mask, Node, Sprite, SpriteFrame, UIOpacity, UITransform } from 'cc';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import type { BigImageHandle } from '../../core/bigimage/BigImageCache';
import { services } from '../../core/managers/ServiceLoader';
import { avatarTalkFrameColor } from '../../core/systems/AvatarTalkHead';
import { portraitCandidates } from '../../core/systems/GeneralArtPaths';
import { generalGenderOf, loadAvatarTalkHead, loadGeneralPortrait } from '../core/GeneralAvatarLoader';
import { uxCover, UX_LINE, type UxBox, type UxButton, type UxFrame, type UxHead, type UxImage, type UxItem, type UxText } from './UxDraw';
import { UX_BOX, UX_BUTTON, UX_DISABLED, UX_FRAME, UX_HEAD, UX_TEXT, type UxPaint } from './UxStyle';

const hex = (value: string): Color => new Color().fromHEX(value);

interface Slot { node: Node }
interface BoxSlot extends Slot { g: Graphics }
interface TextSlot extends Slot { label: Label }
interface HeadSlot extends Slot { g: Graphics; face: Sprite; ring: Graphics; opacity: UIOpacity; id: string | null; size: number; label: Label; text: string }
interface ImageSlot extends Slot { view: Node; mask: Mask | null; bg: Sprite; hero: Sprite; edge: Graphics; path: string; heroId: string; handle: BigImageHandle<SpriteFrame> | null; rect: UxImage | null; failed: boolean; miss: { paper: Graphics; label: Label } | null }
interface ButtonSlot extends Slot { g: Graphics; button: Button; label: Label; sub: Label; action: string; disabled: boolean }

export class UxPainter {
    public readonly node: Node;
    private readonly _boxes: BoxSlot[] = [];
    private readonly _texts: TextSlot[] = [];
    private readonly _heads: HeadSlot[] = [];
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
        const used = { box: 0, text: 0, head: 0, image: 0, framed: 0, button: 0 };
        items.forEach((item, order) => {
            let slot: Slot;
            switch (item.k) {
                case 'box': slot = this._box(used.box++, item); break;
                case 'text': slot = this._text(used.text++, item); break;
                case 'head': slot = this._head(used.head++, item); break;
                case 'image': slot = this._image(item.framed ? used.framed++ : used.image++, item); break;
                case 'button': slot = this._button(used.button++, item); break;
            }
            slot.node.active = true;
            this._place(slot.node, item.x, item.y, item.w, item.h);
            slot.node.setSiblingIndex(order);
        });
        this._hide(this._boxes, used.box);
        this._hide(this._texts, used.text);
        this._hide(this._heads, used.head);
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
        label.enableWrapText = !!item.wrap;
        label.fontSize = item.size;
        label.lineHeight = Math.round(item.size * (item.wrap ? UX_LINE : 1.25));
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
            const label = this._newLabel(this._child('Label', node));
            label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.verticalAlign = Label.VerticalAlign.CENTER;
            label.enableWrapText = false;
            slot = this._heads[i] = { node, g, face, ring, opacity: node.addComponent(UIOpacity), id: null, size: 0, label, text: '' };
        }
        slot.opacity.opacity = item.faded ? 150 : 255;
        const text = item.label ?? '';
        if (slot.id === item.id && slot.size === item.w && slot.text === text) return slot;
        slot.id = item.id;
        slot.size = item.w;
        slot.text = text;
        const r = item.w / 2;
        slot.face.spriteFrame = null;
        slot.face.node.getComponent(UITransform)!.setContentSize(item.w * 0.9, item.w * 0.9);
        this._drawRing(slot.ring, r, undefined);
        const id = item.id;
        if (!id) { this._drawDisc(slot.g, r, false); this._headLabel(slot, item.w, text); return slot; }
        // 載入中先畫剪影、不寫字；拿到 Q 頭圖才換成圖，拿不到就改畫 label 字
        this._drawDisc(slot.g, r, true);
        this._headLabel(slot, item.w, '');
        const same = (): boolean => slot.node.isValid && slot.id === id && slot.size === item.w;
        void loadAvatarTalkHead(id).then((frame) => {
            if (!same()) return;
            this._drawDisc(slot.g, slot.size / 2, false);
            if (frame) { slot.face.spriteFrame = frame; return; }
            this._headLabel(slot, slot.size, slot.text);
        }).catch(() => { if (same()) { this._drawDisc(slot.g, slot.size / 2, false); this._headLabel(slot, slot.size, slot.text); } });
        void generalGenderOf(id).then((gender) => { if (same()) this._drawRing(slot.ring, slot.size / 2, gender); }).catch(() => undefined);
        return slot;
    }

    private _headLabel(slot: HeadSlot, size: number, text: string): void {
        slot.label.node.active = text !== '';
        slot.label.string = text;
        slot.label.fontSize = Math.round(size * 0.5);
        slot.label.lineHeight = Math.round(size * 0.6);
        slot.label.isBold = true;
        slot.label.color = hex(UX_TEXT.cream);
        slot.label.node.getComponent(UITransform)!.setContentSize(size, size);
        slot.label.node.setPosition(0, 0, 0);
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
        label.node.getComponent(UITransform)!.setContentSize(text.w, text.h);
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
        if (hero) {
            slot.hero.node.getComponent(UITransform)!.setContentSize(hero.w, hero.h);
            slot.hero.node.setPosition(hero.x + hero.w / 2 - item.x - item.w / 2, item.y + item.h / 2 - hero.y - hero.h / 2, 0);
        }
        if (slot.heroId === id) return;
        this._releaseHero(slot);
        slot.heroId = id;
        if (!id) return;
        void loadGeneralPortrait(id).then((frame) => {
            if (!frame) return;
            if (slot.node.isValid && slot.heroId === id) { slot.hero.spriteFrame = frame; return; }
            this._dropPortrait(id);
        }).catch(() => undefined);
    }

    private _releaseHero(slot: ImageSlot): void {
        const old = slot.heroId;
        slot.heroId = '';
        const shown = !!slot.hero.spriteFrame;
        slot.hero.spriteFrame = null;
        if (old && shown) this._dropPortrait(old);
    }

    /** 立繪一張約 6MB，不留在共用快取；別的畫面正在用的話有它自己的引用，不會被收走 */
    private _dropPortrait(id: string): void {
        for (const path of portraitCandidates(id)) services().resource.releaseAsset(path);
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
            const side = item.icon === 'left' ? -1 : 1;
            // 只有箭頭的按鈕（換頁鈕）箭頭依按鈕大小畫；有字的按鈕維持原尺寸
            const a = item.label ? (portrait ? 5 : 12) : Math.round(Math.min(item.w, item.h) * 0.22);
            const cx = item.label || item.style.startsWith('row') ? side * (item.w / 2 - (portrait ? 14 : 34)) : 0;
            shift = item.label ? -side * (portrait ? 7 : 16) : 0;
            // 實心三角形，不靠描邊；描邊在按鈕底色之後畫，橫屏容易被蓋掉或看不出來
            slot.g.fillColor = hex(text);
            slot.g.moveTo(cx - side * a * 0.4, a);
            slot.g.lineTo(cx + side * a * 0.4, 0);
            slot.g.lineTo(cx - side * a * 0.4, -a);
            slot.g.close();
            slot.g.fill();
        }
        const subSize = portrait ? 13 : 29;
        const lift = item.sub ? subSize * 0.65 : 0;
        const inner = item.w - (portrait ? 12 : 28) - Math.abs(shift) * 2;
        this._buttonLabel(slot.label, item.label ?? '', size, text, inner, shift, lift, true);
        this._buttonLabel(slot.sub, item.sub ?? '', subSize, item.disabled ? text : look.sub, inner, shift, -size * 0.65, false);
        return slot;
    }

    private _buttonLabel(label: Label, text: string, size: number, color: string, w: number, x: number, y: number, bold: boolean): void {
        label.node.active = text !== '';
        label.string = text;
        label.fontSize = size;
        label.lineHeight = Math.round(size * 1.25);
        label.isBold = bold;
        label.color = hex(color);
        label.node.getComponent(UITransform)!.setContentSize(Math.max(1, w), Math.round(size * 1.35));
        label.node.setPosition(x, y, 0);
    }
}
