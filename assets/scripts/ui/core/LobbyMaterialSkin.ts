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

export const LOBBY_MATERIAL = 'porcelain';

const DOCK_IDS = ['sortie', 'generals', 'domestic', 'training', 'shop'];
const HEADER_NODES = ['LobbyHallScreen_div_4', 'LobbyHallScreen_div_8'];
/** Resource chip → its character label and the existing icon that replaces it (no gem icon exists). */
const CHIPS: ReadonlyArray<readonly [string, string, MissionIcon | null]> = [
    ['LobbyHallScreen_div_12', 'LobbyHallScreen_b_1', 'gold'],
    ['LobbyHallScreen_silver_chip', 'LobbyHallScreen_silver_name', 'silver'],
    ['LobbyHallScreen_div_13', 'LobbyHallScreen_b_2', null],
    ['LobbyHallScreen_div_14', 'LobbyHallScreen_b_3', 'grain'],
    ['LobbyHallScreen_div_15', 'LobbyHallScreen_b_4', 'troops'],
];
const ICON_SIZE = 44;
/** Space kept between the capsule rim and its content. */
const CHIP_PAD = 18;
const CHIP_GAP = 6;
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
    for (const name of HEADER_NODES) dressLobbyNode(byName(screenRoot, name), { kind: 'info', keep: ['PortraitLeadAvatar'] });
    dressRow(findUcufNode(screenRoot, 'lobby-hall-screen.resource-row'), { kind: 'info', padX: 2, padY: 0 });
    for (const [chipName, labelName, icon] of CHIPS) {
        const chip = byName(screenRoot, chipName);
        dressLobbyNode(chip, { kind: 'bare', keep: ['ResourceIcon'] });
        if (!chip) continue;
        if (icon) { void showResourceIcon(chip, labelName, icon); continue; }
        // No icon for this one: the character keeps its place, with the same padding.
        const caption = byName(chip, labelName);
        if (caption?.parent) padChip(caption.parent, caption, caption);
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
    const side = Math.min(ICON_SIZE, size.height - 16);
    const left = -size.width * size.anchorX + CHIP_PAD;
    const middle = (0.5 - size.anchorY) * size.height;
    leadBox.setContentSize(side, lead === caption ? leadBox.height : side);
    lead.setPosition(left + side * leadBox.anchorX, middle, 0);
    const value = chip.children.find((child) => child !== caption && child !== lead && !!child.getComponent(Label));
    const box = value?.getComponent(UITransform);
    const label = value?.getComponent(Label);
    if (!value || !box || !label) return;
    const width = size.width - CHIP_PAD * 2 - side - CHIP_GAP;
    label.overflow = Label.Overflow.SHRINK;
    box.setContentSize(width, box.height);
    value.setPosition(left + side + CHIP_GAP + width * box.anchorX, middle, 0);
}
