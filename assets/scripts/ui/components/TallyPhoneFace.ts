// @spec-source → 手機戰場版面規格-1222（兵卡只留圖示、名稱、兵、糧）
/**
 * TallyPhoneFace — 手機版兵卡卡面。
 *
 * 原卡面的字縮到手機上只剩 6～8 px，所以手機上把那些字收起來，另外畫一層大字；
 * 框圖與卡圖沿用（框色仍表示品階），星數與共鳴改由長按快覽看。
 */
import { Color, Graphics, Label, Node, UITransform, Vec3, Sprite } from 'cc';
import { services } from '../../core/managers/ServiceLoader';
import { battleTr } from '../../core/managers/BattleTr';
import { TroopTypeBadge } from '../shared/TroopTypeBadge';
import { loadTallyThemeFrame } from './TallyCardPainter';
import { BATTLE_BOX_FRAME, paintBoxSprite, peekBattleBoxFrame } from './BattleBoxSprite';

export interface TallyPhoneFaceData {
    unitType: string;
    name: string;
    troops: { need: number; gap: number; plain: boolean } | null;
    food: { need: number; gap: number } | null;
    /** 右上角紅標文字；null＝派得出去 */
    badge: string | null;
    blocked: boolean;
}

const FACE = 'PhoneFace';
/** 手機上保留的原卡面節點：卡圖、外框、光暈、灰態遮罩 */
const KEEP = /^(artBg|frame|disabledMask|glow|tierGlow|phoneFace)/i;
const IVORY = new Color(244, 236, 218, 255);
const OK = new Color(150, 230, 150, 255);
const SHORT = new Color(255, 120, 104, 255);
const GRAIN = new Color(250, 214, 104, 255);
const DIM = new Color(190, 180, 165, 255);
const ICON_PX = 16;
const ICON_BASE = 40;

const hiddenScales = new WeakMap<Node, Vec3>();

function childOf(parent: Node, name: string): Node {
    const old = parent.getChildByName(name);
    if (old) return old;
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    node.addComponent(UITransform);
    return node;
}

function labelOf(parent: Node, name: string): Label {
    const node = childOf(parent, name);
    const old = node.getComponent(Label);
    if (old) return old;
    const label = node.addComponent(Label);
    const font = services().i18n.getFont('body');
    if (font) label.font = font;
    label.isBold = true;
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = false;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.enableOutline = true;
    label.outlineColor = new Color(0, 0, 0, 220);
    label.outlineWidth = 2;
    return label;
}

function put(label: Label, text: string, px: number, u: number, x: number, y: number, w: number, color: Color): void {
    label.string = text;
    label.fontSize = Math.round(px * u);
    label.lineHeight = Math.round((px + 3) * u);
    label.color = color;
    label.node.getComponent(UITransform)!.setContentSize(w * u, (px + 4) * u);
    label.node.setPosition(x * u, y * u, 0);
    label.node.active = text !== '';
}

/** u＝每個手機 px 的設計單位；卡片尺寸以節點內容尺寸為準 */
/** 左上菱形印璽（鑄金印璽框的一部分）：墊在兵種徽章後面，跟品階框同色 */
export async function setTallyPhoneSeal(card: Node, path: string): Promise<void> {
    const frame = await loadTallyThemeFrame(path);
    const face = card.isValid ? card.getChildByName(FACE) : null;
    const icon = face?.getChildByName('Icon');
    if (!frame || !face || !icon) return;
    const seal = childOf(face, 'Seal');
    seal.setSiblingIndex(Math.max(0, icon.getSiblingIndex() - 1));
    const sprite = seal.getComponent(Sprite) ?? seal.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
    const side = ICON_BASE * icon.scale.x * 1.75;
    seal.getComponent(UITransform)!.setContentSize(side, side);
    seal.setPosition(icon.position);
}

export function applyTallyPhoneFace(card: Node, u: number, data: TallyPhoneFaceData): void {
    const size = card.getComponent(UITransform);
    if (!size) return;
    for (const child of card.children) {
        if (KEEP.test(child.name) || child.scale.x === 0) continue;
        hiddenScales.set(child, child.scale.clone());
        child.setScale(0, 0, 1);
    }
    const w = size.width / u;
    const h = size.height / u;
    const face = childOf(card, FACE);
    face.setSiblingIndex(card.children.length - 1);
    face.getComponent(UITransform)!.setContentSize(size.width, size.height);
    const g = face.getComponent(Graphics) ?? face.addComponent(Graphics);
    g.clear();
    // 夠寬夠高的卡（直拿）露出卡圖，字收在下方兩列；其餘維持整面壓暗
    const banded = w >= 76 && h >= 58;
    const inner = size.height - 6 * u;
    // 圖集九宮格優先；圖還沒載到就照舊用 Graphics 畫（幾何相同）
    const box = peekBattleBoxFrame(BATTLE_BOX_FRAME);
    const dimOn = !banded || data.blocked;
    const bandH = Math.min(inner, 38 * u);
    const dimDrawn = paintBoxSprite(face, 'PhoneDim', box, new Color(10, 22, 44, data.blocked ? 190 : 140),
        size.width - 6 * u, inner, 0, 0, dimOn, 0);
    const bandDrawn = paintBoxSprite(face, 'PhoneBand', box, new Color(11, 45, 99, 200),
        size.width - 6 * u, bandH, 0, -size.height / 2 + 3 * u + bandH / 2, banded, 1);
    if (!dimDrawn && dimOn) {
        g.fillColor = new Color(10, 22, 44, data.blocked ? 190 : 140);
        g.roundRect(-size.width / 2 + 3 * u, -size.height / 2 + 3 * u, size.width - 6 * u, inner, 5 * u);
        g.fill();
    }
    if (!bandDrawn && banded) {
        g.fillColor = new Color(11, 45, 99, 200);
        g.roundRect(-size.width / 2 + 3 * u, -size.height / 2 + 3 * u, size.width - 6 * u, bandH, 5 * u);
        g.fill();
    }

    // 三列：圖示＋名稱、兵、糧；高度不夠（5 張以上）時兵糧併成一列
    const rows = h >= 58 ? 3 : 2;
    const rowH = (h - 8) / rows;
    const rowY = (i: number): number => h / 2 - 4 - rowH * (i + 0.5);
    const icon = childOf(face, 'Icon');
    icon.getComponent(UITransform)!.setContentSize(ICON_BASE, ICON_BASE);
    TroopTypeBadge.mount(icon, { size: ICON_BASE }).setType(data.unitType);
    icon.setScale((ICON_PX * u) / ICON_BASE, (ICON_PX * u) / ICON_BASE, 1);
    icon.setPosition((-w / 2 + 4 + ICON_PX / 2) * u, (banded ? h / 2 - 4 - ICON_PX / 2 : rowY(0)) * u, 0);
    const nameW = banded ? w - 8 : w - ICON_PX - 10;
    put(labelOf(face, 'Name'), data.name, banded ? 14 : 13, u, banded ? 0 : w / 2 - 4 - nameW / 2, banded ? -h / 2 + 30 : rowY(0), nameW, data.blocked ? DIM : IVORY);

    const troops = data.troops ? battleTr(data.troops.plain ? 'battle.deploy.cost.plain_troops' : 'battle.deploy.cost.troops', '兵 {0}', data.troops.need) : '';
    const food = data.food ? battleTr('battle.deploy.cost.food', '糧 {0}', data.food.need) : '';
    const troopColor = data.troops && data.troops.gap > 0 ? SHORT : OK;
    const foodColor = data.food && data.food.gap > 0 ? SHORT : GRAIN;
    if (banded) {
        const troopW = (w - 8) * 0.58;
        const foodW = w - 8 - troopW;
        put(labelOf(face, 'Troops'), troops, 13, u, (-(w - 8) + troopW) / 2, -h / 2 + 12, troopW, troopColor);
        put(labelOf(face, 'Food'), food, 13, u, (w - 8 - foodW) / 2, -h / 2 + 12, foodW, foodColor);
    } else if (rows === 3) {
        put(labelOf(face, 'Troops'), troops, 13, u, 0, rowY(1), w - 8, troopColor);
        put(labelOf(face, 'Food'), food, 13, u, 0, rowY(2), w - 8, foodColor);
    } else {
        const half = (w - 8) / 2;
        put(labelOf(face, 'Troops'), troops, 12, u, -half / 2, rowY(1), half, troopColor);
        put(labelOf(face, 'Food'), food, 12, u, half / 2, rowY(1), half, foodColor);
    }

    // 缺額紅標：48x16，往上凸 6、往右凸 2
    const badge = childOf(face, 'Short');
    badge.active = data.badge !== null;
    if (data.badge === null) return;
    badge.setPosition((w / 2 + 2 - 24) * u, (h / 2 + 6 - 8) * u, 0);
    const bg = badge.getComponent(Graphics) ?? badge.addComponent(Graphics);
    bg.clear();
    const badgeBox = peekBattleBoxFrame(BATTLE_BOX_FRAME);
    if (!paintBoxSprite(badge, 'Box', badgeBox, new Color(196, 36, 32, 255), 48 * u, 16 * u, 0, 0, true, 0)) {
        bg.fillColor = new Color(196, 36, 32, 255);
        bg.roundRect(-24 * u, -8 * u, 48 * u, 16 * u, 4 * u);
        bg.fill();
    }
    badge.setSiblingIndex(face.children.length - 1);
    put(labelOf(badge, 'Text'), data.badge, 11, u, 0, 0, 46, IVORY);
}

/** 離開手機版面：拿掉大字層，原卡面的字放回來 */
export function clearTallyPhoneFace(card: Node): void {
    const face = card.getChildByName(FACE);
    if (face) { face.removeFromParent(); face.destroy(); }
    for (const child of card.children) {
        const scale = hiddenScales.get(child);
        if (!scale) continue;
        child.setScale(scale);
        hiddenScales.delete(child);
    }
}
