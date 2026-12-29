// @spec-source → 季報信箱與日報新畫面（PROG-2-12399）
/**
 * UxPainter — 把 UxDraw 的畫面清單畫成節點。節點依種類各自重複使用，換頁、換信只改內容不重建；
 * 圖片只載正在看的，換掉或 clear() 時只清掉自己的 Sprite，不釋放共用快取的立繪。
 *
 * Unity 對照：一個帶物件池的 View，SetItems() 後把用不到的 GameObject 設 inactive。
 */
import { STUDENT_RIM_OFFSETS, STUDENT_RIM_RGB, STUDENT_SHADOW_RGB } from './AcademyMobileArt';
import { Button, Color, Font, Graphics, Label, Mask, Node, Rect, resources, Size, Sprite, SpriteFrame, UIOpacity, UITransform } from 'cc';
import { getBigImageCache } from '../../core/bigimage/BigImageLoaderCc';
import type { BigImageHandle } from '../../core/bigimage/BigImageCache';
import { services } from '../../core/managers/ServiceLoader';
import { avatarTalkFrameColor } from '../../core/systems/AvatarTalkHead';
import type { BondRingTier } from '../../core/systems/nurture/AcademyBondRing';
import { MaterialPlate } from '../components/MaterialPlate';
import { currentScreenCssScale } from '../core/ReadableText';
import { paintBondRing } from '../core/AcademyStageNodes';
import { academyIconCandidates, loadAcademyIcon } from '../core/AcademyIconMap';
import type { Lease, ResourceScope } from '../../core/systems/ResourceScope';
import { faceCropOf } from '../life/LifeActorHead';
import { generalGenderOf, generalHeadArtPaths, borrowAvatarTalkHead, borrowGeneralAvatar, borrowGeneralChibi, borrowGeneralPortrait } from '../core/GeneralAvatarLoader';
import { borrowInto, dropBorrow } from '../core/AvatarBorrows';
import { uxButtonInnerW, uxContain, uxCover, uxImageStem, uxMarkSize, uxTextRaster, uxLineCount, uxTextWidth, UX_LINE, type UxBox, type UxButton, type UxButtonMark, type UxDot, type UxFrame, type UxHead, type UxIcon, type UxImage, type UxItem, type UxShape, type UxText } from './UxDraw';
import { UX_BOX, UX_BUTTON, UX_DISABLED, UX_FRAME, UX_HEAD, UX_TEXT, type UxPaint } from './UxStyle';
import { GeneralArtView } from '../components/GeneralArtView';
import { storyBustCrop, storyBustPlace, storyHeadCropAdjust, type StoryHeadArtKind } from './FigureStoryLayout';

const hex = (value: string): Color => new Color().fromHEX(value);

interface Slot { node: Node }
interface BoxSlot extends Slot { g: Graphics }
interface TextSlot extends Slot { label: Label }
/** bust＝說話的人大頭用半身像：bustView 是遮罩方框，bustImg 放整張半身像（裁頭肩靠位移與放大）；handle 由 BigImageCache 持有；gen 讓晚到的回呼作廢 */
interface HeadSlot extends Slot { g: Graphics; face: Sprite; ring: Graphics; bond: Graphics; hide: boolean; bondTier: BondRingTier; opacity: UIOpacity; id: string | null; size: number; square: boolean; bust: boolean; gen: number; bustView: Node; bustImg: Sprite; bustHandle: BigImageHandle<SpriteFrame> | null; shared: boolean; art: GeneralArtView | null }
interface ImageSlot extends Slot { view: Node; mask: Mask | null; bg: Sprite; hero: Sprite; edge: Graphics; rims: Sprite[]; path: string; want: string; heroId: string; handle: BigImageHandle<SpriteFrame> | null; rect: UxImage | null; failed: boolean; miss: { paper: Graphics; label: Label } | null; tapOn: boolean; tap: () => void; down: () => void; up: () => void }
interface IconSlot extends Slot { sprite: Sprite; opacity: UIOpacity; miss: Label; key: string; loaded: boolean; lease: Lease<SpriteFrame> | null }
interface ButtonSlot extends Slot { g: Graphics; button: Button; label: Label; sub: Label; action: string; disabled: boolean; sink: string }

export class UxPainter {
    public readonly node: Node;
    private readonly _boxes: BoxSlot[] = [];
    /** 套材質的底框另放一池（理由同 _plates） */
    private readonly _plateBoxes: BoxSlot[] = [];
    private readonly _dots: BoxSlot[] = [];
    private readonly _shapes: BoxSlot[] = [];
    private readonly _texts: TextSlot[] = [];
    private readonly _heads: HeadSlot[] = [];
    private readonly _icons: IconSlot[] = [];
    /** 學府圖示的借用範圍；每個圖示槽自己持有 lease，換圖或 clear() 時歸還 */
    private _iconRes: ResourceScope | null = null;
    /** 滿版底圖與加框圖分開放，底圖不需要遮罩 */
    private readonly _images: ImageSlot[] = [];
    private readonly _framed: ImageSlot[] = [];
    private readonly _round: ImageSlot[] = [];
    private readonly _buttons: ButtonSlot[] = [];
    /** 套材質的按鈕另放一池：材質會關掉節點原本的畫法，不能和一般按鈕混用節點 */
    private readonly _plates: ButtonSlot[] = [];
    private _frame: UxFrame | null = null;
    /** 按壓群組 → 這次畫面上同組節點的原位置 */
    private _sinks = new Map<string, { node: Node; x: number; y: number; hide: boolean }[]>();

    constructor(parent: Node, private readonly _onAction: (action: string) => void) {
        this.node = this._child('UxPainter', parent);
    }

    /** 畫出整份清單；用不到的舊節點會藏起來並還掉圖片 */
    public render(frame: UxFrame, items: readonly UxItem[]): void {
        this._frame = frame;
        this.node.setScale(frame.scale, frame.scale, 1);
        this.node.getComponent(UITransform)!.setContentSize(frame.w, frame.h);
        this._sinks.clear();
        const used = { box: 0, text: 0, head: 0, image: 0, framed: 0, round: 0, button: 0, plate: 0, plateBox: 0, dot: 0, icon: 0, shape: 0 };
        items.forEach((item, order) => {
            let slot: Slot;
            switch (item.k) {
                case 'box': slot = item.material ? this._box(used.plateBox++, item, this._plateBoxes) : this._box(used.box++, item, this._boxes); break;
                case 'dot': slot = this._dot(used.dot++, item); break;
                case 'shape': slot = this._pathShape(used.shape++, item); break;
                case 'text': slot = this._text(used.text++, item); break;
                case 'head': slot = this._head(used.head++, item); break;
                case 'icon': slot = this._icon(used.icon++, item); break;
                case 'image': slot = this._image(item.framed ? used.framed++ : item.round ? used.round++ : used.image++, item); break;
                case 'button': slot = item.material ? this._button(used.plate++, item, this._plates) : this._button(used.button++, item, this._buttons); break;
            }
            slot.node.active = true;
            this._place(slot.node, item.x, item.y, item.w, item.h);
            if (item.k === 'text') this._sharpen(slot.node, item.w, item.h);
            if (item.sink) {
                const group = this._sinks.get(item.sink) ?? [];
                group.push({ node: slot.node, x: item.x + item.w / 2 - frame.w / 2, y: frame.h / 2 - item.y - item.h / 2, hide: !!item.sinkHide });
                this._sinks.set(item.sink, group);
            }
            slot.node.setSiblingIndex(order);
        });
        this._hide(this._boxes, used.box);
        this._hide(this._plateBoxes, used.plateBox);
        this._hide(this._dots, used.dot);
        this._hide(this._shapes, used.shape);
        this._hide(this._texts, used.text);
        this._hide(this._heads, used.head);
        this._heads.slice(used.head).forEach((slot) => this._dropHead(slot));
        this._hide(this._icons, used.icon);
        this._icons.slice(used.icon).forEach((slot) => this._dropIcon(slot));
        this._hide(this._buttons, used.button);
        this._hide(this._plates, used.plate);
        for (const [pool, n] of [[this._images, used.image], [this._framed, used.framed], [this._round, used.round]] as const) {
            this._hide(pool, n);
            pool.slice(n).forEach((slot) => this._releaseImage(slot));
        }
    }

    /** 關掉畫面時呼叫：大圖與立繪都還回去，節點留著下次用 */
    public clear(): void {
        for (const slot of [...this._images, ...this._framed, ...this._round]) this._releaseImage(slot);
        for (const slot of this._heads) this._dropHead(slot);
        for (const slot of this._icons) this._dropIcon(slot);
        // 圖示範圍整個還掉；之後再 render 會懶建新的
        this._iconRes?.dispose();
        this._iconRes = null;
    }

    /** 按住（on）時整組下沉 3、影子藏起；放開還原 */
    private _sink(group: string, on: boolean): void {
        for (const part of this._sinks.get(group) ?? []) {
            part.node.setPosition(part.x, part.y - (on ? 3 : 0), 0);
            if (part.hide) part.node.active = !on;
        }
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
    private _raster(w: number, h: number): number {
        return uxTextRaster(this._frame?.scale ?? 1, w, h);
    }

    /** 文字節點：內容框放大成 w×k、h×k，節點縮 1/k；位置仍用邏輯座標 */
    private _sharpen(node: Node, w: number, h: number): void {
        const k = this._raster(w, h);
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

    /** 向量圖示：折線座標（0～1、y 向下）換到節點中心原點、y 向上 */
    private _pathShape(i: number, item: UxShape): BoxSlot {
        const slot = this._shapes[i] ??= this._newGraphics('Shape');
        const { g } = slot;
        g.clear();
        if (item.stroke) {
            g.strokeColor = hex(item.color);
            g.lineWidth = item.stroke;
            if (Graphics.LineCap) { g.lineCap = Graphics.LineCap.ROUND; g.lineJoin = Graphics.LineJoin.ROUND; }
        } else g.fillColor = hex(item.color);
        for (const path of item.paths) {
            for (let j = 0; j + 1 < path.length; j += 2) {
                const x = (path[j] - 0.5) * item.w;
                const y = (0.5 - path[j + 1]) * item.h;
                if (j === 0) g.moveTo(x, y); else g.lineTo(x, y);
            }
            if (!item.stroke) g.close();
        }
        if (item.stroke) g.stroke(); else g.fill();
        return slot;
    }

    private _box(i: number, item: UxBox, pool: BoxSlot[]): BoxSlot {
        const slot = pool[i] ??= this._newGraphics('Box');
        if (item.material) {
            this._paint(slot.g, item.w, item.h, item.paint ?? UX_BOX[item.style]);
            // 畫面單位已經照 frame.scale 放回設計座標，九宮格的角寬要算進這層倍率
            MaterialPlate.attach(slot.node, { kind: item.material, material: 'porcelain', cssScale: currentScreenCssScale() * this._frame!.scale });
            return slot;
        }
        if (item.slant || item.tail) { this._shape(slot.g, item); return slot; }
        if (item.style !== 'header') { this._paint(slot.g, item.w, item.h, item.paint ?? UX_BOX[item.style]); return slot; }
        // 標題列只有下緣一條金線
        const { fill, edge, line } = item.paint ?? UX_BOX.header;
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

    /** 斜切色帶（右緣下短上長）與右側帶尖角的圓角對話框 */
    private _shape(g: Graphics, item: UxBox): void {
        const paint: UxPaint = item.paint ?? UX_BOX[item.style];
        const k = this._frame!.portrait ? 0.5 : 1;
        const hw = item.w / 2;
        const hh = item.h / 2;
        if (item.tail) this._paint(g, item.w, item.h, paint);
        else g.clear();
        g.fillColor = hex(paint.fill);
        g.lineWidth = paint.line * k;
        if (paint.edge) g.strokeColor = hex(paint.edge);
        if (item.tail) {
            // 尖角：填色蓋掉那一段框線，只描尖角的兩個斜邊
            const x = hw - paint.line * k;
            g.moveTo(x, -item.tail * 0.8);
            g.lineTo(hw + item.tail, 0);
            g.lineTo(x, item.tail * 0.8);
            g.close();
            g.fill();
            g.moveTo(x, -item.tail * 0.8);
            g.lineTo(hw + item.tail, 0);
            g.lineTo(x, item.tail * 0.8);
        } else {
            g.moveTo(-hw, -hh);
            g.lineTo(hw - (item.slant ?? 0), -hh);
            g.lineTo(hw, hh);
            g.lineTo(-hw, hh);
            g.close();
            g.fill();
        }
        if (paint.edge && paint.line > 0) g.stroke();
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
        const k = this._raster(item.w, item.h);
        label.enableWrapText = !!item.wrap;
        label.fontSize = item.size * k;
        label.lineHeight = Math.round(item.size * (item.wrap ? UX_LINE : 1.25) * k);
        label.isBold = !!item.bold;
        label.color = hex(item.tint ?? UX_TEXT[item.color]);
        // 節點重複使用：描邊每次都要重設
        label.enableOutline = !!item.outline;
        if (item.outline) { label.outlineColor = hex(item.outline); label.outlineWidth = 3 * k; }
        label.horizontalAlign = item.align === 'center' ? Label.HorizontalAlign.CENTER : item.align === 'right' ? Label.HorizontalAlign.RIGHT : Label.HorizontalAlign.LEFT;
        label.verticalAlign = item.valign === 'top' ? Label.VerticalAlign.TOP : Label.VerticalAlign.CENTER;
        label.string = item.text;
        this._useFont(label, item.font);
    }

    private readonly _fonts = new WeakMap<Label, string>();

    /** 指定字型的文字：載到前先用系統字；節點重複使用時換回系統字 */
    private _useFont(label: Label, path?: string): void {
        if (this._fonts.get(label) === path) return;
        label.font = null;
        if (!path) { this._fonts.delete(label); return; }
        this._fonts.set(label, path);
        resources.load(path, Font, (err, font) => {
            if (err || !label.node.isValid || this._fonts.get(label) !== path) return;
            label.font = font;
        });
    }

    private _head(i: number, item: UxHead): HeadSlot {
        let slot = this._heads[i];
        if (!slot) {
            const node = this._child('Head', this.node);
            const g = node.addComponent(Graphics);
            const face = this._child('Face', node).addComponent(Sprite);
            face.sizeMode = Sprite.SizeMode.CUSTOM;
            const bustView = this._child('Bust', node);
            const bustMask = bustView.addComponent(Mask);
            bustMask.type = Mask.Type.GRAPHICS_RECT;
            const bustImg = this._child('BustImg', bustView).addComponent(Sprite);
            bustImg.sizeMode = Sprite.SizeMode.CUSTOM;
            // 不去邊：版面用整張圖的 originalSize 算裁切，trim 會把內容拉滿 contentSize 而變形、偏移
            bustImg.trim = false;
            bustView.active = false;
            const ring = this._child('Ring', node).addComponent(Graphics);
            const bond = this._child('BondRing', node).addComponent(Graphics);
            slot = this._heads[i] = { node, g, face, ring, bond, hide: false, bondTier: 'none', opacity: node.addComponent(UIOpacity), id: null, size: 0, square: false, bust: false, gen: 0, bustView, bustImg, bustHandle: null, shared: false, art: null };
        }
        slot.opacity.opacity = item.faded ? 150 : 255;
        const tier: BondRingTier = item.bond ?? 'none';
        const bust = !!item.bust && !!item.square;
        const hide = !!item.hideIfMissing;
        if (slot.id === item.id && slot.size === item.w && slot.bondTier === tier && slot.square === !!item.square && slot.bust === bust && slot.hide === hide && slot.shared === !!item.shared) return slot;
        // 換人、換大小、換圖種：先讓半身像節點放手再還圖；同時作廢舊人的晚到回呼
        this._releaseBust(slot);
        slot.id = item.id;
        slot.size = item.w;
        slot.square = !!item.square;
        slot.bust = bust;
        slot.hide = hide;
        slot.shared = !!item.shared;
        this._clearArt(slot);
        const r = item.w / 2;
        slot.face.spriteFrame = null;
        dropBorrow(slot.face.node);
        slot.face.node.getComponent(UITransform)!.setContentSize(item.w * 0.9, item.w * 0.9);
        if (hide) { slot.g.clear(); slot.ring.clear(); }
        else { this._drawDisc(slot.g, r, true); this._drawRing(slot.ring, r, undefined); }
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
        if (slot.shared) {
            this._showArt(slot, id, item.w * 0.9);
            return slot;
        }
        const gen = slot.gen;
        const same = (): boolean => slot.node.isValid && slot.gen === gen;
        const ring = (): void => { void generalGenderOf(id).then((gender) => { if (same() && !slot.square) this._drawRing(slot.ring, slot.size / 2, gender); }).catch(() => undefined); };
        const showAvatar = (): void => {
            void borrowInto(slot.face.node, () => (slot.square ? borrowGeneralAvatar(id, false) : borrowAvatarTalkHead(id))).then((frame) => {
                if (!same()) return;
                if (!frame) { if (!slot.hide) this._loadChibiFace(slot, id, same); return; }
                if (!slot.square) this._drawDisc(slot.g, slot.size / 2, false);
                slot.face.spriteFrame = frame;
                if (slot.hide) ring();
            }).catch(() => undefined);
        };
        if (bust) this._loadBust(slot, id, same, showAvatar);
        else showAvatar();
        if (!hide) ring();
        return slot;
    }

    /** 沒有頭像圖的人：裁自己全身圖的臉（不借別人的圖）；另做一張 SpriteFrame，不動共用快取那張 */
    private _loadChibiFace(slot: HeadSlot, id: string, same: () => boolean): void {
        let path = '';
        void borrowInto(slot.face.node, async () => {
            const chibi = await borrowGeneralChibi(id);
            path = chibi?.path ?? '';
            return chibi;
        }).then((full) => {
            if (!full || !same()) return;
            const whole = full.rect;
            const c = faceCropOf(path, whole.width, whole.height);
            if (!c) return;
            const face = new SpriteFrame();
            face.packable = false;
            face.texture = full.texture;
            face.rect = new Rect(whole.x + c.x, whole.y + c.y, c.size, c.size);
            face.originalSize = new Size(c.size, c.size);
            if (!slot.square) this._drawDisc(slot.g, slot.size / 2, false);
            slot.face.spriteFrame = face;
        }).catch(() => undefined);
    }

    /**
     * 劇情大頭：半身像 → 立繪（依序試）都經 BigImageCache 持有（與背景大圖同一套引用計數與預算）；全部沒有或載入失敗才退回頭像。
     * 失敗的那張先還圖（_freeBust），下一張用微任務開，避免同步失敗時把剛拿到的 handle 蓋掉；換人後晚到的圖不套用。
     */
    private _loadBust(slot: HeadSlot, id: string, same: () => boolean, fallback: () => void): void {
        void generalHeadArtPaths(id).then((paths) => this._tryBust(slot, paths, 0, same, fallback)).catch(() => { if (same()) fallback(); });
    }

    private _tryBust(slot: HeadSlot, paths: ReadonlyArray<{ path: string; kind: StoryHeadArtKind }>, i: number, same: () => boolean, fallback: () => void): void {
        if (!same()) return;
        if (i >= paths.length) { fallback(); return; }
        const { path, kind } = paths[i];
        slot.bustHandle = getBigImageCache().acquire(path, {
            onFull: (frame) => {
                if (same()) this._showBust(slot, frame, path, kind);
            },
            onError: () => {
                void Promise.resolve().then(() => {
                    if (!same()) return;
                    this._freeBust(slot);
                    this._tryBust(slot, paths, i + 1, same, fallback);
                });
            },
        });
    }

    /** 半身像裁頭肩放進大頭方框（邊長 = 框內側 94%，外圈金框露出）；不變形。 */
    private _showBust(slot: HeadSlot, frame: SpriteFrame, path: string, kind: StoryHeadArtKind): void {
        const view = slot.size * 0.94;
        const size = frame.originalSize;
        const crop = storyBustCrop(size.width, size.height, kind, storyHeadCropAdjust(path));
        const place = storyBustPlace(size.width, size.height, crop, view);
        slot.face.spriteFrame = null;
        slot.bustView.getComponent(UITransform)!.setContentSize(view, view);
        slot.bustImg.node.getComponent(UITransform)!.setContentSize(place.w, place.h);
        slot.bustImg.node.setPosition(place.dx, place.dy, 0);
        slot.bustImg.spriteFrame = frame;
        slot.bustView.active = true;
    }

    /** 放掉半身像：先把 Sprite 指空（節點放手），再 release 還給快取；gen 一併作廢晚到的回呼。 */
    private _releaseBust(slot: HeadSlot): void {
        slot.gen++;
        this._freeBust(slot);
    }

    /** 只還圖、不動 gen（載圖失敗退回頭像時用，頭像回呼仍要有效）。 */
    private _freeBust(slot: HeadSlot): void {
        slot.bustView.active = false;
        slot.bustImg.spriteFrame = null;
        slot.bustHandle?.release();
        slot.bustHandle = null;
    }

    /** 這個大頭不再顯示（隱藏或 clear）：放掉半身像，並清 id 讓之後重用時會重新載圖。 */
    /** 共用讀取器畫頭像：缺圖時它自己顯示剪影＋名字，圖的借還也由它管 */
    private _showArt(slot: HeadSlot, id: string, size: number): void {
        if (!slot.art) {
            const holder = this._child('Art', slot.node);
            holder.getComponent(UITransform)!.setContentSize(size, size);
            slot.art = holder.addComponent(GeneralArtView);
        }
        slot.art.node.getComponent(UITransform)!.setContentSize(size, size);
        slot.art.node.active = true;
        void slot.art.show(id, 'avatar').catch(() => undefined);
    }

    private _clearArt(slot: HeadSlot): void {
        if (!slot.art) return;
        slot.art.clear();
        slot.art.node.active = false;
    }

    private _dropHead(slot: HeadSlot): void {
        this._releaseBust(slot);
        this._clearArt(slot);
        slot.id = null;
        slot.face.spriteFrame = null;
        dropBorrow(slot.face.node);
    }

    /** 學府圖示：圖載入成功才顯示圖；缺圖或還沒載入時顯示 miss 文字（沒給 miss 就留空） */
    private _icon(i: number, item: UxIcon): IconSlot {
        let slot = this._icons[i];
        if (!slot) {
            const node = this._child('Icon', this.node);
            const sprite = this._child('Img', node).addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            const miss = this._newLabel(this._child('Miss', node));
            slot = this._icons[i] = { node, sprite, opacity: node.addComponent(UIOpacity), miss, key: '', loaded: false, lease: null };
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
        this._dropIcon(slot);
        slot.key = key;
        slot.miss.node.active = !!text;
        const res = this._iconScope();
        void loadAcademyIcon(academyIconCandidates(item.group, item.key), (path) => res.load<SpriteFrame>(path, 'sprite').catch(() => null)).then((lease) => {
            // 晚到的圖：節點已銷毀、或已換成別的圖／已 clear()，就把這次借的還掉，不寫入
            if (!lease) return;
            if (slot.node.isValid === false || slot.key !== key) { lease.release(); return; }
            slot.lease?.release();
            slot.lease = lease;
            slot.sprite.spriteFrame = lease.asset;
            slot.loaded = true;
            slot.miss.node.active = false;
        }).catch(() => undefined);
        return slot;
    }

    private _iconScope(): ResourceScope {
        if (!this._iconRes || this._iconRes.disposed) this._iconRes = services().resource.scope('UxPainterIcon');
        return this._iconRes;
    }

    /** 先拿掉畫面上的引用，再還借用；key 清空後晚到的載入會被作廢 */
    private _dropIcon(slot: IconSlot): void {
        slot.key = '';
        slot.loaded = false;
        slot.sprite.spriteFrame = null;
        slot.lease?.release();
        slot.lease = null;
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
        const pool = item.framed ? this._framed : item.round ? this._round : this._images;
        let slot = pool[i];
        if (!slot) {
            const node = this._child(item.framed ? 'Picture' : 'Backdrop', this.node);
            const view = this._child('View', node);
            const mask = item.framed || item.round ? view.addComponent(Mask) : null;
            if (mask) mask.type = item.round ? Mask.Type.GRAPHICS_ELLIPSE : Mask.Type.GRAPHICS_RECT;
            const bg = this._child('Bg', view).addComponent(Sprite);
            const hero = this._child('Hero', view).addComponent(Sprite);
            for (const sprite of [bg, hero]) sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            const edge = this._child('Edge', node).addComponent(Graphics);
            slot = pool[i] = { node, view, mask, bg, hero, edge, rims: [], path: '', want: '', heroId: '', handle: null, rect: null, failed: false, miss: null, tapOn: false, tap: () => { slot.node.setScale(1, 1, 1); const a = slot?.rect?.action; if (a) this._onAction(a); }, down: () => { if (slot.rect?.action) slot.node.setScale(0.94, 0.94, 1); }, up: () => slot.node.setScale(1, 1, 1) };
        }
        slot.rect = item;
        this._setImageTap(slot, !!item.action);
        slot.view.getComponent(UITransform)!.setContentSize(item.w, item.h);
        const shade = Math.round(255 * item.bright);
        const tone = item.tint ? hex(item.tint) : new Color(255, 255, 255, 255);
        slot.bg.color = new Color(Math.round(tone.r * shade / 255), Math.round(tone.g * shade / 255), Math.round(tone.b * shade / 255), Math.round(255 * (item.alpha ?? 1)));
        slot.node.angle = item.angle ?? 0;
        slot.edge.clear();
        if (item.framed) {
            const lw = UX_FRAME.line * (this._frame!.portrait ? 0.5 : 1);
            slot.edge.strokeColor = hex(UX_FRAME.edge!);
            slot.edge.lineWidth = lw;
            slot.edge.rect(-item.w / 2, -item.h / 2, item.w, item.h);
            slot.edge.stroke();
        }
        if (slot.want !== item.path) { slot.want = item.path; this._loadBg(slot, item.path, item.alts ?? []); }
        else this._fitBg(slot);
        this._showMiss(slot);
        this._showShadow(slot);
        this._hero(slot, item);
        return slot;
    }

    /** 只有 action 有值的圖才掛觸控監聽（沒有 action 的圖不攔觸控，底下的按鈕照常按得到）；slot 重用、action 沒了就移除 */
    private _setImageTap(slot: ImageSlot, on: boolean): void {
        if (on && !slot.tapOn) { slot.view.on(Node.EventType.TOUCH_START, slot.down); slot.view.on(Node.EventType.TOUCH_END, slot.tap); slot.view.on(Node.EventType.TOUCH_CANCEL, slot.up); slot.tapOn = true; }
        else if (!on && slot.tapOn) { slot.view.off(Node.EventType.TOUCH_START, slot.down); slot.view.off(Node.EventType.TOUCH_END, slot.tap); slot.view.off(Node.EventType.TOUCH_CANCEL, slot.up); slot.tapOn = false; slot.node.setScale(1, 1, 1); }
    }

    private _loadBg(slot: ImageSlot, path: string, alts: readonly string[] = []): void {
        slot.bg.spriteFrame = null;
        for (const rim of slot.rims) { rim.spriteFrame = null; rim.node.active = false; }
        slot.handle?.release();
        slot.handle = null;
        slot.path = path;
        slot.failed = false;
        if (!path) return;
        slot.handle = getBigImageCache().acquire(uxImageStem(path), {
            onFull: (frame) => {
                if (!slot.node.isValid || slot.path !== path) return;
                slot.bg.spriteFrame = frame;
                this._fitBg(slot);
                this._showShadow(slot);
            },
            onError: () => {
                if (!slot.node.isValid || slot.path !== path) return;
                // 還有備援路徑就換下一個；want 不變，重畫不會重載
                if (alts.length > 0) { this._loadBg(slot, alts[0], alts.slice(1)); return; }
                slot.failed = true;
                this._showMiss(slot);
            },
        });
    }

    /** 載到的是剪影底圖時：本體壓成深褐、後面墊幾張偏移的淡金色同圖當邊；不是就收起來 */
    private _showShadow(slot: ImageSlot): void {
        const item = slot.rect;
        const frame = slot.bg.spriteFrame;
        const on = !!item?.shadowPath && !!frame && slot.path === item.shadowPath;
        for (const rim of slot.rims) rim.node.active = on;
        if (!on) return;
        slot.bg.color = new Color(...STUDENT_SHADOW_RGB, 255);
        const size = slot.bg.node.getComponent(UITransform)!;
        const pos = slot.bg.node.position;
        const px = Math.max(1.5, item.w * 0.008);
        STUDENT_RIM_OFFSETS.forEach(([dx, dy], i) => {
            let rim = slot.rims[i];
            if (!rim) {
                rim = slot.rims[i] = this._child('Rim', slot.view).addComponent(Sprite);
                rim.sizeMode = Sprite.SizeMode.CUSTOM;
                rim.node.setSiblingIndex(0);
            }
            rim.node.active = true;
            rim.spriteFrame = frame;
            rim.color = new Color(...STUDENT_RIM_RGB, 255);
            rim.node.getComponent(UITransform)!.setContentSize(size.width, size.height);
            rim.node.setPosition(pos.x + dx * px, pos.y + dy * px, 0);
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
        const box = { x: 0, y: 0, w: rect.w, h: rect.h };
        let fit = rect.fit === 'contain' ? uxContain(box, size.width, size.height) : uxCover(box, size.width, size.height);
        let dy = 0;
        if (rect.fit === 'hero') {
            const s = Math.min(rect.w * 1.4 / size.width, rect.h / size.height);
            fit = { x: 0, y: 0, w: size.width * s, h: size.height * s };
            dy = (rect.h - fit.h) / 2;
        }
        slot.bg.node.getComponent(UITransform)!.setContentSize(fit.w, fit.h);
        slot.bg.node.setPosition(0, dy, 0);
    }

    private _hero(slot: ImageSlot, item: UxImage): void {
        const hero = item.portrait;
        const id = hero?.id ?? '';
        if (hero) this._placeHero(slot, item);
        if (slot.heroId === id) return;
        this._releaseHero(slot);
        slot.heroId = id;
        if (!id) return;
        void borrowInto(slot.hero.node, () => borrowGeneralPortrait(id)).then((frame) => {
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

    /** 只還自己借的那一份；別處借著同一張（大廳主將等）不受影響（PROG-2-12481 逐持有者計數） */
    private _releaseHero(slot: ImageSlot): void {
        slot.heroId = '';
        slot.hero.spriteFrame = null;
        dropBorrow(slot.hero.node);
    }

    private _releaseImage(slot: ImageSlot): void {
        this._releaseHero(slot);
        slot.bg.spriteFrame = null;
        for (const rim of slot.rims) { rim.spriteFrame = null; rim.node.active = false; }
        slot.handle?.release();
        slot.handle = null;
        slot.path = '';
        slot.want = '';
        slot.failed = false;
        for (const rim of slot.rims) { rim.spriteFrame = null; rim.node.active = false; }
    }

    private _button(i: number, item: UxButton, pool: ButtonSlot[]): ButtonSlot {
        let slot = pool[i];
        if (!slot) {
            const node = this._child(item.name, this.node);
            const g = node.addComponent(Graphics);
            const label = this._newLabel(this._child('Text', node));
            const sub = this._newLabel(this._child('Sub', node));
            for (const l of [label, sub]) { l.horizontalAlign = Label.HorizontalAlign.CENTER; l.verticalAlign = Label.VerticalAlign.CENTER; l.enableWrapText = false; }
            const button = node.addComponent(Button);
            // 按下縮到 0.94、放開回彈（Cocos Button 內建 SCALE，0.1 秒）；不重畫整頁
            button.transition = Button.Transition.SCALE;
            const tune = button as Button & { zoomScale: number; duration: number };
            tune.zoomScale = 0.94;
            tune.duration = 0.1;
            const created: ButtonSlot = { node, g, button, label, sub, action: '', disabled: false, sink: '' };
            node.on(Button.EventType.CLICK, () => { if (!created.disabled) this._onAction(created.action); });
            const press = (on: boolean): void => { if (created.sink && !created.disabled) this._sink(created.sink, on); };
            node.on(Node.EventType?.TOUCH_START ?? 'touch-start', () => press(true));
            node.on(Node.EventType?.TOUCH_END ?? 'touch-end', () => press(false));
            node.on(Node.EventType?.TOUCH_CANCEL ?? 'touch-cancel', () => press(false));
            slot = pool[i] = created;
        }
        const portrait = this._frame!.portrait;
        const base = UX_BUTTON[item.style];
        const look = item.paint ? { ...base, ...item.paint } : base;
        const off = item.offPaint ?? UX_DISABLED;
        const text = item.disabled ? off.text : look.text;
        slot.node.name = item.name;
        slot.action = item.action;
        slot.disabled = !!item.disabled;
        slot.sink = item.sink ?? '';
        // 整組下沉的卡不做單顆縮放（只縮底圖，內容會錯位）
        slot.button.transition = item.sink ? Button.Transition.NONE : Button.Transition.SCALE;
        slot.button.interactable = !item.disabled;
        this._paint(slot.g, item.w, item.h, item.disabled ? off : look);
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
        if (item.mark && item.label) {
            // 圖示＋字置中成一組：圖示在字的左邊
            const m = uxMarkSize(size);
            const gap = m * 0.45;
            const textW = uxTextWidth(item.label, size);
            const groupW = m + gap + textW;
            shift = (m + gap) / 2;
            this._paintMark(slot.g, item.mark, -groupW / 2 + m / 2, m, text);
        }
        const subSize = item.subSize ?? (portrait ? 13 : 29);
        const inner = uxButtonInnerW(item.w, portrait) - Math.abs(shift) * 2;
        // subWrap：副字縮到下限仍放不下時換行；標籤在上、副字在下，合起來置中（只有送禮鈕會設）
        const subWrapH = (item as UxButton & { subWrap?: boolean }).subWrap && item.sub ? uxLineCount(item.sub, subSize, inner) * subSize * UX_LINE : 0;
        const labelH = size * 1.25;
        const lift = item.sub ? (subWrapH ? subWrapH / 2 : subSize * 0.65) : 0;
        if (item.wrap) this._buttonLabel(slot.label, item.label ?? '', size, text, inner, shift, 0, true, item.h - 4);
        else this._buttonLabel(slot.label, item.label ?? '', size, text, inner, shift, lift, true);
        if (subWrapH) this._buttonLabel(slot.sub, item.sub ?? '', subSize, item.disabled ? text : look.sub, inner, shift, -labelH / 2, false, subWrapH);
        else this._buttonLabel(slot.sub, item.sub ?? '', subSize, item.disabled ? text : look.sub, inner, shift, -size * 0.65, false);
        // 九宮格（自訂材質表）的角寬要算進畫面單位的倍率
        const nine = item.materialId ? { cssScale: currentScreenCssScale() * this._frame!.scale } : {};
        if (item.material) MaterialPlate.attach(slot.node, { kind: item.material, material: item.materialId ?? 'porcelain', disabled: !!item.disabled || !!item.dim, tint: item.disabled ? undefined : item.materialTint, ...nine });
        return slot;
    }

    /** 按鈕左側小圖示：勾、叉、快轉（用 Graphics 畫線，不用字型符號）；cx 為圖示中心（按鈕中心為原點），m 為邊長 */
    private _paintMark(g: Graphics, mark: UxButtonMark, cx: number, m: number, color: string): void {
        const r = m / 2;
        g.strokeColor = hex(color);
        g.fillColor = hex(color);
        g.lineWidth = Math.max(2, m * 0.18);
        if (mark === 'check') {
            g.moveTo(cx - r * 0.8, 0);
            g.lineTo(cx - r * 0.2, -r * 0.6);
            g.lineTo(cx + r * 0.85, r * 0.7);
            g.stroke();
        } else if (mark === 'cross') {
            g.moveTo(cx - r * 0.65, r * 0.65);
            g.lineTo(cx + r * 0.65, -r * 0.65);
            g.moveTo(cx - r * 0.65, -r * 0.65);
            g.lineTo(cx + r * 0.65, r * 0.65);
            g.stroke();
        } else {
            for (const dx of [-r * 0.5, r * 0.5]) {
                g.moveTo(cx + dx - r * 0.5, r * 0.7);
                g.lineTo(cx + dx + r * 0.5, 0);
                g.lineTo(cx + dx - r * 0.5, -r * 0.7);
                g.close();
                g.fill();
            }
        }
    }

    /** wrapH 有值＝可換行的標籤（行高 UX_LINE、框高 wrapH）；沒有＝單行（與原本相同） */
    private _buttonLabel(label: Label, text: string, size: number, color: string, w: number, x: number, y: number, bold: boolean, wrapH?: number): void {
        const wrap = wrapH !== undefined;
        const boxW = Math.max(1, w);
        const boxH = wrap ? wrapH : Math.round(size * 1.35);
        const k = this._raster(boxW, boxH);
        label.node.active = text !== '';
        label.string = text;
        label.fontSize = size * k;
        label.lineHeight = Math.round((wrap ? UX_LINE : 1.25) * size * k);
        label.isBold = bold;
        label.color = hex(color);
        label.enableWrapText = wrap;
        this._sharpen(label.node, boxW, boxH);
        label.node.setPosition(x, y, 0);
    }
}
