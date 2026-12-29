/**
 * LifePageBase — 生活圈整頁共用的底：全螢幕底色、頂列、框、字、鈕、圖（貼圖整頁只載一次，關頁放掉）
 */
import { Color, Graphics, Label, Node, resources, Sprite, SpriteFrame, Texture2D, Vec2 } from 'cc';
import { makeBox, makeLabel, newUiNode, placeBox, cropFace } from './LifeUiKit';
import { buttonFontSize } from '../LifeButtonFont';
import { LifeStreetTopBar } from './LifeStreetTopBar';
import type { Translate } from './LifePanelView';
import { MaterialPlate } from '../../components/MaterialPlate';
import { LOBBY_MATERIAL } from '../../core/LobbyMaterialSkin';

// 白瓷色值：LobbyMaterialSkin.ts 只匯出材質 id（LOBBY_MATERIAL），沒有色值常數，故色值仍為字面值，出處如下：
// assets/resources/ui-spec/skins/premium-kit-default.json:186（/kit/materials/porcelain，inks、panel 區）；
// tools_node/bake-porcelain-atlas.py:112-113（primary 釉 #5cb3c9→#1f6f8e、secondary #eef3ec→#b9d0c8）
export const C_PAPER = new Color(255, 250, 240, 255);   // porcelain main ink #FFFAF0
export const C_BG = new Color(244, 247, 241, 255);      // panel_porcelain 上緣 #f4f7f1
export const C_EDGE = new Color(31, 111, 142, 255);     // primary 釉深端 #1f6f8e（字與邊框共用）
export const C_CARD = new Color(220, 233, 227, 255);    // panel_porcelain 下緣 #dce9e3
export const C_PICK_EDGE = new Color(31, 111, 142, 255); // #1f6f8e
export const C_PICK = new Color(185, 208, 200, 255);    // secondary 下緣 #b9d0c8（選中）
export const C_MAIN_BTN = new Color(31, 111, 142, 255); // 大廳主鈕（primary 釉深端 #1f6f8e）
export const C_MAIN_INK = new Color(255, 250, 240, 255); // 大廳主鈕字 #FFFAF0
export const C_MAIN_RIM = new Color(15, 66, 86, 255);    // 大廳主鈕字描邊／陰影 #0F4256（porcelain main shadow）
export const C_MAIN_FACE_MID = new Color(62, 145, 172, 255); // 大廳主鈕面中段：celadon 釉 #5cb3c9→#1f6f8e 線性 50%（#3e91ac）
export const C_SUB_BTN = new Color(220, 233, 227, 255); // 次鈕底 #dce9e3
export const C_TEXT = new Color(23, 68, 90, 255);       // porcelain sub ink #17445A
export const C_SUB = new Color(23, 68, 90, 255);        // #17445A
export const C_TITLE = new Color(15, 66, 86, 255);      // porcelain main shadow #0F4256
export const C_INK = new Color(23, 68, 90, 255);        // #17445A

/** 主鈕字照大廳 main 鈕（MaterialPlate._engrave，MaterialPlate.ts:198-209；RIM_WIDTH=3 於 :20）：粗體、描邊 #0F4256 寬 3、陰影 #0F4256 偏移 (0,2) 不模糊。缺圖也保留。LifePageBase.button 與 LifeProfilePage 膠囊共用。 */
export function engraveMainLabel(lb: Label): void {
    lb.isBold = true;
    lb.enableOutline = true;
    lb.outlineColor = C_MAIN_RIM;
    lb.outlineWidth = 3;
    lb.enableShadow = true;
    lb.shadowColor = C_MAIN_RIM;
    lb.shadowOffset = new Vec2(0, 2);
    lb.shadowBlur = 0;
}

export abstract class LifePageBase {
    public readonly root: Node;
    protected content: Node | null = null;
    private readonly textures = new Map<string, Texture2D>();

    protected constructor(parent: Node, name: string, protected readonly w: number, protected readonly h: number, private readonly i18n: Translate) {
        this.root = newUiNode(name, parent);
        const bg = makeBox(this.root, 'Bg', C_BG);
        placeBox(bg, -w / 2, -h / 2, w, h);
        // 底板套大廳 porcelain 的 panel 區（缺圖時保留上面的純色 C_BG）
        MaterialPlate.attach(bg, { kind: 'panel', material: LOBBY_MATERIAL });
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
        const btn = this.round(name, x, y, w, h, primary ? C_MAIN_BTN : C_SUB_BTN);
        // 字級走 LifeButtonFont 規則（向上取整，字高 ≥ 按鈕高三成；舊版 Math.round 會低於三成）
        const lb = makeLabel(btn, 'Title', buttonFontSize(h, this.minFont()), primary ? C_MAIN_INK : C_INK);
        lb.string = title;
        lb.overflow = Label.Overflow.SHRINK;
        placeBox(lb.node, 0, 0, w, h);
        if (primary) engraveMainLabel(lb);
        btn.on(Node.EventType.TOUCH_END, onTap);
        // 主鈕照搬大廳 main 鈕：porcelain 釉面＋字描邊／陰影（缺圖時留著上面的純色 C_MAIN_BTN）。先掛觸控，再換皮。
        if (primary) MaterialPlate.attach(btn, { kind: 'main', material: LOBBY_MATERIAL });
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
