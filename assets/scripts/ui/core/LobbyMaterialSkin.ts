// @spec-source → 見 docs/cross-reference-index.md
/**
 * LobbyMaterialSkin — which lobby nodes wear the lobby material, and the resource icons.
 * The lobby decides its own material here; change LOBBY_MATERIAL to reskin it.
 */
import { Label, Layout, Node, Rect, Size, Sprite, SpriteFrame, UITransform, Vec2, Widget } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { MaterialPlate, MaterialPlateOptions } from '../components/MaterialPlate';
import { PlateRow } from '../components/PlateRow';
import { premiumSprite } from '../components/PremiumKit';
import { MISSION_ICON_SHEET_PATH, missionIconRect, MissionIcon } from '../mission/MissionIconModel';
import { setMaterialScope } from './MaterialPlateLogic';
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
