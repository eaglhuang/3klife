// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；裝備分頁直屏嵌入換皮（PROG-2-12783）
/**
 * GeneralDetailEquipSkin — 裝備內容嵌進新版分頁時放大小字，離開分頁時還原。直拿、橫拿都套用。
 *
 * Unity 對照：嵌入時換字型大小，拿掉時還原。
 */
import { Color, Label, Node, UITransform, Widget } from 'cc';
import { hex } from '../mission/MissionScreenBase';
import { EQUIP_GEAR_NODE_PREFIX } from '../components/character-ds3/EquipBindPathPolicy';

const GLYPH_PREFIX = 'EquipGlyph_';
interface CellText { name: string; size: number; color: string; w: number; h: number; wrap?: boolean }
/**
 * 舊裝備內容的小字原本 13，放進分頁後看不清；放大並換亮色。直拿 1 單位約 0.62 css，字 20 約 12 css。
 * 文字框也要跟著變大（字超出框會自動縮回去）；裝備名的框就是點擊區，高 52 在橫拿約 44 css。
 * name 結尾是底線的比對開頭（六格各一個），其餘要完全相同。
 */
export const EQUIP_TEXTS: readonly CellText[] = [
    { name: 'EquipTitle_', size: 20, color: '#cfe0ff', w: 64, h: 24 },
    { name: EQUIP_GEAR_NODE_PREFIX, size: 21, color: '#fdf6e0', w: 151, h: 52 },
    { name: GLYPH_PREFIX, size: 20, color: '#cfe0ff', w: 64, h: 28 },
    { name: 'CharacterDs3TabEquip_span_1', size: 24, color: '#f6dc8c', w: 80, h: 30 },
    { name: 'CharacterDs3TabEquip_span_3', size: 24, color: '#f6dc8c', w: 90, h: 30 },
    { name: 'CharacterDs3TabEquip_span_7', size: 24, color: '#f6dc8c', w: 110, h: 30 },
    { name: 'EquipHeirloom_name', size: 22, color: '#fdf6e0', w: 260, h: 27 },
    { name: 'EquipHeirloom_desc', size: 20, color: '#cfe0ff', w: 420, h: 25 },
    { name: 'EquipItemSummary', size: 20, color: '#fdf6e0', w: 112, h: 46, wrap: true },
];
/** 三個小標後面的英文，和「傳家寶」標題下重複的小牌：放大會擠到，收起來 */
const EQUIP_HIDDEN: readonly string[] = ['CharacterDs3TabEquip_span_2', 'CharacterDs3TabEquip_span_4', 'CharacterDs3TabEquip_span_8', 'EquipHeirloom_tag'];
const hiddenByUs = new WeakSet<Node>();
const textBefore = new WeakMap<Label, { size: number; line: number; color: Color; w: number; h: number; wrap: boolean; align: number }>();

function enlargeText(root: Node): void {
    for (const { name, size, color, w, h, wrap } of EQUIP_TEXTS) {
        const same = (n: Node): boolean => name.endsWith('_') ? n.name.startsWith(name) : n.name === name;
        for (const node of findAll(root, same)) {
            const label = node.getComponent(Label);
            const box = node.getComponent(UITransform);
            if (!label || !box || textBefore.has(label)) continue;
            textBefore.set(label, { size: label.fontSize, line: label.lineHeight, color: label.color.clone(), w: box.width, h: box.height, wrap: label.enableWrapText, align: label.horizontalAlign });
            box.setContentSize(w, h);
            label.fontSize = size;
            label.lineHeight = Math.round(size * 1.15);
            label.color = hex(color);
            if (wrap) label.enableWrapText = true;
            if (name === GLYPH_PREFIX) label.horizontalAlign = Label.HorizontalAlign.CENTER;
            label.updateRenderData(true);
            node.getComponent(Widget)?.updateAlignment();
        }
    }
    for (const node of findAll(root, (n) => n.active && EQUIP_HIDDEN.includes(n.name))) {
        node.active = false;
        hiddenByUs.add(node);
    }
}

function restoreText(root: Node): void {
    for (const label of root.getComponentsInChildren(Label)) {
        const before = textBefore.get(label);
        if (!before) continue;
        textBefore.delete(label);
        label.fontSize = before.size;
        label.lineHeight = before.line;
        label.color = before.color;
        label.enableWrapText = before.wrap;
        label.horizontalAlign = before.align;
        label.node.getComponent(UITransform)?.setContentSize(before.w, before.h);
        label.node.getComponent(Widget)?.updateAlignment();
    }
    for (const node of findAll(root, (n) => hiddenByUs.has(n))) {
        hiddenByUs.delete(node);
        node.active = true;
    }
}

function findAll(root: Node, pick: (node: Node) => boolean, out: Node[] = []): Node[] {
    for (const child of root.children) {
        if (pick(child)) out.push(child);
        findAll(child, pick, out);
    }
    return out;
}

/** 嵌進新版分頁時放大小字。格子外框與圖示不在這裡改：外框在版型資料、圖示由舊分頁子面板畫，只有一條路 */
export function applyEquipCellLook(root: Node): void {
    enlargeText(root);
}

/** 離開分頁：字放回原樣 */
export function restoreEquipCellLook(root: Node): void {
    restoreText(root);
}
