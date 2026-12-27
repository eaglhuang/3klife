/**
 * CivilianNpcView.ts — 市井 Q 頭彈跳＋底盤元件（P23-N04，包23 M2）
 *
 * 純邏輯與 cc 元件放同一檔，純函式（彈跳縮放、底盤樣式）可在 ts-node 直接測：
 *  - 彈跳：只用等比縮放補間（落地略小、起跳略大，永遠是正圓），重用 shared/presentation/anim/curves.ts 的
 *    `anticipate` scale 曲線；不做逐幀、不另寫第二套彈跳。
 *  - 底盤依身分分色：史實武將＝五階稀有度色（沿用 DS3_RARITY_PILL_BG）；
 *    設施主理人＝木紋／青銅底＋職業小圖示（單色字形）；路人＝素色半透明。
 *  - 節點重用：建一次，之後只換身分與頭像；不落檔、不寫存檔。
 *  - 尺寸以外層傳入的直徑為準，不寫死橫式。
 *
 * 數值（彈跳秒數、色碼比例）皆為 provisional，由 PM／美術後續調整。
 */
import { Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform } from 'cc';
import { getCurve } from '../../shared/presentation/anim/curves';
import type { QCurveCtx } from '../../shared/presentation/anim/curves';
import type { GeneralDetailRarityTier } from '../../core/models/GeneralUnit';
import { DS3_RARITY_PILL_BG } from '../core/UIContrast';
import type { UIRgb } from '../core/UIContrast';

/** 彈跳參數（provisional）：一輪 cycleSec 內，前 bounceSec 做縮放彈跳，其餘靜止 */
export const CIVILIAN_BOUNCE = {
    cycleSec: 1.2,
    bounceSec: 0.5,
    preSec: 0.08,
    landSec: 0.08,
    pre: [1.15, 0.85] as const,
    land: [1.18, 0.82] as const,
    stretch: [0.94, 1.08] as const,
} as const;

/** 設施主理人的職業（provisional，與 P23-N02 的 life.civilian.owner.* 鍵對應） */
export type OwnerOccupation = 'teahouse' | 'smithy' | 'bookshop' | 'apothecary' | 'wineshop' | 'market';

/** 職業小圖示：單色字形，與兵種符號一致採簡單圖形 */
export const OWNER_OCCUPATION_GLYPH: Readonly<Record<OwnerOccupation, string>> = {
    teahouse: '茶',
    smithy: '鐵',
    bookshop: '書',
    apothecary: '藥',
    wineshop: '酒',
    market: '市',
};

export type CivilianIdentity =
    | { kind: 'historic'; rarity: GeneralDetailRarityTier }
    | { kind: 'owner'; occupation: OwnerOccupation; material: 'wood' | 'bronze' }
    | { kind: 'passerby'; glyph?: string };

export interface CivilianPlateStyle {
    fill: UIRgb;
    /** 0..255，路人為半透明 */
    alpha: number;
    /** 木紋或青銅的裝飾，其餘為 none */
    ornament: 'none' | 'wood' | 'bronze';
    glyph: string;
}

/** 木紋與青銅底色（provisional） */
export const OWNER_WOOD_RGB: UIRgb = [139, 94, 52];
export const OWNER_BRONZE_RGB: UIRgb = [176, 132, 78];
/** 路人素色（provisional） */
export const PASSERBY_RGB: UIRgb = [158, 158, 158];
export const PASSERBY_ALPHA = 128;
/** 街坊與路人大頭的底：白底圓（同武將大頭的白底），框色淡灰藍，和武將的框色區分（provisional） */
export const PASSERBY_DISC_RGB: UIRgb = [255, 255, 255];
export const PASSERBY_FRAME_RGB: UIRgb = [150, 168, 186];
/** 框線粗細占直徑的比例（與武將圓框 6／100 同比例） */
export const PASSERBY_FRAME_REL = 0.06;

/** 街坊、路人共用的框色（Color，給 CivilianStreetLayer／StreetResidentCrowd 用） */
export function passerbyFrameColor(): Color {
    return new Color(PASSERBY_FRAME_RGB[0], PASSERBY_FRAME_RGB[1], PASSERBY_FRAME_RGB[2], 255);
}

/**
 * 依身分回傳底盤樣式（純函式）。
 * 史實武將缺稀有度時退回 common，避免畫面空白。
 */
export function civilianPlateStyle(identity: CivilianIdentity): CivilianPlateStyle {
    if (identity.kind === 'historic') {
        const fill = DS3_RARITY_PILL_BG[identity.rarity] ?? DS3_RARITY_PILL_BG.common;
        return { fill, alpha: 255, ornament: 'none', glyph: '' };
    }
    if (identity.kind === 'owner') {
        const wood = identity.material === 'wood';
        return {
            fill: wood ? OWNER_WOOD_RGB : OWNER_BRONZE_RGB,
            alpha: 255,
            ornament: wood ? 'wood' : 'bronze',
            glyph: OWNER_OCCUPATION_GLYPH[identity.occupation],
        };
    }
    return { fill: PASSERBY_RGB, alpha: PASSERBY_ALPHA, ornament: 'none', glyph: identity.glyph ?? '' };
}

/**
 * 彈跳縮放（純函式）：elapsed 秒後的 [sx, sy]。
 * 直接呼叫既有 anticipate 曲線，單次片段（loop false），無逐幀資料。
 */
export function civilianScaleAt(elapsed: number): readonly [number, number] {
    const phase = ((elapsed % CIVILIAN_BOUNCE.cycleSec) + CIVILIAN_BOUNCE.cycleSec) % CIVILIAN_BOUNCE.cycleSec;
    if (phase >= CIVILIAN_BOUNCE.bounceSec) return [1, 1];
    const curve = getCurve('scale', 'anticipate');
    if (!curve) return [1, 1];
    const ctx: QCurveCtx = {
        t: phase,
        u: phase / CIVILIAN_BOUNCE.bounceSec,
        cycle: CIVILIAN_BOUNCE.bounceSec,
        loop: false,
        seed: 0,
        cache: { switches: [] },
        yNorm: 0,
    };
    const out = { a: 1, b: 1 };
    curve(
        {
            type: 'anticipate',
            pre: [...CIVILIAN_BOUNCE.pre],
            land: [...CIVILIAN_BOUNCE.land],
            stretch: [...CIVILIAN_BOUNCE.stretch],
            preSec: CIVILIAN_BOUNCE.preSec,
            landSec: CIVILIAN_BOUNCE.landSec,
        },
        ctx,
        out,
    );
    // 大頭是正圓：只取高度那一路、幅度減半，寬高一起縮放（不壓扁、不拉長）
    const s = 1 + (out.b - 1) * 0.5;
    return [s, s];
}

function toColor(rgb: UIRgb, alpha: number): Color {
    return new Color(rgb[0], rgb[1], rgb[2], alpha);
}

/** 一個市井 Q 頭：底盤＋職業字形＋頭像，節點建一次後重用 */
export class CivilianNpcView {
    readonly root: Node;
    private readonly body: Node;
    private readonly plate: Graphics;
    private readonly glyph: Label;
    private readonly avatar: Sprite;
    private readonly avatarNode: Node;
    private diameter: number;
    private elapsed = 0;
    private identity: CivilianIdentity = { kind: 'passerby' };

    constructor(parent: Node, diameter: number, private readonly ring: Color | null = null) {
        this.diameter = diameter;
        this.root = new Node('CivilianNpc');
        this.root.addComponent(UITransform).setContentSize(diameter, diameter);
        parent.addChild(this.root);

        this.body = new Node('Body');
        this.body.addComponent(UITransform).setContentSize(diameter, diameter);
        this.root.addChild(this.body);

        const plateNode = new Node('Plate');
        plateNode.addComponent(UITransform).setContentSize(diameter, diameter);
        this.body.addChild(plateNode);
        this.plate = plateNode.addComponent(Graphics);

        const avatarNode = new Node('Avatar');
        avatarNode.addComponent(UITransform).setContentSize(diameter * 0.86, diameter * 0.86);
        this.body.addChild(avatarNode);
        this.avatarNode = avatarNode;
        this.avatar = avatarNode.addComponent(Sprite);
        this.avatar.sizeMode = Sprite.SizeMode.CUSTOM;
        avatarNode.active = false;

        const glyphNode = new Node('Glyph');
        glyphNode.addComponent(UITransform).setContentSize(diameter, diameter * 0.42);
        glyphNode.setPosition(0, -diameter * 0.32, 0);
        this.body.addChild(glyphNode);
        this.glyph = glyphNode.addComponent(Label);
        this.glyph.fontSize = Math.max(10, Math.round(diameter * 0.3));
        this.glyph.lineHeight = this.glyph.fontSize;
        this.glyph.string = '';
        this.glyph.color = new Color(255, 255, 255, 255);
    }

    /** 換身分：重畫底盤與字形（不建新節點） */
    setIdentity(identity: CivilianIdentity): void {
        this.identity = identity;
        const style = civilianPlateStyle(identity);
        const g = this.plate;
        const r = this.diameter / 2;
        g.clear();
        // 路人只用現成 Q 圖：白底圓＋淡灰藍框，不加字
        if (identity.kind === 'passerby') this.drawPasserbyDisc(g, r);
        if (identity.kind === 'passerby') { this.glyph.string = ''; return; }
        g.fillColor = toColor(style.fill, style.alpha);
        g.circle(0, 0, r);
        g.fill();
        if (style.ornament === 'wood') {
            g.strokeColor = toColor([95, 60, 30], 255);
            g.lineWidth = Math.max(1, this.diameter * 0.04);
            for (const k of [-0.35, 0, 0.35]) {
                g.moveTo(-r * 0.8, r * k);
                g.lineTo(r * 0.8, r * k);
            }
            g.stroke();
        } else if (style.ornament === 'bronze') {
            g.strokeColor = toColor([110, 78, 36], 255);
            g.lineWidth = Math.max(2, this.diameter * 0.08);
            g.circle(0, 0, r * 0.92);
            g.stroke();
        }
        this.glyph.string = style.glyph;
    }

    /** 路人大頭：白底圓墊在頭像後面，外圈畫淡灰藍框（和武將大頭同一種白底圓框做法） */
    private drawPasserbyDisc(g: Graphics, r: number): void {
        g.fillColor = toColor(PASSERBY_DISC_RGB, 255);
        g.circle(0, 0, r);
        g.fill();
        if (!this.ring) return;
        const line = Math.max(2, this.diameter * PASSERBY_FRAME_REL);
        g.strokeColor = this.ring;
        g.lineWidth = line;
        g.circle(0, 0, r - line / 2);
        g.stroke();
    }

    /** 換直徑：節點不重建，尺寸與底盤重畫 */
    resize(diameter: number): void {
        this.diameter = diameter;
        const size = (n: Node, w: number, h: number): void => { n.getComponent(UITransform)!.setContentSize(w, h); };
        size(this.root, diameter, diameter);
        size(this.body, diameter, diameter);
        size(this.plate.node, diameter, diameter);
        size(this.avatarNode, diameter * 0.86, diameter * 0.86);
        size(this.glyph.node, diameter, diameter * 0.42);
        this.glyph.node.setPosition(0, -diameter * 0.32, 0);
        this.setIdentity(this.identity);
    }

    /** 換頭像；null 時只顯示底盤 */
    setAvatar(frame: SpriteFrame | null): void {
        this.avatar.spriteFrame = frame;
        this.avatarNode.active = frame !== null;
    }

    /** 每幀由外層呼叫；只更新縮放，不改位置 */
    tick(dt: number): void {
        this.elapsed += dt;
        const [sx, sy] = civilianScaleAt(this.elapsed);
        this.body.setScale(sx, sy, 1);
    }

    /** 左右翻面：只翻頭像，字形不鏡像 */
    setFlip(flip: boolean): void {
        this.avatarNode.setScale(flip ? -1 : 1, 1, 1);
    }

    /** 回到沒彈跳的原樣（演小片段時由播放器控制縮放） */
    rest(): void {
        this.body.setScale(1, 1, 1);
    }

    setVisible(visible: boolean): void {
        this.root.active = visible;
    }
}
