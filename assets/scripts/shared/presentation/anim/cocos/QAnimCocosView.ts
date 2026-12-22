/**
 * QAnimCocosView.ts — Q 動畫管理器的 Cocos 套用端（placeholder 方塊當 Q 頭）
 *
 * 核心（../QAnimManager 等）不依賴 Cocos；這裡只做「把通道值寫到節點」。
 * 每顆頭 3 個節點：根（位置）、影子 1、頭 1（QACT-01 §6 上限 12，臉部之後由表情系統掛）。
 * 節點走 QActorPool：移出畫面／換場景還回池（active=false），不 destroy。
 * Unity 對照：相當於 Animator 的 Transform 寫回端。
 */
import { Color, Graphics, Label, LabelOutline, Layers, Mask, Node, Sprite, SpriteFrame, UIOpacity, UITransform } from 'cc';
import { getBarFrame, getDiscFrame } from './QBoxTextures';
import { QActorPool } from '../QActorPool';
import type { IQActor, QChannels } from '../types';

/**
 * 全身圖的排版參數：圖高＝bodyH × scale（圖含腳底留白時 scale＞1）；
 * 錨點 (centerX, footDrop)：centerX 0～1 水平置中點，footDrop 0～1 錨點高度（腳底留白比例）。
 */
export interface QFullBodyFit { readonly scale: number; readonly footDrop: number; readonly centerX: number }
export const FULL_BODY_FIT_DEFAULT: QFullBodyFit = { scale: 1, footDrop: 0, centerX: 0.5 };

/** 一顆 Q 頭的畫面節點組（池化單位） */
export class QHeadView implements IQActor {
    readonly root: Node;
    readonly shadow: Node;
    readonly head: Node;
    private readonly shadowOpacity: UIOpacity;
    private readonly gfx: Graphics;
    /** 影子相對預設大小的倍率（全身小人的影子跟著身高放大縮小） */
    private shadowK = 1;
    private fullBodyAspect = 0;
    /** 全身圖目前身高（像素）；0＝不是全身圖 */
    private fullBodyH = 0;
    /** 全身圖目前的排版參數（換人時由 setFullBody 重設） */
    private fit: QFullBodyFit = FULL_BODY_FIT_DEFAULT;
    /**
     * 全身圖走路上下晃的參考身高：晃幅＝通道 y × 頭高 × (目前身高 ÷ 參考身高)，遠處小人晃得小。
     * 0＝不縮放（舊行為）。最近處的身高填進來，最近處的觀感就不變。
     */
    motionRefH = 0;
    /** 頭高 H（像素）：通道 y 以 H 為單位，所以頭大頭小不必改參數 */
    headH = 60;
    /** 頭離地的高度（像素）：頭下面接一個小身體時用，預設 0＝頭貼地 */
    lift = 0;
    seed = 0;
    noFlip = false;
    focusDistance: number | undefined = undefined;
    culled = false;

    constructor() {
        this.root = new Node('QHead');
        this.shadow = new Node('Shadow');
        this.head = new Node('Head');
        this.root.addChild(this.shadow);
        this.root.addChild(this.head);
        this.shadow.addComponent(UITransform).setContentSize(60, 16);
        this.shadowOpacity = this.shadow.addComponent(UIOpacity);
        this.head.addComponent(UITransform).setContentSize(60, 60);
        this.gfx = this.head.addComponent(Graphics);
        const sg = this.shadow.addComponent(Graphics);
        sg.fillColor = new Color(0, 0, 0, 140);
        sg.ellipse(0, 0, 26, 7);
        sg.fill();
    }

    /**
     * 放掉頭像圖：QImg 與 Disc/Img 的 spriteFrame 設 null。
     * 頭像還回池、或退回彩色方塊頭時呼叫，避免 Sprite 還握著已被快取銷毀的舊圖（updateUVs 空值）。
     */
    clearFaceFrames(): void {
        for (const path of ['QImg', 'Disc/Img', 'FullBody']) {
            let n: Node | null = this.head;
            for (const seg of path.split('/')) n = n ? n.getChildByName(seg) : null;
            const sp = n?.getComponent(Sprite);
            if (sp) sp.spriteFrame = null;
        }
    }

    /**
     * 臉還沒載好或載失敗時的外觀：勢力旗色圓形＋白邊＋姓氏（沒有姓氏就只有圓）。永遠不是方塊。
     * 臉載好後再呼叫 setAvatar / setBoxHead 會蓋掉它。
     */
    setBadge(color: Color, headH: number, text: string): void {
        this.clearFaceFrames();
        this.headH = headH;
        this.lift = 0;
        this.fullBodyH = 0;
        const g = this.gfx;
        g.clear();
        g.fillColor = new Color(255, 255, 255, 255);
        g.circle(0, 0, headH * 0.5 + 3);
        g.fill();
        g.fillColor = color;
        g.circle(0, 0, headH * 0.5);
        g.fill();
        const oldDisc = this.head.getChildByName('Disc');
        if (oldDisc) oldDisc.active = false;
        if (this.box) {
            const b = this.box;
            for (const n of [b.ringW.node, b.ringC.node, b.qImg.node, b.disc, b.name.node, b.barBg.node, b.barFill.node]) n.active = false;
        }
        let ln = this.head.getChildByName('BadgeText');
        if (!ln) {
            ln = new Node('BadgeText');
            ln.layer = Layers.Enum.UI_2D;
            ln.addComponent(UITransform);
            const lb = ln.addComponent(Label);
            lb.isBold = true;
            lb.horizontalAlign = Label.HorizontalAlign.CENTER;
            lb.verticalAlign = Label.VerticalAlign.CENTER;
            const ol = ln.addComponent(LabelOutline);
            ol.color = new Color(30, 22, 16, 255);
            ol.width = 3;
            this.head.addChild(ln);
        }
        ln.active = text.length > 0;
        const lb = ln.getComponent(Label)!;
        const fs = Math.max(14, Math.floor(headH * 0.5));
        lb.fontSize = fs;
        lb.lineHeight = fs + 2;
        lb.string = text;
        lb.color = new Color(255, 250, 235, 255);
        ln.getComponent(UITransform)!.setContentSize(headH, headH);
        ln.setPosition(0, 0, 0);
        this.shadow.setPosition(0, 0, 0);
        this.head.setPosition(0, headH * 0.5, 0);
    }

    private _hideBadge(): void {
        const ln = this.head.getChildByName('BadgeText');
        if (ln) ln.active = false;
    }

    /** 領出來時設定外觀（placeholder：彩色方塊＋眼睛＋鼻子，看得出左右翻轉） */
    setup(color: Color, headH: number): void {
        this.clearFaceFrames();
        this._hideBadge();
        this._hideFullBody();
        this.headH = headH;
        const g = this.gfx;
        g.clear();
        g.fillColor = color;
        g.roundRect(-headH / 2, -headH / 2, headH, headH, headH * 0.22);
        g.fill();
        g.fillColor = new Color(30, 30, 40, 255);
        g.circle(-headH * 0.17, headH * 0.08, headH * 0.06);
        g.circle(headH * 0.17, headH * 0.08, headH * 0.06);
        g.fill();
        // 嘴鼻：偏右，用來辨識水平翻轉方向
        g.fillColor = new Color(255, 255, 255, 230);
        g.roundRect(headH * 0.12, -headH * 0.22, headH * 0.26, headH * 0.1, 3);
        g.fill();
        this.lift = 0;
        const oldDisc = this.head.getChildByName('Disc');
        if (oldDisc) oldDisc.active = false;
        this.shadow.setPosition(0, 0, 0);
        this.head.setPosition(0, headH * 0.5, 0);
    }

    private _hideFullBody(): void {
        this.shadowK = 1;
        this.fullBodyAspect = 0;
        this.fullBodyH = 0;
        this.fit = FULL_BODY_FIT_DEFAULT;
        const n = this.head.getChildByName('FullBody');
        if (n) {
            n.active = false;
            n.getComponent(UITransform)?.setAnchorPoint(0.5, 0);
        }
    }

    /**
     * 換成「Q 版全身圖」外觀：腳底對齊根節點、腳下一片影子，不畫圓框（有透視的場景用）。
     * unit 是動畫位移的單位（走路彈跳的幅度），身高另外用 setFullBodyHeight 隨遠近調整。
     * fit（選填，不傳＝預設）：圖高＝bodyH × scale；錨點＝(centerX, footDrop)，腳底留白、身體置中、翻面都靠它。影子只依 bodyH。
     */
    setFullBody(frame: SpriteFrame, aspect: number, unit: number, bodyH: number, fit: QFullBodyFit = FULL_BODY_FIT_DEFAULT): void {
        this._hideBadge();
        this.gfx.clear();
        const disc = this.head.getChildByName('Disc');
        if (disc) disc.active = false;
        let n = this.head.getChildByName('FullBody');
        if (!n) {
            n = new Node('FullBody');
            n.addComponent(UITransform);
            n.addComponent(Sprite).sizeMode = Sprite.SizeMode.CUSTOM;
            this.head.addChild(n);
        }
        n.layer = this.head.layer;
        n.active = true;
        n.setPosition(0, 0, 0);
        n.getComponent(Sprite)!.spriteFrame = frame;
        this.fit = fit;
        n.getComponent(UITransform)!.setAnchorPoint(fit.centerX, fit.footDrop);
        this.headH = unit;
        this.lift = -unit * 0.5; // 頭節點原點落在腳底，壓扁與傾斜都以腳為支點
        this.fullBodyAspect = aspect;
        this.fullBodyH = bodyH;
        this._sizeFullBody(bodyH);
        this.shadow.setPosition(0, 0, 0);
        this.head.setPosition(0, 0, 0);
    }

    get hasFullBody(): boolean { return this.fullBodyAspect > 0; }

    setFullBodyHeight(bodyH: number): void {
        if (this.fullBodyAspect <= 0) return;
        this.fullBodyH = bodyH;
        const ui = this.head.getChildByName('FullBody')?.getComponent(UITransform);
        if (!ui || Math.abs(ui.height - bodyH * this.fit.scale) < 0.5) return;
        this._sizeFullBody(bodyH);
    }

    /** 依 fit.scale 算圖高與圖寬，並更新影子倍率（影子只依 bodyH） */
    private _sizeFullBody(bodyH: number): void {
        const ui = this.head.getChildByName('FullBody')?.getComponent(UITransform);
        if (!ui) return;
        const imgH = bodyH * this.fit.scale;
        ui.setContentSize(imgH * this.fullBodyAspect, imgH);
        this.shadowK = (bodyH * 0.24) / 26; // 影子原圖半寬 26
    }

    /**
     * 換成「頭像圓框＋小身體」外觀（生活層用）：圓形遮罩裁頭像、白邊、底下一個圓角小身體。
     * crop.scale＝頭像相對圓框的放大倍率、crop.dy＝垂直位移（以頭高為單位，負＝往下）。
     * 節點只在第一次建立，之後換頭像只換 SpriteFrame（走池重用）。
     */
    setAvatar(frame: SpriteFrame, headH: number, lift: number, bodyColor: Color, crop: { scale: number; dy: number }): void {
        this._hideBadge();
        this.headH = headH;
        this.lift = lift;
        this.fullBodyH = 0;
        const g = this.gfx;
        g.clear();
        // 小身體：圓角梯形（頭下方，往下接到地面）
        g.fillColor = bodyColor;
        const bw = headH * 0.62;
        g.roundRect(-bw / 2, -headH * 0.5 - lift + 2, bw, lift + headH * 0.12, bw * 0.3);
        g.fill();
        g.fillColor = new Color(255, 255, 255, 255);
        g.circle(0, 0, headH * 0.5 + 3);
        g.fill();
        let disc = this.head.getChildByName('Disc');
        if (!disc) {
            disc = new Node('Disc');
            disc.layer = Layers.Enum.UI_2D;
            disc.addComponent(UITransform);
            const mask = disc.addComponent(Mask);
            mask.type = Mask.Type.GRAPHICS_ELLIPSE;
            mask.segments = 40;
            this.head.addChild(disc);
            const img = new Node('Img');
            img.layer = Layers.Enum.UI_2D;
            img.addComponent(UITransform);
            const sp = img.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            disc.addChild(img);
        }
        disc.active = true;
        disc.getComponent(UITransform)!.setContentSize(headH, headH);
        const img = disc.getChildByName('Img')!;
        const sp = img.getComponent(Sprite)!;
        sp.spriteFrame = frame;
        const side = headH * crop.scale;
        img.getComponent(UITransform)!.setContentSize(side, side);
        img.setPosition(0, crop.dy * headH, 0);
        this.shadow.setPosition(0, 0, 0);
        this.head.setPosition(0, lift + headH * 0.5, 0);
    }

    /** B 款外觀的節點（第一次呼叫才建，之後只換內容；走池重用） */
    private box: {
        ringW: Sprite; ringC: Sprite; qImg: Sprite; disc: Node; discImg: Sprite;
        name: Label; barBg: Sprite; barFill: Sprite; shadowSp: Sprite;
    } | null = null;

    /**
     * 生活層 B 款：Q 大頭（圓形框，女粉紅／男淺藍）＋頭下方名字標籤與精力條＋腳底橢圓陰影，沒有身體。
     * 版面（以頭徑 D 為單位，原點＝陰影中心＝地面）：陰影 0；精力條 0.14；名字 0.36；頭底＝lift（0.55）。
     * opts.circular＝頭像貼圖本身已是圓形透明邊（Q 頭），不需遮罩；否則用圓形遮罩裁方圖（立繪頭像退路）。
     */
    setBoxHead(frame: SpriteFrame, headH: number, opts: {
        circular: boolean; frameColor: Color; outline: Color; ringPx: number; outlinePx: number;
        crop: { scale: number; dy: number }; name: string; lift: number;
    }): void {
        this._hideBadge();
        this.headH = headH;
        this.lift = opts.lift;
        this.fullBodyH = 0;
        this.gfx.clear();
        const mk = (parent: Node, nm: string): Node => {
            const n = new Node(nm);
            n.layer = Layers.Enum.UI_2D;
            n.addComponent(UITransform);
            parent.addChild(n);
            return n;
        };
        const sprite = (n: Node, f: SpriteFrame, sliced = false): Sprite => {
            const sp = n.addComponent(Sprite);
            sp.sizeMode = Sprite.SizeMode.CUSTOM;
            if (sliced) sp.type = Sprite.Type.SLICED;
            sp.spriteFrame = f;
            return sp;
        };
        if (!this.box) {
            const sg = this.shadow.getComponent(Graphics);
            if (sg) sg.clear();
            const shadowSp = sprite(this.shadow, getDiscFrame());
            const barBg = sprite(mk(this.root, 'BarBg'), getBarFrame(), true);
            const barFill = sprite(mk(this.root, 'BarFill'), getBarFrame(), true);
            const nameNode = mk(this.root, 'Name');
            const name = nameNode.addComponent(Label);
            name.isBold = true;
            name.horizontalAlign = Label.HorizontalAlign.CENTER;
            name.verticalAlign = Label.VerticalAlign.CENTER;
            name.overflow = Label.Overflow.SHRINK;
            const ol = nameNode.addComponent(LabelOutline);
            ol.color = new Color(30, 22, 16, 255);
            ol.width = 3;
            // 頭節點底下依序：白邊圓、框色圓、頭像（直接版或遮罩版）
            const ringW = sprite(mk(this.head, 'RingW'), getDiscFrame());
            const ringC = sprite(mk(this.head, 'RingC'), getDiscFrame());
            const qImg = sprite(mk(this.head, 'QImg'), frame);
            const discNode = mk(this.head, 'Disc');
            const mask = discNode.addComponent(Mask);
            mask.type = Mask.Type.GRAPHICS_ELLIPSE;
            mask.segments = 40;
            const discImg = sprite(mk(discNode, 'Img'), frame);
            this.box = { ringW, ringC, qImg, disc: discNode, discImg, name, barBg, barFill, shadowSp };
        }
        const b = this.box;
        for (const n of [b.ringW.node, b.ringC.node, b.name.node, b.barBg.node, b.barFill.node]) n.active = true;
        const D = headH;
        const size = (n: Node, w: number, h: number, y = 0): void => {
            n.getComponent(UITransform)!.setContentSize(w, h);
            n.setPosition(0, y, 0);
        };
        const ring = opts.ringPx;
        size(b.ringW.node, D + (ring + opts.outlinePx) * 2, D + (ring + opts.outlinePx) * 2);
        b.ringW.color = opts.outline;
        size(b.ringC.node, D + ring * 2, D + ring * 2);
        b.ringC.color = opts.frameColor;
        b.qImg.node.active = opts.circular;
        b.disc.active = !opts.circular;
        if (opts.circular) {
            b.qImg.spriteFrame = frame;
            size(b.qImg.node, D, D);
        } else {
            size(b.disc, D, D);
            b.discImg.spriteFrame = frame;
            size(b.discImg.node, D * opts.crop.scale, D * opts.crop.scale, opts.crop.dy * D);
        }
        // 頭下方：陰影、精力條、名字（掛在根上，不跟著頭彈跳／壓扁）
        size(b.shadowSp.node, D * 0.95, D * 0.26);
        b.shadowSp.color = new Color(0, 0, 0, 255);
        this.shadow.setPosition(0, 0, 0);
        const barW = D * 0.82;
        const barH = Math.max(8, D * 0.1);
        size(b.barBg.node, barW, barH, D * 0.14);
        b.barBg.color = new Color(25, 20, 18, 235);
        size(b.barFill.node, barW - 4, barH - 4, D * 0.14);
        const fs = Math.max(16, Math.round(D * 0.22));
        b.name.fontSize = fs;
        b.name.lineHeight = fs + 2;
        b.name.string = opts.name;
        b.name.color = new Color(255, 250, 235, 255);
        size(b.name.node, D * 1.5, fs + 6, D * 0.36);
        this.head.setPosition(0, opts.lift + D * 0.5, 0);
        this.setEnergy(1);
    }

    /** 精力條（0～1）：左對齊縮短，綠／黃／紅；之後接真實精力值只要呼叫這裡 */
    setEnergy(v: number): void {
        const b = this.box;
        if (!b) return;
        const t = Math.max(0, Math.min(1, v));
        const bg = b.barBg.node.getComponent(UITransform)!.contentSize;
        const full = bg.width - 4;
        const w = Math.max(0.01, full * t);
        b.barFill.node.getComponent(UITransform)!.setContentSize(w, bg.height - 4);
        b.barFill.node.setPosition(-full / 2 + w / 2, b.barBg.node.position.y, 0);
        b.barFill.color = t > 0.5 ? new Color(96, 214, 110, 255) : t > 0.25 ? new Color(240, 200, 70, 255) : new Color(232, 84, 70, 255);
    }

    /** 上下晃的幅度倍率：全身圖且有參考身高時＝目前身高 ÷ 參考身高；其他外觀恆為 1 */
    private bounceK(): number {
        return this.fullBodyH > 0 && this.motionRefH > 0 ? this.fullBodyH / this.motionRefH : 1;
    }

    apply(ch: Readonly<QChannels>): void {
        const h = this.headH;
        this.head.setPosition(0, this.lift + h * 0.5 + ch.y * h * this.bounceK(), 0);
        this.head.angle = ch.rot;
        this.head.setScale(ch.scaleX * ch.flipX, ch.scaleY, 1);
        this.shadow.setScale(ch.shadowScale * this.shadowK, ch.shadowScale * this.shadowK, 1);
        this.shadowOpacity.opacity = Math.round(255 * ch.shadowAlpha);
    }
}

/** 建立 Q 頭節點池（上限＝本機等級可見頭數＋備用） */
export function createQHeadPool(maxSize: number): QActorPool<QHeadView> {
    return new QActorPool<QHeadView>(
        () => new QHeadView(),
        maxSize,
        (v) => {
            v.root.active = false;
            v.root.removeFromParent();
        },
    );
}
