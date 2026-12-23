// @spec-source → 出城逛逛 UX「婚事-提親」「婚事-喜酒」
/**
 * LifeMarriagePage — 提親頁與喜酒頁（蓋滿全螢幕）。只負責畫面，文字與結果由呼叫端給。
 * 橫式：左立繪右文字；直式：上立繪下文字。尺寸全用畫面比例。
 */
import { Color, Graphics, Label, Node, Rect, resources, Sprite, SpriteFrame, Texture2D } from 'cc';
import { makeBox, makeLabel, newUiNode, placeBox, holdTexture } from './LifeUiKit';
import { LifeStreetTopBar } from './LifeStreetTopBar';
import { streetTopBarH } from '../LifePortraitLayout';

/** 直式立繪保留的高度比例（全身圖只留到大腿，頭不切） */
const PORTRAIT_CROP = 0.6;

export interface MarriagePageView {
    back: string;
    title: string;
    subtitle: string;
    /** 米白說話框 */
    speaker: string;
    line: string;
    /** 說話框下面的小字（信物、答應機會…） */
    notes: readonly string[];
    /** 場景底圖（resources 路徑，找不到就留深色底） */
    bg?: string;
    /** 賓客 Q 頭（avatars 路徑）一排，喜酒才給；找不到的圖略過 */
    guests?: readonly string[];
    /** 裝飾圖（玉佩、紅綢、花瓣、酒杯…），靠右上角一排；找不到的圖略過 */
    decor?: readonly string[];
    primary: { title: string; onTap: () => void };
    secondary?: { title: string; onTap: () => void };
}

export class LifeMarriagePage {
    public readonly root: Node;
    private content: Node | null = null;
    private texture: Texture2D | null = null;
    private bgPath: string | null = null;

    public constructor(parent: Node, private readonly w: number, private readonly h: number, portraitPaths: readonly string[], private readonly onBack: () => void) {
        this.root = newUiNode('LifeMarriagePage', parent);
        const bg = makeBox(this.root, 'Bg', new Color(38, 28, 22, 255));
        placeBox(bg, -w / 2, -h / 2, w, h);
        for (const type of [Node.EventType.TOUCH_START, Node.EventType.TOUCH_END]) bg.on(type, () => undefined);
        this.loadPortrait(portraitPaths);
    }

    public show(v: MarriagePageView): void {
        this.content?.destroy();
        const content = newUiNode('Content', this.root);
        this.content = content;
        const { w, h } = this;
        const portrait = h > w;
        this.loadBackground(v.bg);
        const shade = makeBox(content, 'Shade', new Color(20, 12, 8, 150));
        placeBox(shade, -w / 2, -h / 2, w, h);
        const bar = new LifeStreetTopBar(content, this.onBack);
        bar.layout(w, h);
        bar.refresh({ back: v.back, title: v.title, subtitle: v.subtitle, money: '' });

        const x = portrait ? -w * 0.46 : -w * 0.05;
        const cw = portrait ? w * 0.92 : w * 0.52;
        const top = portrait ? -h * 0.02 : h / 2 - (streetTopBarH(w, h) + h * 0.06);
        const size = Math.round(Math.max(portrait ? h * 0.02 : h * 0.04, Math.min(w, h) * 0.031));
        const boxH = portrait ? h * 0.17 : h * 0.3;
        const border = makeBox(content, 'LineBorder', new Color(170, 132, 72, 255));
        placeBox(border, x - 4, top - boxH - 4, cw + 8, boxH + 8);
        const paper = makeBox(content, 'LinePaper', new Color(255, 247, 228, 255));
        placeBox(paper, x, top - boxH, cw, boxH);
        this.text(content, 'Speaker', v.speaker, x + cw * 0.04, top - boxH * 0.27, cw * 0.92, boxH * 0.22, size, new Color(140, 62, 24, 255));
        const line = this.text(content, 'Line', v.line, x + cw * 0.04, top - boxH * 0.94, cw * 0.92, boxH * 0.64, size, new Color(58, 38, 20, 255));
        line.enableWrapText = true;
        line.verticalAlign = Label.VerticalAlign.TOP;

        const noteH = portrait ? h * 0.045 : h * 0.07;
        v.notes.forEach((note, i) => {
            this.text(content, `Note${i}`, note, x, top - boxH - noteH * (i + 1) - h * 0.01, cw, noteH, size, new Color(255, 228, 160, 255));
        });

        const by = -h / 2 + h * 0.04;
        const bh = portrait ? h * 0.075 : h * 0.13;
        const gap = cw * 0.03;
        if (v.guests && v.guests.length > 0) this.iconRow(content, v.guests, x, cw, by + bh + h * 0.012, portrait ? h * 0.07 : h * 0.08);
        const decor = (v.decor ?? []).filter((p) => resources.getInfoWithPath(p, Texture2D) !== null);
        if (decor.length > 0) {
            const size = Math.min(w, h) * 0.12;
            this.iconRow(content, decor, w / 2 - size * 0.4 - decor.length * size, decor.length * size, h / 2 - size * 1.2, size);
        }
        const first = v.secondary ? cw * 0.34 : 0;
        if (v.secondary) this.button(content, 'Secondary', v.secondary.title, x, by, first, bh, false, v.secondary.onTap);
        const px = v.secondary ? x + first + gap : x;
        this.button(content, 'Primary', v.primary.title, px, by, x + cw - px, bh, true, v.primary.onTap);
    }

    public close(): void {
        this.texture?.decRef();
        this.texture = null;
        this.bgPath = null;
        if (this.root.isValid) {
            this.root.removeFromParent();
            this.root.destroy();
        }
    }

    /** 場景底圖：全螢幕鋪滿，載一次，換頁時沿用 */
    private loadBackground(path?: string): void {
        if (!path || this.bgPath === path) return;
        if (resources.getInfoWithPath(path, Texture2D) === null) return;
        this.bgPath = path;
        const holder = newUiNode('SceneBg', this.root);
        holder.setSiblingIndex(0);
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex || !holder.isValid) return;
            holdTexture(holder, tex);
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            const { w, h } = this;
            const k = Math.max(w / tex.width, h / tex.height);
            placeBox(holder, -(tex.width * k) / 2, -(tex.height * k) / 2, tex.width * k, tex.height * k);
            holder.setSiblingIndex(1);
        });
    }

    private loadPortrait(paths: readonly string[]): void {
        const path = paths.find((p) => resources.getInfoWithPath(p, Texture2D) !== null);
        if (!path) return;
        const holder = newUiNode('Portrait', this.root);
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex || !holder.isValid) return;
            tex.addRef();
            this.texture = tex;
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = frame;
            const { w, h } = this;
            const portrait = h > w;
            const maxH = portrait ? h * 0.49 - streetTopBarH(w, h) : h - streetTopBarH(w, h);
            // 直式：只取到大腿（頭完整），下半身不畫
            const cropH = portrait ? tex.height * PORTRAIT_CROP : tex.height;
            frame.rect = new Rect(0, 0, tex.width, cropH);
            const k = Math.min(maxH / cropH, (portrait ? w * 0.9 : w * 0.4) / tex.width);
            const cx = portrait ? 0 : -w / 2 + w * 0.22;
            placeBox(holder, cx - (tex.width * k) / 2, portrait ? 0 : -h / 2, tex.width * k, cropH * k);
        });
    }

    /** 圖示一排（賓客頭像、裝飾圖共用；找不到圖的略過，不留空框） */
    private iconRow(parent: Node, paths: readonly string[], x: number, cw: number, y: number, rowH: number): void {
        const found = paths.filter((p) => resources.getInfoWithPath(p, Texture2D) !== null).slice(0, 6);
        if (found.length === 0) return;
        const slot = Math.min(rowH, cw / found.length);
        found.forEach((path, i) => {
            const holder = newUiNode(`Guest${i}`, parent);
            placeBox(holder, x + i * slot, y, slot * 0.92, slot * 0.92);
            resources.load(path, Texture2D, (err, tex) => {
                if (err || !tex || !holder.isValid) return;
                holdTexture(holder, tex);
                const frame = new SpriteFrame();
                frame.texture = tex;
                const sprite = holder.addComponent(Sprite);
                sprite.sizeMode = Sprite.SizeMode.CUSTOM;
                sprite.spriteFrame = frame;
            });
        });
    }

    private text(parent: Node, name: string, value: string, x: number, y: number, w: number, h: number, size: number, color: Color): Label {
        const lb = makeLabel(parent, name, size, color, 'left');
        lb.string = value;
        placeBox(lb.node, x, y, w, h);
        return lb;
    }

    private button(parent: Node, name: string, title: string, x: number, y: number, w: number, h: number, primary: boolean, onTap: () => void): void {
        const btn = newUiNode(name, parent);
        placeBox(btn, x, y, w, h);
        const g = btn.addComponent(Graphics);
        g.fillColor = primary ? new Color(232, 188, 92, 255) : new Color(78, 54, 38, 255);
        g.roundRect(0, 0, w, h, Math.min(w, h) * 0.22);
        g.fill();
        const lb = makeLabel(btn, 'Title', Math.round(Math.max(h * 0.36, Math.min(this.w, this.h) * 0.031)), primary ? new Color(52, 32, 12, 255) : new Color(255, 240, 210, 255), 'center');
        lb.string = title;
        placeBox(lb.node, 0, 0, w, h);
        btn.on(Node.EventType.TOUCH_END, onTap);
    }
}
