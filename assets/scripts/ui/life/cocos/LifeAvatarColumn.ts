// @spec-source → 生活圈美術方案-1220 方案 A 左側頭像欄；PROG-2-12761
/**
 * LifeAvatarColumn — 畫面左側的方形頭像欄（金框、下方名字）
 *
 * 放「在場但沒有全身圖」或「站位已滿」的武將；點頭像與點場景裡的小人走同一個流程。
 * 觸控 TOUCH_START 與 TOUCH_END 都接，避免點擊穿到底下的場景。
 */
import { Color, Label, Node, resources, SpriteFrame, Sprite, Texture2D } from 'cc';
import { avatarColumnPage } from '../LifeStreetFigure';
import { hexToColor, makeBox, makeLabel, newUiNode, onTapButton, placeBox, fitLabel } from './LifeUiKit';

export interface AvatarColumnEntry {
    readonly id: string;
    readonly name: string;
    /** 頭像貼圖路徑（含 /texture）；null＝只顯示名字首字 */
    readonly head: string | null;
}

const FRAME = hexToColor('C9A24B');
const PLATE = hexToColor('3A2A1C');
const TEXT = hexToColor('FFF3D6');

export class LifeAvatarColumn {
    private readonly root: Node;
    private token = 0;
    private page = 0;
    private textures: Texture2D[] = [];
    private entries: readonly AvatarColumnEntry[] = [];
    private onTap: (id: string) => void = () => undefined;
    private w = 0;
    private h = 0;

    constructor(parent: Node) {
        this.root = newUiNode('LifeAvatarColumn', parent);
        this.root.active = false;
    }

    public show(entries: readonly AvatarColumnEntry[], w: number, h: number, onTap: (id: string) => void): void {
        const same = entries.length === this.entries.length && entries.every((e, i) => e.id === this.entries[i].id);
        if (!same) this.page = 0;
        this.entries = entries;
        this.onTap = onTap;
        this.w = w;
        this.h = h;
        this.render();
    }

    public hide(): void {
        this.clear();
        this.root.active = false;
        this.entries = [];
    }

    public get contentNode(): Node { return this.root; }

    private clear(): void {
        this.token++;
        for (const c of this.root.children.slice()) c.destroy();
        for (const t of this.textures) t.decRef();
        this.textures = [];
    }

    private render(): void {
        this.clear();
        const { w, h } = this;
        if (this.entries.length === 0 || w <= 0 || h <= 0) { this.root.active = false; return; }
        this.root.active = true;
        const portrait = h > w;
        const size = portrait ? w * 0.13 : h * 0.105;
        const nameH = size * 0.3;
        const step = size + nameH + size * 0.12;
        // 上緣避開頂欄與找人提示，下緣避開奇遇卡與按鈕列
        const top = h / 2 - h * (portrait ? 0.19 : 0.21);
        const bottom = -h / 2 + h * (portrait ? 0.2 : 0.18);
        const capacity = Math.max(1, Math.floor((top - bottom) / step));
        const { items, rest } = avatarColumnPage(this.entries, capacity, this.page);
        const x = -w / 2 + w * 0.012;
        items.forEach((e, i) => this.tile(e, x, top - step * i - size, size, nameH));
        if (rest > 0) {
            const y = top - step * items.length - size * 0.6;
            const more = makeBox(this.root, 'More', PLATE);
            placeBox(more, x, y, size, size * 0.6);
            const lb = makeLabel(more, 'Text', Math.round(size * 0.3), TEXT);
            lb.string = `+${rest}`;
            fitLabel(lb, size, size * 0.6, 2);
            onTapButton(more, () => { this.page++; this.render(); });
        }
    }

    private tile(e: AvatarColumnEntry, x: number, y: number, size: number, nameH: number): void {
        const pad = Math.max(2, size * 0.04);
        const frame = makeBox(this.root, `Head_${e.id}`, FRAME);
        placeBox(frame, x, y - nameH, size, size + nameH);
        const plate = makeBox(frame, 'Plate', PLATE);
        placeBox(plate, pad, pad, size - pad * 2, size + nameH - pad * 2);
        const name: Label = makeLabel(frame, 'Name', Math.round(nameH * 0.72), TEXT);
        name.string = e.name;
        name.overflow = Label.Overflow.SHRINK;
        fitLabel(name, size, nameH, pad);
        const side = size - pad * 2;
        const initial = makeLabel(frame, 'Initial', Math.round(size * 0.5), TEXT);
        initial.string = Array.from(e.name)[0] ?? '';
        fitLabel(initial, size, side, 0);
        initial.node.setPosition(0, nameH, 0);
        onTapButton(frame, () => this.onTap(e.id));
        if (!e.head) return;
        const token = this.token;
        resources.load(e.head, Texture2D, (err, tex) => {
            if (err || !tex || token !== this.token || !frame.isValid) return;
            tex.addRef();
            this.textures.push(tex);
            const f = new SpriteFrame();
            f.texture = tex;
            const img = makeBox(frame, 'Img', new Color(255, 255, 255, 255), f);
            img.getComponent(Sprite)!.spriteFrame = f;
            placeBox(img, pad, nameH, side, side);
            initial.node.active = false;
        });
    }
}
