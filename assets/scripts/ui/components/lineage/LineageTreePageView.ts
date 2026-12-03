// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12、§12.2 傳承頁（PROG-2-10460）
/**
 * LineageTreePageView — 武將介紹頁「傳承」頁的 7 格版面（武將詳情與人物頁命分頁共用）。
 *
 * 資料來自 LineageTreePageModel 的 ViewModel；本檔只負責把 7 格畫成節點。
 * 節點用程式建在宿主節點下（與 Ds3BloodlineTree 同一做法），重複呼叫只更新文字與顏色，不重建節點。
 * 版面用宿主尺寸的錨點比例換算，不寫死橫式座標。性別框色：女粉紅、男淺藍。
 * 頭像不在本檔載入（不新增圖檔）；缺頭像時格內只顯示名字。
 */
import { Color, Graphics, Label, Node, UITransform } from 'cc';
import type { LineageTreeCell, LineageTreePageViewModel, LineageTreeText } from '../../../core/systems/LineageTreePageModel';

export const LINEAGE_TREE_PAGE_NODE_NAME = 'LineageTreePage';

const FRAME_FEMALE = new Color().fromHEX('#FF8FB8');
const FRAME_MALE = new Color().fromHEX('#8FD0FF');
const FRAME_EMPTY = new Color().fromHEX('#5A5448');
const CELL_FILL = new Color(38, 32, 24, 255);
const EMPTY_FILL = new Color(26, 23, 18, 255);
const TEXT_MAIN = new Color().fromHEX('#E8E4DC');
const TEXT_SUB = new Color().fromHEX('#B0A880');
const TEXT_TITLE = new Color().fromHEX('#FFE088');
const TEXT_EMPTY = new Color().fromHEX('#8C8575');

/** 格子尺寸相對宿主的比例（寬、高），以及上限像素，避免大螢幕時過大 */
const CELL_W_FRAC = 0.2;
const CELL_H_FRAC = 0.24;
const CELL_MAX_W = 170;
const CELL_MAX_H = 110;
const CELL_RADIUS = 10;

/** 文字替換：key 找不到翻譯時原樣顯示 key，{name} 這類占位由 params 代入 */
export type LineageTextTranslator = (key: string) => string;

export function formatLineageText(text: LineageTreeText, translate: LineageTextTranslator): string {
    let out = translate(text.key);
    for (const [name, value] of Object.entries(text.params ?? {})) {
        out = out.split(`{${name}}`).join(String(value));
    }
    return out;
}

function addNode(parent: Node, name: string, x: number, y: number, width: number, height: number): Node {
    let node = parent.getChildByName(name);
    if (!node) {
        node = new Node(name);
        node.layer = parent.layer;
        node.parent = parent;
        node.addComponent(UITransform);
    }
    node.setPosition(x, y, 0);
    node.getComponent(UITransform)?.setContentSize(width, height);
    return node;
}

function labelOf(parent: Node, name: string, x: number, y: number, width: number, height: number, fontSize: number, color: Color): Label {
    const node = addNode(parent, name, x, y, width, height);
    const label = node.getComponent(Label) ?? node.addComponent(Label);
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = true;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.3);
    label.color = color;
    return label;
}

function drawFrame(node: Node, width: number, height: number, fill: Color, border: Color): void {
    const graphics = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    graphics.clear();
    graphics.fillColor = fill;
    graphics.strokeColor = border;
    graphics.lineWidth = 3;
    graphics.roundRect(-width / 2, -height / 2, width, height, CELL_RADIUS);
    graphics.fill();
    graphics.stroke();
}

/** 把一格的資料寫進節點（節點已存在則只改內容）。 */
function paintCell(root: Node, cell: LineageTreeCell, x: number, y: number, width: number, height: number, translate: LineageTextTranslator): void {
    const cellNode = addNode(root, `LineageCell_${cell.slot}`, x, y, width, height);
    const frameColor = cell.empty ? FRAME_EMPTY : cell.gender === 'female' ? FRAME_FEMALE : FRAME_MALE;
    const frame = addNode(cellNode, 'Frame', 0, 0, width, height);
    drawFrame(frame, width, height, cell.empty ? EMPTY_FILL : CELL_FILL, frameColor);

    const inner = width - 12;
    const top = height * 0.28;
    const name = labelOf(cellNode, 'Name', 0, height * 0.12, inner, height * 0.3, 16, cell.empty ? TEXT_EMPTY : TEXT_MAIN);
    name.string = cell.empty ? '' : (cell.name ?? '');

    const title = labelOf(cellNode, 'Title', 0, top, inner, height * 0.2, 12, TEXT_TITLE);
    title.string = cell.title ? formatLineageText(cell.title, translate) : '';

    const summary = labelOf(cellNode, 'Summary', 0, -height * 0.26, inner, height * 0.3, 12, cell.empty ? TEXT_EMPTY : TEXT_SUB);
    summary.string = formatLineageText(cell.summary, translate);
}

/**
 * 在宿主下建立（或更新）傳承頁 7 格。
 * 回傳的節點可直接在武將詳情與人物頁命分頁共用；宿主尺寸變動時重跑即可重排。
 */
export function paintLineageTreePage(host: Node, vm: LineageTreePageViewModel, translate: LineageTextTranslator): Node {
    const root = addNode(host, LINEAGE_TREE_PAGE_NODE_NAME, 0, 0, host.getComponent(UITransform)?.width ?? 0, host.getComponent(UITransform)?.height ?? 0);
    const hostW = host.getComponent(UITransform)?.width ?? 0;
    const hostH = host.getComponent(UITransform)?.height ?? 0;
    const cellW = Math.min(CELL_MAX_W, hostW * CELL_W_FRAC);
    const cellH = Math.min(CELL_MAX_H, hostH * CELL_H_FRAC);

    for (const cell of vm.cells) {
        const x = (cell.xFrac - 0.5) * hostW;
        const y = (0.5 - cell.yFrac) * hostH;
        paintCell(root, cell, x, y, cellW, cellH, translate);
    }
    return root;
}
