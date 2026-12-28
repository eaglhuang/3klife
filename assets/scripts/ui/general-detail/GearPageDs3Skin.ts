// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；橫拿寶頁換材質（PROG-2-12783）
/**
 * GearPageDs3Skin — 把 GearPageDs3Art 的表套到橫拿 DS3 畫面上，離開寶頁時還原。
 * 只改底圖與字色；節點、資料流、點擊都不動，也不加進任何 Layout 容器。
 *
 * Unity 對照：進頁時換一組 Material，離開時換回。
 */
import { Color, Label, Node, Sprite, SpriteFrame, Texture2D, UIOpacity, UITransform, view } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import type { ResourceScope } from '../../core/systems/ResourceScope';
import { GradientBackground } from '../components/GradientBackground';
import { EQUIP_GEAR_NODE_PREFIX } from '../components/character-ds3/EquipBindPathPolicy';
import { hex } from '../mission/MissionScreenBase';
import { GEAR_PAGE_ART, GEAR_PAGE_INK, gearPageSurfaces, lockedGearSlots, wantsGearPageSkin, type GearPageArt } from './GearPageDs3Art';

const PLATE_NAME = 'GearPagePlate';
const PAGE_NODE = 'CharacterDs3Main_div_6';
/** 最後一個寶頁離開後等這麼久才還圖：馬上回來不重載 */
export const GEAR_PAGE_KEEP_MS = 20000;

const frames = new Map<string, Promise<SpriteFrame>>();
/** 每個畫面目前這一輪的還原動作 */
const undos = new WeakMap<Node, Array<() => void>>();
const rounds = new WeakMap<Node, number>();
/** 正在用這批圖的畫面；空了才排歸還 */
const users = new Set<Node>();
let scope: ResourceScope | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function releaseArt(): void {
    timer = null;
    for (const made of frames.values()) void made.then((frame) => frame.destroy(), () => undefined);
    frames.clear();
    // 還沒載完的，範圍關掉後載到會自己歸還
    scope?.dispose();
    scope = null;
}

function setUsing(root: Node, using: boolean): void {
    if (using) users.add(root); else if (!users.delete(root)) return;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    if (!users.size && scope) timer = setTimeout(releaseArt, GEAR_PAGE_KEEP_MS);
}

function frameOf(art: GearPageArt): Promise<SpriteFrame> {
    const key = `${art.path}|${art.x}|${art.y}`;
    let found = frames.get(key);
    if (!found) {
        const own = scope ??= services().resource.scope('GearPage');
        found = own.load<Texture2D>(art.path.replace(/\/texture$/, ''), 'texture').then((lease) => {
            if (!lease || own.disposed) throw new Error('gear page art released');
            const frame = new SpriteFrame();
            // 進了動態合圖會佔著合圖空間、還掉也收不回
            frame.packable = false;
            frame.texture = lease.asset;
            frame.insetLeft = frame.insetRight = art.x;
            frame.insetTop = frame.insetBottom = art.y;
            return frame;
        });
        frames.set(key, found);
        found.catch(() => { if (frames.get(key) === found) frames.delete(key); });
    }
    return found;
}

function findByName(root: Node, name: string): Node | null {
    if (root.name === name) return root;
    for (const child of root.children) {
        const found = findByName(child, name);
        if (found) return found;
    }
    return null;
}

/** 節點本身換底圖；回傳還原動作 */
function paint(node: Node, frame: SpriteFrame): () => void {
    const gradient = node.getComponent(GradientBackground);
    if (gradient) {
        gradient.setArtFrame(frame);
        // 疊在上面的漸層層用透明度藏起來：停用節點會讓版面重排
        const layers = node.children.filter((child) => child.name.startsWith('__bgLayer_'))
            .map((child) => child.getComponent(UIOpacity) ?? child.addComponent(UIOpacity));
        layers.forEach((layer) => { layer.opacity = 0; });
        return () => {
            if (gradient.isValid) gradient.setArtFrame(null);
            layers.forEach((layer) => { if (layer.isValid) layer.opacity = 255; });
        };
    }
    // 沒有底圖的容器（區塊標題列）：直接在節點上掛 Sprite
    const own = node.getComponent(Sprite);
    const sprite = own ?? node.addComponent(Sprite);
    if (!sprite) return () => undefined;
    const before = { frame: sprite.spriteFrame, type: sprite.type, enabled: sprite.enabled };
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.type = Sprite.Type.SLICED;
    sprite.spriteFrame = frame;
    sprite.enabled = true;
    return () => {
        if (!sprite.isValid) return;
        sprite.spriteFrame = before.frame;
        sprite.type = before.type;
        sprite.enabled = own ? before.enabled : false;
    };
}

function recolor(node: Node, color: Color): Array<() => void> {
    return node.getComponentsInChildren(Label).map((label) => {
        const before = label.color.clone();
        label.color = color;
        return () => { if (label.isValid) label.color = before; };
    });
}

/** 右欄的寶藍底＋金鈦框：插在右欄之前、掛在沒有 Layout 的上層，不影響版面 */
function addPlate(page: Node, bg: SpriteFrame, edge: SpriteFrame): () => void {
    const parent = page.parent;
    const size = page.getComponent(UITransform);
    if (!parent || !size) return () => undefined;
    const layer = (name: string, frame: SpriteFrame, type: typeof Sprite.Type.SIMPLE | typeof Sprite.Type.SLICED): Node => {
        const node = new Node(name);
        node.layer = page.layer;
        parent.insertChild(node, page.getSiblingIndex());
        const ui = node.addComponent(UITransform);
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.type = type;
        sprite.spriteFrame = frame;
        ui.setAnchorPoint(size.anchorX, size.anchorY);
        ui.setContentSize(size.width, size.height);
        node.setPosition(page.position);
        return node;
    };
    const plates = [layer(PLATE_NAME, bg, Sprite.Type.SIMPLE), layer(`${PLATE_NAME}Edge`, edge, Sprite.Type.SLICED)];
    return () => plates.forEach((node) => { if (node.isValid) { node.removeFromParent(); node.destroy(); } });
}

function restore(root: Node): void {
    const list = undos.get(root);
    undos.delete(root);
    list?.reverse().forEach((undo) => undo());
}

/** 關頁或銷毀：畫面還原並交出使用權 */
export function dropGearPageSkin(root: Node): void {
    rounds.set(root, (rounds.get(root) ?? 0) + 1);
    if (root.isValid) restore(root); else undos.delete(root);
    setUsing(root, false);
}

/** 切分頁後呼叫：橫拿的寶頁套材質，其他情況還原 */
export function syncGearPageSkin(root: Node, tab: string): void {
    const round = (rounds.get(root) ?? 0) + 1;
    rounds.set(root, round);
    restore(root);
    const size = view.getVisibleSize();
    const wantsSkin = wantsGearPageSkin(tab, size.width, size.height);
    setUsing(root, wantsSkin);
    if (!wantsSkin) return;
    const locked = lockedGearSlots((slot) => findByName(root, EQUIP_GEAR_NODE_PREFIX + slot)?.getComponentInChildren(Label)?.string ?? '');
    const surfaces = gearPageSurfaces(locked);
    const wanted = surfaces.map((surface) => GEAR_PAGE_ART[surface.art]);
    void Promise.all([GEAR_PAGE_ART.pageBg, GEAR_PAGE_ART.pageEdge, ...wanted].map(frameOf)).then(([bg, edge, ...loaded]) => {
        // 載入期間又切了分頁就不套
        if (!root.isValid || rounds.get(root) !== round) return;
        const list: Array<() => void> = [];
        // 先登記再逐項套：中途出錯，離開分頁時已套的照樣能還原
        undos.set(root, list);
        const page = findByName(root, PAGE_NODE);
        if (page) list.push(addPlate(page, bg, edge));
        surfaces.forEach((surface, i) => {
            const node = findByName(root, surface.node);
            if (!node) return;
            list.push(paint(node, loaded[i]));
            if (surface.ink) list.push(...recolor(node, hex(GEAR_PAGE_INK[surface.ink])));
        });
    }).catch(() => undefined); // 貼圖載不到就維持原樣
}
