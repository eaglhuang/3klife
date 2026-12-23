/**
 * LifePageBase — 生活圈整頁共用的底：全螢幕底色、頂列、框、字、鈕、圖（貼圖整頁只載一次，關頁放掉）
 */
import { Color, Graphics, Label, Node, resources, Sprite, SpriteFrame, Texture2D } from 'cc';
import { makeBox, makeLabel, newUiNode, placeBox, cropFace } from './LifeUiKit';
import { buttonFontSize } from '../LifeButtonFont';
import { LifeStreetTopBar } from './LifeStreetTopBar';
import type { Translate } from './LifePanelView';

export const C_PAPER = new Color(255, 247, 228, 255);
export const C_BG = new Color(38, 28, 22, 255);
export const C_EDGE = new Color(150, 115, 60, 255);
export const C_CARD = new Color(62, 45, 32, 255);
export const C_PICK_EDGE = new Color(255, 214, 120, 255);
export const C_PICK = new Color(104, 72, 36, 255);
export const C_GOLD_BTN = new Color(232, 188, 92, 255);
export const C_DARK_BTN = new Color(78, 54, 38, 255);
export const C_TEXT = new Color(255, 244, 214, 255);
export const C_SUB = new Color(225, 205, 170, 255);
export const C_TITLE = new Color(255, 222, 150, 255);
export const C_INK = new Color(52, 32, 12, 255);

export abstract class LifePageBase {
    public readonly root: Node;
    protected content: Node | null = null;
    private readonly textures = new Map<string, Texture2D>();

    protected constructor(parent: Node, name: string, protected readonly w: number, protected readonly h: number, private readonly i18n: Translate) {
        this.root = newUiNode(name, parent);
        const bg = makeBox(this.root, 'Bg', C_BG);
        placeBox(bg, -w / 2, -h / 2, w, h);
        // 吃掉點擊（不點到底下的大街）
        for (const type of [Node.EventType.TOUCH_START, Node.EventType.TOUCH_MOVE]) bg.on(type, () => undefined);
        bg.on(Node.EventType.TOUCH_END, (e?: unknown) => this.onBgTap(e));
    }

    protected onBgTap(_e: unknown): void { /* 子類需要上下滑時覆寫 */ }

    protected destroyPage(): void {
        for (const tex of this.textures.values()) tex.decRef();
        this.textures.clear();
        if (this.root.isValid) {
            this.root.removeFromParent();
            this.root.destroy();
        }
    }

    protected tr(key: string, fallback: string, ...args: string[]): string {
        const text = this.i18n(key, ...args);
        return text && text !== key ? text : args.reduce((s, v, i) => s.replace(`{${i}}`, v), fallback);
    }

    protected topBar(back: string, title: string, subtitle: string, onBack: () => void): void {
        const bar = new LifeStreetTopBar(this.content!, onBack);
        bar.layout(this.w, this.h);
        bar.refresh({ back, title, subtitle, money: '' });
    }

    protected box(name: string, x: number, y: number, w: number, h: number, fill: Color, edge: Color): Node {
        this.round(`${name}Edge`, x, y, w, h, edge);
        const t = Math.max(2, Math.min(this.w, this.h) * 0.004);
        return this.round(name, x + t, y + t, w - t * 2, h - t * 2, fill);
    }

    protected text(name: string, value: string, x: number, y: number, w: number, h: number, size: number, color: Color, align: 'center' | 'left' = 'center'): Label {
        const lb = makeLabel(this.content!, name, Math.round(Math.max(size, this.minFont())), color, align);
        lb.string = value;
        lb.enableWrapText = true;
        lb.overflow = Label.Overflow.SHRINK;
        placeBox(lb.node, x, y, w, h);
        return lb;
    }

    protected button(name: string, title: string, x: number, y: number, w: number, h: number, primary: boolean, onTap: () => void): void {
        const btn = this.round(name, x, y, w, h, primary ? C_GOLD_BTN : C_DARK_BTN);
        // 字級走 LifeButtonFont 規則（向上取整，字高 ≥ 按鈕高三成；舊版 Math.round 會低於三成）
        const lb = makeLabel(btn, 'Title', buttonFontSize(h, this.minFont()), primary ? C_INK : C_TEXT);
        lb.string = title;
        lb.overflow = Label.Overflow.SHRINK;
        placeBox(lb.node, 0, 0, w, h);
        btn.on(Node.EventType.TOUCH_END, onTap);
    }

    /** 最小字級：手機直拿時約 12px（短邊的 3.1%） */
    protected minFont(): number {
        return Math.min(this.w, this.h) * 0.031;
    }

    /** 圓角方塊（按鈕與卡片共用） */
    protected round(name: string, x: number, y: number, w: number, h: number, fill: Color): Node {
        const n = newUiNode(name, this.content);
        placeBox(n, x, y, w, h);
        const g = n.addComponent(Graphics);
        g.fillColor = fill;
        g.roundRect(0, 0, w, h, Math.min(w, h, Math.min(this.w, this.h) * 0.08) * 0.22);
        g.fill();
        return n;
    }

    /** 插圖／頭像：貼圖只載一次，整頁關掉才放掉；沒圖就留空 */
    protected picture(path: string | null, x: number, y: number, size: number): void {
        if (!path) return;
        const holder = newUiNode('Picture', this.content);
        const apply = (tex: Texture2D): void => {
            if (!holder.isValid) return;
            const frame = new SpriteFrame();
            frame.texture = tex;
            const sprite = holder.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            const art = cropFace(frame, path, tex);
            sprite.spriteFrame = frame;
            const k = size / Math.max(art.width, art.height);
            placeBox(holder, x + (size - art.width * k) / 2, y + (size - art.height * k) / 2, art.width * k, art.height * k);
        };
        const cached = this.textures.get(path);
        if (cached) { apply(cached); return; }
        resources.load(path, Texture2D, (err, tex) => {
            if (err || !tex || !this.root.isValid) return;
            if (!this.textures.get(path)) { tex.addRef(); this.textures.set(path, tex); }
            apply(tex);
        });
    }
}
