// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；裝備分頁直屏嵌入換皮（PROG-2-12783）
/**
 * GeneralDetailEquipSkin — 裝備分頁的六格：直拿嵌入時換成寶藍琉璃格＋ic_gear 圖示，離開分頁時還原。
 * 只改外觀；節點名、資料流與點擊都不動。直拿、橫拿都套用。
 *
 * Unity 對照：嵌入時換一組 Material，拿掉時還原原本那組。
 */
import { Color, Label, Node, UITransform, Widget } from 'cc';
import { GradientBackground } from '../components/GradientBackground';
import { ds3Icon } from '../components/character-ds3/Ds3NodeLookup';
import { hex } from '../mission/MissionScreenBase';
import { equipCellLookOf } from './GeneralDetailSkin';
import { EQUIP_GEAR_NODE_PREFIX, LOCKED_GEAR_NAME } from '../components/character-ds3/EquipBindPathPolicy';

const CARD_PREFIX = 'EquipCard_';
const GLYPH_PREFIX = 'EquipGlyph_';
const ICON_SIZE = 56;
/** 原本黑格的漸層（character-ds3-main.skin.json 的 equipcard 樣式）與 DS3 外框色，還原用 */
const DARK_TOP = '#2a2520';
const DARK_BOTTOM = '#1a1612';
const DARK_EDGE = '#4d4635';

const cardsReskinned = new WeakSet<Node>();
const glyphsWithIcon = new WeakSet<Node>();
/**
 * 格內兩行小字（部位、裝備名）原本 13，放進分頁後看不清；放大並換亮色。
 * 文字框也要跟著變大（字超出框會自動縮回去）；裝備名的框就是點擊區，高 52 在橫拿約 44 css。
 */
const CELL_TEXT = [
    { prefix: 'EquipTitle_', size: 18, color: '#cfe0ff', w: 60, h: 22 },
    { prefix: EQUIP_GEAR_NODE_PREFIX, size: 20, color: '#fdf6e0', w: 151, h: 52 },
] as const;
const textBefore = new WeakMap<Label, { size: number; line: number; color: Color; w: number; h: number }>();

function enlargeText(card: Node): void {
    for (const { prefix, size, color, w, h } of CELL_TEXT) {
        for (const node of findAll(card, (n) => n.name.startsWith(prefix))) {
            const label = node.getComponent(Label);
            const box = node.getComponent(UITransform);
            if (!label || !box || textBefore.has(label)) continue;
            textBefore.set(label, { size: label.fontSize, line: label.lineHeight, color: label.color.clone(), w: box.width, h: box.height });
            box.setContentSize(w, h);
            label.fontSize = size;
            label.lineHeight = Math.round(size * 1.2);
            label.color = hex(color);
            label.updateRenderData(true);
            node.getComponent(Widget)?.updateAlignment();
        }
    }
}

function restoreText(card: Node): void {
    for (const label of card.getComponentsInChildren(Label)) {
        const before = textBefore.get(label);
        if (!before) continue;
        textBefore.delete(label);
        label.fontSize = before.size;
        label.lineHeight = before.line;
        label.color = before.color;
        label.node.getComponent(UITransform)?.setContentSize(before.w, before.h);
        label.node.getComponent(Widget)?.updateAlignment();
    }
}

function findAll(root: Node, pick: (node: Node) => boolean, out: Node[] = []): Node[] {
    for (const child of root.children) {
        if (pick(child)) out.push(child);
        findAll(child, pick, out);
    }
    return out;
}

/**
 * 格內的字節點（EquipGlyph_<槽>）。第 5、6 格的字外面包了 EquipGlyph_<槽>_margin 容器，
 * 容器名字也以 EquipGlyph_ 開頭；只取真正的 Label，避免容器再疊一顆齒輪（PROG-2-12783 雙齒輪 bug）。
 */
function findGlyphLabels(card: Node): Node[] {
    return findAll(card, (n) => n.name.startsWith(GLYPH_PREFIX) && !n.name.endsWith('_margin') && !!n.getComponent(Label));
}

/** 未解鎖格不放 ic_gear（齒輪會壓在「未解鎖」字上）；其餘格照舊。 */
export function equipCellShowsGearIcon(nameText: string): boolean {
    return nameText !== LOCKED_GEAR_NAME;
}

/** 同一個格子只留一個 GearIcon：重進分頁或重複套用時不再累加節點（多出來的直接銷毀） */
function keepOneGearIcon(glyph: Node): void {
    const icons = glyph.children.filter((child) => child.name === 'GearIcon');
    for (const extra of icons.slice(1)) extra.destroy();
}

/** 直拿嵌入：格子換寶藍琉璃底與金框；沒有裝備圖的格子改放 ic_gear。 */
export function applyEquipCellLook(root: Node): void {
    const look = equipCellLookOf();
    if (!look) return;
    for (const card of findAll(root, (n) => n.name.startsWith(CARD_PREFIX))) {
        const gradient = card.getComponent(GradientBackground);
        if (!gradient) continue;
        gradient.setLinearGradient(180, [
            { color: hex(look.top), offset: 0 },
            { color: hex(look.bottom), offset: 1 },
        ], { cornerRadius: look.radius, borderWidth: look.line, borderColor: hex(look.edge) });
        cardsReskinned.add(card);
        const slot = card.name.slice(CARD_PREFIX.length);
        enlargeText(card);
        const nameNode = findAll(root, (n) => n.name === EQUIP_GEAR_NODE_PREFIX + slot)[0];
        const showIcon = equipCellShowsGearIcon(nameNode?.getComponent(Label)?.string ?? '');
        for (const glyph of findGlyphLabels(card)) {
            keepOneGearIcon(glyph);
            const label = glyph.getComponent(Label);
            if (!showIcon) {
                const gear = glyph.getChildByName('GearIcon');
                if (gear?.active) { gear.active = false; if (label?.isValid) label.enabled = true; }
                continue;
            }
            if (glyph.getChildByName('GearIcon')?.active) continue;
            glyphsWithIcon.add(glyph);
            ds3Icon(glyph, look.icon, ICON_SIZE, 0, (ICON_SIZE - 28) / 2, (shown) => { if (label?.isValid) label.enabled = !shown; });
        }
    }
}

/** 離開分頁：只還原先前換過皮的格子；ic_gear 收起，字放回。 */
export function restoreEquipCellLook(root: Node): void {
    for (const card of findAll(root, (n) => n.name.startsWith(CARD_PREFIX))) {
        if (!cardsReskinned.has(card)) continue;
        cardsReskinned.delete(card);
        restoreText(card);
        card.getComponent(GradientBackground)?.setLinearGradient(180, [
            { color: hex(DARK_TOP), offset: 0 },
            { color: hex(DARK_BOTTOM), offset: 1 },
        ], { cornerRadius: 10, borderWidth: 2, borderColor: hex(DARK_EDGE) });
        for (const glyph of findGlyphLabels(card)) {
            if (!glyphsWithIcon.has(glyph)) continue;
            glyphsWithIcon.delete(glyph);
            const label = glyph.getComponent(Label);
            ds3Icon(glyph, null, ICON_SIZE, 0, 0, (shown) => { if (label?.isValid) label.enabled = !shown; });
        }
    }
}
