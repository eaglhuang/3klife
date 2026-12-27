/**
 * LifeVenueRosterRailView — 大街與店內的方形大頭照欄（排版與捲動見 LifeVenueRosterRail）
 *
 *  - 固定 6 格節點，捲動時只換格子裡的人；拖動中的節點不會被刪掉，手勢才不會斷。
 *  - 照片是方形原圖，沒載到圖時顯示名字第一個字，不留白塊。
 *  - 貼圖自己借（addRef）自己還（decRef）：不再顯示的人、hide、destroy 都會還。
 * Unity 對照：一個 code-first 的 ScrollRect，格子是物件池。
 */
import { Color, EventTouch, Label, Node, resources, Sprite, SpriteFrame, Texture2D } from 'cc';
import { ROSTER_RAIL_MAX, rosterRailLayout, RosterRailScroll, type RailRect, type RosterRailView } from '../LifeVenueRosterRail';
import { getWhiteFrame, makeBox, makeLabel, newUiNode, onTapButton, placeBox, cropFace } from './LifeUiKit';

/** avatarPath：resources 路徑，結尾有沒有 /texture 都可以 */
/** badge：選填角落小標（已翻譯好的字），例如借來父母臉時的「子」 */
export interface RosterRailItem { readonly id: string; readonly name: string; readonly avatarPath: string; readonly badge?: string }

const FRAME = new Color(196, 154, 82, 255);
const FACE_BG = new Color(226, 200, 132, 255);
const WHITE = new Color(255, 255, 255, 255);
const NAME_BG = new Color(30, 20, 14, 225);
const NAME_TEXT = new Color(255, 244, 214, 255);

interface Cell { node: Node; bg: Node; initial: Label; face: Node; nameBg: Node; name: Label; badge: Node; badgeText: Label; path: string }

export class LifeVenueRosterRailView {
    private readonly root: Node;
    private readonly cells: Cell[] = [];
    private readonly prev: Node;
    private readonly next: Node;
    private readonly scroll = new RosterRailScroll();
    private readonly frames = new Map<string, { tex: Texture2D; frame: SpriteFrame }>();
    private readonly loading = new Set<string>();
    private items: readonly RosterRailItem[] = [];
    private itemsKey = '';
    private slots: readonly RailRect[] = [];
    private portrait = false;
    private onTap: (id: string) => void = () => undefined;
    private arrows: readonly RailRect[] = [];
    private dead = false;

    public constructor(parent: Node) {
        this.root = newUiNode('VenueRosterRail', parent);
        for (let i = 0; i < ROSTER_RAIL_MAX; i++) this.cells.push(this.buildCell(i));
        this.prev = this.buildArrow('RailPrev', -1);
        this.next = this.buildArrow('RailNext', 1);
        this.root.active = false;
    }

    /** 可重複呼叫；同一批人會留在原本捲到的位置 */
    public show(items: readonly RosterRailItem[], view: RosterRailView, onTap: (id: string) => void): void {
        if (this.dead) return;
        if (items.length === 0) { this.hide(); return; }
        const key = items.map((i) => i.id).join('|');
        if (key !== this.itemsKey || view.portrait !== this.portrait) this.scroll.reset();
        this.itemsKey = key;
        this.items = items;
        this.portrait = view.portrait;
        this.onTap = onTap;
        const lay = rosterRailLayout(items.length, view);
        this.slots = lay.slots;
        this.scroll.setRange(items.length, lay.slots.length, lay.step);
        this.cells.forEach((cell, i) => {
            const r = lay.slots[i];
            cell.node.active = r !== undefined;
            if (r) this.placeCell(cell, r, lay.nameH);
        });
        this.placeArrow(this.prev, lay.prev);
        this.placeArrow(this.next, lay.next);
        this.arrows = [lay.prev, lay.next].filter((r): r is RailRect => r !== null);
        this.root.active = true;
        this.refresh();
    }

    /** 這個位置是哪個人的頭像格（畫面中心為原點）；箭頭、空格、欄位收起時回 null */
    public pickAt(x: number, y: number): string | null {
        if (this.dead || !this.root.isValid || !this.root.active) return null;
        const i = this.slots.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
        return i < 0 ? null : this.items[this.scroll.offset + i]?.id ?? null;
    }

    /** 看得到的格與箭頭佔的框（畫面中心為原點）；欄位收起時是空的 */
    public rects(): readonly RailRect[] {
        if (this.dead || !this.root.isValid || !this.root.active) return [];
        return this.slots.concat(this.arrows);
    }

    /** 這個位置是捲動箭頭 */
    public onArrow(x: number, y: number): boolean {
        if (this.dead || !this.root.isValid || !this.root.active) return false;
        return this.arrows.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    }

    public hide(): void {
        if (this.root.isValid) this.root.active = false;
        this.items = [];
        this.itemsKey = '';
        this.scroll.reset();
        this.releaseExcept(new Set());
    }

    public destroy(): void {
        if (this.dead) return;
        this.hide();
        this.dead = true;
        if (this.root.isValid) this.root.destroy();
    }

    private buildCell(index: number): Cell {
        const node = makeBox(this.root, `RailCell_${index}`, FRAME);
        const bg = makeBox(node, 'FaceBg', FACE_BG);
        const initial = makeLabel(node, 'Initial', 48, new Color(90, 56, 26, 255));
        const face = makeBox(node, 'Face', WHITE);
        const nameBg = makeBox(node, 'NameBg', NAME_BG);
        const name = makeLabel(node, 'Name', 28, NAME_TEXT);
        const badge = makeBox(node, 'Badge', new Color(150, 38, 28, 245));
        const badgeText = makeLabel(badge, 'Text', 20, NAME_TEXT);
        // START 也要接，否則點擊會穿到底下的場景
        node.on(Node.EventType.TOUCH_START, (e: EventTouch) => { this.scroll.begin(this.posOf(e)); });
        node.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => { if (this.scroll.move(this.posOf(e))) this.refresh(); });
        node.on(Node.EventType.TOUCH_CANCEL, () => { this.scroll.cancel(); });
        node.on(Node.EventType.TOUCH_END, () => {
            const item = this.items[this.scroll.offset + index];
            if (this.scroll.end() && item) this.onTap(item.id);
        });
        return { node, bg, initial, face, nameBg, name, badge, badgeText, path: '' };
    }

    private buildArrow(name: string, dir: -1 | 1): Node {
        const node = makeBox(this.root, name, new Color(48, 34, 24, 235));
        makeLabel(node, 'Text', 30, NAME_TEXT);
        onTapButton(node, () => { if (this.scroll.scrollBy(dir)) this.refresh(); });
        return node;
    }

    private posOf(e: EventTouch): number {
        const p = e.getUILocation();
        return this.portrait ? -p.x : p.y;
    }

    private placeCell(cell: Cell, r: RailRect, nameH: number): void {
        const b = Math.max(3, r.w * 0.025);
        const inner = r.w - b * 2;
        placeBox(cell.node, r.x, r.y, r.w, r.h);
        placeBox(cell.bg, b, b, inner, inner);
        placeBox(cell.face, b, b, inner, inner);
        placeBox(cell.nameBg, b, b, inner, nameH);
        this.placeText(cell.initial, b, b + nameH, inner, inner - nameH, r.w * 0.42);
        this.placeText(cell.name, b, b, inner, nameH, nameH * 0.78);
        // 角落小標：貼在照片右上角
        const d = Math.max(22, r.w * 0.26);
        placeBox(cell.badge, r.w - d - b * 2, r.h - d - b * 2, d, d);
        this.placeText(cell.badgeText, 0, 0, d, d, d * 0.7);
    }

    private placeArrow(node: Node, r: RailRect | null): void {
        node.active = r !== null;
        if (!r) return;
        placeBox(node, r.x, r.y, r.w, r.h);
        const label = node.getChildByName('Text')!.getComponent(Label)!;
        const back = node === this.prev;
        label.string = this.portrait ? (back ? '◀' : '▶') : (back ? '▲' : '▼');
        this.placeText(label, 0, 0, r.w, r.h, Math.min(r.w, r.h) * 0.6);
    }

    private placeText(lb: Label, x: number, y: number, w: number, h: number, size: number): void {
        lb.fontSize = Math.round(size);
        lb.lineHeight = Math.round(size * 1.15);
        placeBox(lb.node, x, y, w, h);
    }

    private refresh(): void {
        const wanted = new Set<string>();
        this.slots.forEach((_, i) => {
            const item = this.items[this.scroll.offset + i];
            const cell = this.cells[i];
            if (!item) { cell.path = ''; cell.badge.active = false; return; }
            cell.badge.active = !!item.badge;
            cell.badgeText.string = item.badge ?? '';
            cell.path = item.avatarPath.replace(/\/(texture|spriteFrame)$/, '');
            cell.name.string = item.name;
            cell.initial.string = item.name.slice(0, 1);
            wanted.add(cell.path);
        });
        for (let i = this.slots.length; i < this.cells.length; i++) this.cells[i].path = '';
        this.paintFaces();
        this.releaseExcept(wanted);
        for (const path of wanted) this.load(path);
        // 到頭的箭頭變淡，不收起，欄位才不會跳動
        this.prev.getComponent(Sprite)!.color = new Color(48, 34, 24, this.scroll.canPrev ? 235 : 90);
        this.next.getComponent(Sprite)!.color = new Color(48, 34, 24, this.scroll.canNext ? 235 : 90);
    }

    private paintFaces(): void {
        // 根節點已銷毀時不碰子節點（只留下資料，畫面已不存在）
        if (!this.root.isValid) return;
        for (const cell of this.cells) {
            const got = this.frames.get(cell.path);
            cell.face.active = got !== undefined;
            cell.initial.node.active = got === undefined; // 頭像多半去背，字會從後面透出來
            cell.face.getComponent(Sprite)!.spriteFrame = got?.frame ?? getWhiteFrame();
        }
    }

    private load(path: string): void {
        if (!path || this.frames.has(path) || this.loading.has(path)) return;
        this.loading.add(path);
        resources.load(`${path}/texture`, Texture2D, (err, tex) => {
            this.loading.delete(path);
            // 載完時已經捲走、收起或銷毀：不借，留著名字的第一個字
            if (err || !tex || this.dead || !this.cells.some((c) => c.path === path)) return;
            tex.addRef();
            const frame = new SpriteFrame();
            frame.texture = tex;
            cropFace(frame, path, tex);
            this.frames.set(path, { tex, frame });
            this.paintFaces();
        });
    }

    private releaseExcept(keep: ReadonlySet<string>): void {
        if (keep.size === 0) for (const cell of this.cells) cell.path = '';
        const drop = Array.from(this.frames.entries()).filter(([path]) => !keep.has(path));
        if (drop.length === 0) return;
        for (const [path] of drop) this.frames.delete(path);
        this.paintFaces();
        for (const [, { tex, frame }] of drop) { frame.destroy(); tex.decRef(); }
    }
}
