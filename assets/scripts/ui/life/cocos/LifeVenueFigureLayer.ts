/**
 * LifeVenueFigureLayer.ts — 店內全身小人層（PROG-2-12532）
 *
 *  - 進店（非大街）時，在場景底圖上依站位放武將的 Q 版全身圖：近大遠小、近的蓋住遠的（站位與縮放見 LifeVenueSlots）。
 *  - 沒有 Q 版圖的人不畫（呼叫端改列左側頭像欄），所以缺圖不會壞畫面。
 *  - 每個人腳下有一片影子，站在地上才不會像浮著。
 *  - 點小人回呼 onTap(id)；觸控要 TOUCH_START 與 TOUCH_END 都接，否則點擊會穿到底下的場景。
 *  - 節點每次 show 重建，hide 時釋放貼圖引用；show 以 token 擋掉過時的非同步載入。
 */
import { Color, Graphics, Node, resources, Sprite, SpriteFrame, Texture2D } from 'cc';
import { makeBox, newUiNode, placeBox } from './LifeUiKit';
import { placeVenueFigures, type VenueSlotsFile } from '../LifeVenueSlots';

export interface VenueFigureEntry {
    /** 場景內角色 id（點擊回呼用） */
    readonly id: string;
    /** Q 版全身圖 resources 路徑（不含副檔名）；呼叫端已確認存在 */
    readonly path: string;
    /** 同一人用於排序的穩定鍵（真實武將 id） */
    readonly sortKey: string;
}

export interface VenueFigureRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export class LifeVenueFigureLayer {
    private readonly root: Node;
    private token = 0;
    private textures: Texture2D[] = [];

    constructor(parent: Node) {
        this.root = newUiNode('VenueFigures', parent);
        this.root.active = false;
    }

    /** 回傳實際會畫的角色 id（其餘由呼叫端列進頭像欄） */
    public show(venueId: string, entries: readonly VenueFigureEntry[], rect: VenueFigureRect, portrait: boolean, slots: VenueSlotsFile, onTap: (id: string) => void): string[] {
        this.hide();
        if (entries.length === 0) return [];
        const bySortKey = new Map(entries.map((e) => [e.sortKey, e]));
        const placed = placeVenueFigures(slots, venueId, entries.map((e) => e.sortKey), portrait);
        if (placed.length === 0) return [];
        const token = ++this.token;
        this.root.active = true;
        const shown: string[] = [];
        for (const p of placed) {
            const e = bySortKey.get(p.id);
            if (!e) continue;
            shown.push(e.id);
            const fh = p.heightFrac * rect.h;
            const node = makeBox(this.root, `Fig_${e.id}`, new Color(255, 255, 255, 255));
            node.active = false;
            const cx = rect.x + p.x * rect.w;
            const footY = rect.y + (1 - p.y) * rect.h;
            node.setSiblingIndex(p.order);
            node.on(Node.EventType.TOUCH_START, () => undefined);
            node.on(Node.EventType.TOUCH_END, () => onTap(e.id));
            resources.load(`${e.path}/texture`, Texture2D, (err, tex) => {
                if (err || !tex || token !== this.token || !node.isValid) return;
                tex.addRef();
                this.textures.push(tex);
                const f = new SpriteFrame();
                f.texture = tex;
                node.getComponent(Sprite)!.spriteFrame = f;
                const aspect = tex.width > 0 && tex.height > 0 ? tex.width / tex.height : 0.5;
                const fw = fh * aspect;
                // 腳底置中對齊站位點（節點原點在左下）
                placeBox(node, cx - fw / 2, footY, fw, fh);
                // 影子要在自己腳下、又不能蓋到比較遠的人：排在自己正前一格
                const shadow = newUiNode(`Shadow_${e.id}`, this.root);
                const g = shadow.addComponent(Graphics);
                g.fillColor = new Color(0, 0, 0, 95);
                g.ellipse(0, 0, fh * 0.24, fh * 0.055);
                g.fill();
                shadow.setPosition(cx, footY + fh * 0.02, 0);
                shadow.setSiblingIndex(node.getSiblingIndex());
                node.active = true;
            });
        }
        return shown;
    }

    public hide(): void {
        this.token++;
        this.root.active = false;
        for (const c of this.root.children.slice()) c.destroy();
        for (const t of this.textures) t.decRef();
        this.textures = [];
    }

    public destroy(): void {
        this.hide();
        if (this.root.isValid) this.root.destroy();
    }

    /** 只給測試／除錯：目前層內節點數 */
    public get nodeCount(): number { return this.root.children.length; }

    public get contentNode(): Node { return this.root; }
}
