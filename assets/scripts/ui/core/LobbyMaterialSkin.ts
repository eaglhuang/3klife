// @spec-source → 見 docs/cross-reference-index.md
/**
 * LobbyMaterialSkin — which lobby nodes wear the lobby material, and the resource icons.
 * The lobby decides its own material here; change LOBBY_MATERIAL to reskin it.
 */
import { Button, Color, Label, Layout, Node, Rect, Size, Sprite, SpriteFrame, UITransform, Vec2, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { MaterialPlate, MaterialPlateOptions } from '../components/MaterialPlate';
import { PlateRow } from '../components/PlateRow';
import { premiumSprite, PremiumKit } from '../components/PremiumKit';
import { SolidBackground } from '../components/SolidBackground';
import { MISSION_ICON_SHEET_PATH, missionIconRect, MissionIcon } from '../mission/MissionIconModel';
import {
    hexToRgb, isPorcelainReskinScreen, isReskinBackdropName, MaterialSpec, reskinButtonKind, reskinColorRole, reskinKeepChild, reskinLabelInk, reskinLabelNeedsInk, RESKIN_MATERIAL, setMaterialScope,
} from './MaterialPlateLogic';
import { findUcufNode } from './UcufNodeLookup';
import { SEASON_PLATE_HIT_NODE } from './SeasonPlateHit';

export const LOBBY_MATERIAL = 'porcelain';

const DOCK_IDS = ['sortie', 'generals', 'domestic', 'training', 'shop'];
const HEADER_NODES = ['LobbyHallScreen_div_4', 'LobbyHallScreen_div_8'];
/** Resource chip → its character label and the existing icon that replaces it. */
const CHIPS: ReadonlyArray<readonly [string, string, MissionIcon]> = [
    ['LobbyHallScreen_div_12', 'LobbyHallScreen_b_1', 'gold'],
    ['LobbyHallScreen_silver_chip', 'LobbyHallScreen_silver_name', 'silver'],
    ['LobbyHallScreen_div_13', 'LobbyHallScreen_b_2', 'gems'],
    ['LobbyHallScreen_div_14', 'LobbyHallScreen_b_3', 'grain'],
    ['LobbyHallScreen_div_15', 'LobbyHallScreen_b_4', 'troops'],
];
const ICON_SIZE = 44;
/** Space kept between the capsule rim and its content. */
const CHIP_PAD = 18;
const CHIP_GAP = 6;
const NARROW_CHIP = 210;
/** 橫拿瀏海機的格子更窄：圖示再小一點、內距再收 */
const TIGHT_CHIP = 190;
/** 44 css px on a 375 wide phone, in design units. */
const MIN_TOUCH = 128;
const visualHeights = new WeakMap<Node, number>();

/** Dresses one lobby node (the host of the screen decides the material). */
export function dressLobbyNode(node: Node | null | undefined, options: MaterialPlateOptions): MaterialPlate | null {
    if (!node) return null;
    setMaterialScope(node, LOBBY_MATERIAL);
    return MaterialPlate.attach(node, options);
}

export function byName(root: Node, name: string): Node | null {
    if (root.name === name) return root;
    for (const child of root.children) {
        const hit = byName(child, name);
        if (hit) return hit;
    }
    return null;
}

/** Dock, advance-season, header panels, resource chips and the portrait side buttons. Safe to repeat. */
export function dressLobbyHall(screenRoot: Node): void {
    for (const id of DOCK_IDS) {
        dressLobbyNode(findUcufNode(screenRoot, `lobby-hall-screen.dock-${id}`), {
            kind: id === 'sortie' ? 'main' : 'bare', keep: ['PortraitDockBadge'],
        });
    }
    // One continuous seat under the five dock buttons.
    const sortie = findUcufNode(screenRoot, 'lobby-hall-screen.dock-sortie');
    dressRow(findUcufNode(screenRoot, 'lobby-hall-screen.dock'), { kind: 'plate', padX: 2, solid: sortie ? [sortie.name] : [] });
    dressLobbyNode(findUcufNode(screenRoot, 'lobby-hall-screen.back'), { kind: 'main' });
    // Read-only information must not look like a button: translucent board with a thin gold line.
    for (const name of HEADER_NODES) dressLobbyNode(byName(screenRoot, name), { kind: 'info', keep: ['PortraitLeadAvatar', SEASON_PLATE_HIT_NODE] });
    dressRow(findUcufNode(screenRoot, 'lobby-hall-screen.resource-row'), { kind: 'info', padX: 2, padY: 0 });
    for (const [chipName, labelName, icon] of CHIPS) {
        const chip = byName(screenRoot, chipName);
        dressLobbyNode(chip, { kind: 'bare', keep: ['ResourceIcon'] });
        if (chip) void showResourceIcon(chip, labelName, icon);
    }
    // A rebuilt column can coexist with the destroyed one until the frame ends: dress every match.
    for (const column of screenRoot.children.filter((child) => child.name === 'PortraitHudIcons')) {
        for (const button of column.children) {
            dressLobbyNode(button.getChildByName('Medal'), { kind: 'main' });
            dressLobbyNode(button.getChildByName('Tag'), { kind: 'info' });
        }
    }
}

function dressRow(row: Node | null | undefined, options: Parameters<typeof PlateRow.attach>[1]): void {
    if (!row) return;
    // The plate is added next to the row, so the scope has to sit on the parent.
    if (row.parent) setMaterialScope(row.parent, LOBBY_MATERIAL);
    PlateRow.attach(row, options);
}

const SUB_BUTTONS = [0, 1, 2, 3, 4, 5, 6].map((i) => `BtnSub${i}`);

/** The category sub menu (sortie, generals...): backdrop and its buttons. Safe to call on every refresh. */
export function dressCityHubSubMenu(menu: Node | null | undefined): void {
    if (!menu || menu.getComponent(MaterialPlate)) return;
    // A plate, not the framed panel: the corner frets would sit under the title.
    dressLobbyNode(menu, { kind: 'plate', keep: SUB_BUTTONS });
    for (const name of SUB_BUTTONS) dressLobbyNode(menu.getChildByName(name), { kind: 'sub' });
}

/** The first-year goal banner and its go button. The button's touch box grows to the 44 css px minimum. */
/** artHeight：按鈕畫多高；不給就用版面檔原本的高度 */
export function dressYear1Card(card: Node | null, button: Node | null, artHeight?: number): void {
    dressLobbyNode(card, { kind: 'info', keep: ['BtnY1Next', 'Y1BarTrack'] });
    const size = button?.getComponent(UITransform);
    if (!button || !size) return;
    const visualHeight = artHeight ?? visualHeights.get(button) ?? size.height;
    visualHeights.set(button, visualHeight);
    const widget = button.getComponent(Widget);
    if (widget && size.height < MIN_TOUCH) {
        widget.top -= (MIN_TOUCH - size.height) / 2;
        size.height = MIN_TOUCH;
        widget.updateAlignment();
    }
    dressLobbyNode(button, { kind: 'main', height: visualHeight });
}

/** Swaps the one-character resource label for its icon; the label stays when the icon cannot load. */
async function showResourceIcon(chip: Node, labelName: string, icon: MissionIcon): Promise<void> {
    let source: SpriteFrame | null = null;
    try {
        source = await services().resource.loadSpriteFrame(MISSION_ICON_SHEET_PATH);
    } catch {
        return;
    }
    const caption = chip.isValid ? byName(chip, labelName) : null;
    if (!source?.texture || !caption?.getComponent(Label)) return;
    const cell = missionIconRect(icon);
    const frame = new SpriteFrame();
    frame.reset({
        texture: source.texture, rect: new Rect(cell.x, cell.y, cell.width, cell.height),
        originalSize: new Size(cell.width, cell.height), offset: new Vec2(0, 0), isRotate: false,
    });
    const holder = caption.parent ?? chip;
    const sprite = premiumSprite(holder, 'ResourceIcon');
    sprite.type = Sprite.Type.SIMPLE;
    sprite.spriteFrame = frame;
    caption.active = false;
    padChip(holder, caption, sprite.node);
}

/** Icon or character at the left, value in the rest, both inside the rim. The row layout would undo this. */
function padChip(chip: Node, caption: Node, lead: Node): void {
    const size = chip.getComponent(UITransform);
    const leadBox = lead.getComponent(UITransform);
    if (!size || !leadBox) return;
    const layout = chip.getComponent(Layout);
    if (layout) layout.enabled = false;
    const tight = size.width < TIGHT_CHIP;
    const side = Math.min(tight ? ICON_SIZE - 4 : ICON_SIZE, size.height - 16);
    // 直拿五格排一列（寬 200）：內距收窄，把寬度留給數字
    const pad = tight ? CHIP_PAD / 3 : size.width < NARROW_CHIP ? CHIP_PAD / 2 : CHIP_PAD;
    const left = -size.width * size.anchorX + pad;
    const middle = (0.5 - size.anchorY) * size.height;
    leadBox.setContentSize(side, side);
    lead.setPosition(left + side * leadBox.anchorX, middle, 0);
    const value = chip.children.find((child) => child !== caption && child !== lead && !!child.getComponent(Label));
    const box = value?.getComponent(UITransform);
    const label = value?.getComponent(Label);
    if (!value || !box || !label) return;
    const width = size.width - pad * 2 - side - CHIP_GAP;
    label.overflow = Label.Overflow.SHRINK;
    box.setContentSize(width, box.height);
    value.setPosition(left + side + CHIP_GAP + width * box.anchorX, middle, 0);
}

/** 商城橫屏內容區（shop-main-main 的 MainContainer）的底板：大廳白瓷 panel（issue 5466）。ShopMainHost 預設是 titan，這裡明確指定 porcelain。 */
export const SHOP_MAIN_CONTENT_NODE = 'MainContainer';
const SHOP_MAIN_KEEP_OFFERS = 'ShopOffers';

export function dressShopMainContent(getNode: (name: string) => Node | null): MaterialPlate | null {
    const content = getNode(SHOP_MAIN_CONTENT_NODE);
    if (!content) return null;
    return MaterialPlate.attach(content, { kind: 'panel', material: LOBBY_MATERIAL, keep: [SHOP_MAIN_KEEP_OFFERS] });
}

/* ---- 深色 skin 頁換白瓷（issue 5484）：白名單頁在節點建好後統一換皮，列表重繪、翻頁也跟著換 ---- */

function hasLabelDeep(node: Node): boolean {
    return !!node.getComponent(Label) || node.children.some(hasLabelDeep);
}

/** 掛板時要保留可見的子節點名（頭像等圖）；MaterialPlate 會停用其餘沒有文字的子節點 */
function reskinKeepNames(node: Node): string[] {
    // MaterialPlate 的保留名單對每一層子孫都生效，所以圖在巢狀容器裡也要列進來
    const names: string[] = [];
    const visit = (parent: Node): void => {
        for (const child of parent.children) {
            const color = reskinColorOf(child);
            if (reskinKeepChild({ hasLabel: hasLabelDeep(child), hasImage: !!child.getComponent(Sprite), role: color ? reskinColorRole(color) : null })) names.push(child.name);
            else visit(child);
        }
    };
    visit(node);
    return names;
}

/** 最近的底板種類（往上找第一個掛了 MaterialPlate 的節點）；沒有就 null */
function nearestPlateKind(node: Node): string | null {
    for (let cur: Node | null = node; cur; cur = cur.parent) {
        const plate = cur.getComponent(MaterialPlate);
        if (plate) return plate.plateKind;
    }
    return null;
}

const reskinRootScreen = new WeakMap<Node, string>();
const reskinWatched = new WeakSet<Node>();
const reskinPending = new WeakSet<Node>();

function reskinColorOf(node: Node): { r: number; g: number; b: number } | null {
    const color = node.getComponent(SolidBackground)?.color ?? node.getComponent(Sprite)?.color ?? null;
    return color ? { r: color.r, g: color.g, b: color.b } : null;
}

/** 換皮掛在 root 上：screenId 不在白名單就什麼都不做；呼叫端每次掛載都要給 root 與 screenId。 */
export function dressPorcelainReskin(screenId: string, root: Node | null): Promise<void> {
    if (!root) return Promise.resolve();
    reskinRootScreen.set(root, screenId);
    if (!isPorcelainReskinScreen(screenId)) return Promise.resolve();
    return dressPorcelainReskinNow(screenId, root);
}

async function dressPorcelainReskinNow(screenId: string, root: Node): Promise<void> {
    const kit = await PremiumKit.load();
    if (!kit || !root.isValid) return;
    const spec = kit.material(RESKIN_MATERIAL);
    if (!spec) return;
    reskinVisit(root, root, spec);
}

function reskinVisit(node: Node, root: Node, spec: MaterialSpec): void {
    if (!node.isValid) return;
    watchChildren(node, root);
    const isButton = !!node.getComponent(Button);
    const color = reskinColorOf(node);
    const role = color ? reskinColorRole(color) : null;
    if (role === 'red') {
        // 紅色底可能在按鈕的子節點（標籤背景）：換到按鈕本身，子節點的底由 MaterialPlate 一併隱藏
        const button = isButton ? node : (node.parent?.getComponent(Button) ? node.parent : null);
        if (button && !button.getComponent(MaterialPlate)) MaterialPlate.attach(button, { kind: reskinButtonKind(button.name), material: RESKIN_MATERIAL, keep: reskinKeepNames(button) });
    } else if (role === 'dark' && !isReskinBackdropName(node.name) && !node.getComponent(MaterialPlate)) {
        // 全螢幕遮罩（backdrop）保留暗色，只換卡片與按鈕的底板
        MaterialPlate.attach(node, { kind: 'panel', material: RESKIN_MATERIAL, keep: reskinKeepNames(node) });
    }
    const label = node.getComponent(Label);
    if (label) {
        // 黃字依最近底板換字色；只有黃字被寫回且與底板字色不同時才寫，其餘不碰節點（暗幕上沒有底板則保留原色）
        const inkHex = reskinLabelInk(nearestPlateKind(node), spec);
        const ink = inkHex ? hexToRgb(inkHex) : null;
        if (reskinLabelNeedsInk({ r: label.color.r, g: label.color.g, b: label.color.b }, ink) && inkHex) label.color = Color.fromHEX(new Color(), inkHex);
    }
    for (const child of [...node.children]) reskinVisit(child, root, spec);
}

/** 列表項後來才加進來時重掛一次（同一幀多次加入合併成一次）；節點銷毀時監聽一起消失，不會重複掛。 */
function watchChildren(node: Node, root: Node): void {
    if (reskinWatched.has(node)) return;
    reskinWatched.add(node);
    node.on(Node.EventType.CHILD_ADDED, () => {
        if (reskinPending.has(root)) return;
        reskinPending.add(root);
        void Promise.resolve().then(() => {
            reskinPending.delete(root);
            const screenId = reskinRootScreen.get(root);
            if (screenId && root.isValid && isPorcelainReskinScreen(screenId)) void dressPorcelainReskinNow(screenId, root);
        });
    });
}
