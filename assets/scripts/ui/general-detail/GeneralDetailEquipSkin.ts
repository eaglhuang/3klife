// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；裝備分頁直屏嵌入換皮（PROG-2-12783）
/**
 * GeneralDetailEquipSkin — 裝備分頁的六格：直拿嵌入時換成寶藍琉璃格＋ic_gear 圖示，離開分頁時還原。
 * 只改外觀；節點名、資料流與點擊都不動。橫拿不呼叫（equipCellLookOf 回 null）。
 *
 * Unity 對照：嵌入時換一組 Material，拿掉時還原原本那組。
 */
import { Label, Node } from 'cc';
import { GradientBackground } from '../components/GradientBackground';
import { ds3Icon } from '../components/character-ds3/Ds3NodeLookup';
import { hex } from '../mission/MissionScreenBase';
import { equipCellLookOf } from './GeneralDetailSkin';

const CARD_PREFIX = 'EquipCard_';
const GLYPH_PREFIX = 'EquipGlyph_';
const ICON_SIZE = 56;
/** 原本黑格的漸層（character-ds3-main.skin.json 的 equipcard 樣式）與 DS3 外框色，還原用 */
const DARK_TOP = '#2a2520';
const DARK_BOTTOM = '#1a1612';
const DARK_EDGE = '#4d4635';

const cardsReskinned = new WeakSet<Node>();
const glyphsWithIcon = new WeakSet<Node>();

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

/** 同一個格子只留一個 GearIcon：重進分頁或重複套用時不再累加節點（多出來的直接銷毀） */
function keepOneGearIcon(glyph: Node): void {
    const icons = glyph.children.filter((child) => child.name === 'GearIcon');
    for (const extra of icons.slice(1)) extra.destroy();
}

/** 直拿嵌入：格子換寶藍琉璃底與金框；沒有裝備圖的格子改放 ic_gear。 */
export function applyEquipCellLook(root: Node, portrait: boolean): void {
    const look = equipCellLookOf(portrait);
    if (!look) return;
    for (const card of findAll(root, (n) => n.name.startsWith(CARD_PREFIX))) {
        const gradient = card.getComponent(GradientBackground);
        if (!gradient) continue;
        gradient.setLinearGradient(180, [
            { color: hex(look.top), offset: 0 },
            { color: hex(look.bottom), offset: 1 },
        ], { cornerRadius: look.radius, borderWidth: look.line, borderColor: hex(look.edge) });
        cardsReskinned.add(card);
        for (const glyph of findGlyphLabels(card)) {
            keepOneGearIcon(glyph);
            if (glyph.getChildByName('GearIcon')?.active) continue;
            const label = glyph.getComponent(Label);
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
