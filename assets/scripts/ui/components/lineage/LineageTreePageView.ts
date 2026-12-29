// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §12、§12.2 傳承頁（PROG-2-10460）
/**
 * LineageTreePageView — 武將介紹頁「傳承」頁的 7 格版面（武將詳情與人物頁命分頁共用）。
 *
 * 資料來自 LineageTreePageModel 的 ViewModel；本檔只負責把 7 格畫成節點。
 * 節點用程式建在宿主節點下（與 Ds3BloodlineTree 同一做法），重複呼叫只更新文字與顏色，不重建節點。
 * 版面用宿主尺寸的錨點比例換算，不寫死橫式座標。性別框色：女粉紅、男淺藍。
 * 頭像：有人的格放共用武將圖（GeneralArtView，缺圖自動回剪影＋名字）；未知格放未知剪影。卡片中心夾回外框邊距內。
 */
import { Color, Graphics, Label, Node, Sprite, UITransform } from 'cc';
import type { LineageTreeCell, LineageTreePageViewModel, LineageTreeText } from '../../../core/systems/LineageTreePageModel';
import { lifeColor } from '../../life/cocos/LifeLayerUi';
import { lineageCardArtLayout, lineageCellCenter, lineageCellSize, lineageClampCardCenter, type LineageCellSize } from './LineageTreeCellLayout';
import { avatarPlaceholderPath } from '../../../core/systems/GeneralArtPaths';
import { services } from '../../../core/managers/ServiceLoader';
import { GeneralArtView } from '../GeneralArtView';
import { resolveMaterialScope, type MaterialKind } from '../../core/MaterialPlateLogic';
import { MaterialPlate } from '../MaterialPlate';

export const LINEAGE_TREE_PAGE_NODE_NAME = 'LineageTreePage';

const FRAME_FEMALE = lifeColor('lifeCoral');
const FRAME_MALE = lifeColor('lifeTeal');
const FRAME_EMPTY = lifeColor('lifeGray');
const CELL_FILL = lifeColor('lifeMist');
const EMPTY_FILL = lifeColor('lifeWhite');
const TEXT_MAIN = lifeColor('lifeInk');
const TEXT_SUB = lifeColor('lifeInk');
const TEXT_TITLE = lifeColor('lifeTealDeep');
const TEXT_EMPTY = lifeColor('lifeGrayDeep');

const CELL_RADIUS = 24;
const CLEAR = new Color(0, 0, 0, 0);

/** 文字替換：key 找不到翻譯時原樣顯示 key，{name} 這類占位由 params 代入 */
export type LineageTextTranslator = (key: string) => string;

export function formatLineageText(text: LineageTreeText, translate: LineageTextTranslator): string {
    let out = translate(text.key);
    for (const [name, value] of Object.entries(text.params ?? {})) {
        out = out.split(`{${name}}`).join(String(value));
    }
    return out;
}

export function addLineageNode(parent: Node, name: string, x: number, y: number, width: number, height: number): Node {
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

export function lineageLabel(parent: Node, name: string, x: number, y: number, width: number, height: number, fontSize: number, color: Color): Label {
    const node = addLineageNode(parent, name, x, y, width, height);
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

/** 目前節點所在畫面是金鈦寶藍材質時套皮（文字墨色由元件決定）；其他畫面維持原樣 */
export function dressLineageTitan(node: Node, kind: MaterialKind, keep?: readonly string[]): boolean {
    if (resolveMaterialScope(node) !== 'titan') return false;
    MaterialPlate.attach(node, { kind, keep });
    return true;
}

/** 寶藍底板上的說明字色 */
export const LINEAGE_TITAN_TEXT = new Color(255, 241, 200, 255);

export function drawLineageFrame(node: Node, width: number, height: number, fill: Color, border: Color): void {
    const graphics = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    graphics.clear();
    graphics.fillColor = fill;
    graphics.strokeColor = border;
    graphics.lineWidth = 3;
    graphics.roundRect(-width / 2, -height / 2, width, height, CELL_RADIUS);
    graphics.fill();
    graphics.stroke();
}

/** 一張人物卡要畫的內容（文字已翻好）。 */
export interface LineageCardContent {
    empty: boolean;
    gender: 'male' | 'female';
    name: string;
    title: string;
    summary: string;
    /** 頭像：有 id 放共用武將圖；id 為 null（未知格）放性別未知剪影。沒有此欄位則不畫頭像（道場卡）。 */
    art?: { id: string | null; gender: 'male' | 'female' };
}

/** 把一張卡寫進節點（節點已存在則只改內容）；傳承頁與道場頁共用。 */
export function paintLineageCard(root: Node, nodeName: string, content: LineageCardContent, x: number, y: number, size: LineageCellSize): Node {
    const { width, height, nameFont, subFont } = size;
    const cellNode = addLineageNode(root, nodeName, x, y, width, height);
    if (content.art) return paintArtCard(root, cellNode, content, size, content.art);
    const frameColor = content.empty ? FRAME_EMPTY : content.gender === 'female' ? FRAME_FEMALE : FRAME_MALE;
    const frame = addLineageNode(cellNode, 'Frame', 0, 0, width, height);
    // 寶藍底板的畫面只留性別框線，底色由材質提供
    const titan = resolveMaterialScope(root) === 'titan';
    drawLineageFrame(frame, width, height, titan ? CLEAR : content.empty ? EMPTY_FILL : CELL_FILL, frameColor);

    const inner = width - 12;
    const top = height * 0.28;
    const line = height / 4;
    const slots = !!size.slots;
    const name = lineageLabel(cellNode, 'Name', 0, slots ? line * 0.5 : height * 0.12, inner, slots ? line : height * 0.3, nameFont, content.empty ? TEXT_EMPTY : TEXT_MAIN);
    name.string = content.empty ? '' : content.name;

    const title = lineageLabel(cellNode, 'Title', 0, slots ? line * 1.5 : top, inner, slots ? line : height * 0.2, subFont, TEXT_TITLE);
    title.string = content.title;

    const summary = lineageLabel(cellNode, 'Summary', 0, slots ? -line * 0.5 : -height * 0.26, inner, slots ? line : height * 0.3, subFont, content.empty ? TEXT_EMPTY : TEXT_SUB);
    summary.string = content.summary;
    dressLineageTitan(cellNode, 'plate', ['Frame']);
    return cellNode;
}

/** 有頭像的卡：頭像在左（橫卡）或上（直卡），三行字在剩下的區域。 */
function paintArtCard(root: Node, cellNode: Node, content: LineageCardContent, size: LineageCellSize, art: NonNullable<LineageCardContent['art']>): Node {
    const { width, height, nameFont, subFont } = size;
    const frame = addLineageNode(cellNode, 'Frame', 0, 0, width, height);
    const titan = resolveMaterialScope(root) === 'titan';
    const frameColor = content.empty ? FRAME_EMPTY : content.gender === 'female' ? FRAME_FEMALE : FRAME_MALE;
    drawLineageFrame(frame, width, height, titan ? CLEAR : content.empty ? EMPTY_FILL : CELL_FILL, frameColor);

    const lay = lineageCardArtLayout(width, height);
    const avatar = addLineageNode(cellNode, 'Art', lay.avatarX, lay.avatarY, lay.size, lay.size);
    paintAvatar(avatar, art);

    const rowH = lay.textH / 3;
    const name = lineageLabel(cellNode, 'Name', lay.textX, lay.textY + rowH, lay.textW, rowH, nameFont, content.empty ? TEXT_EMPTY : TEXT_MAIN);
    name.string = content.empty ? '' : content.name;
    const title = lineageLabel(cellNode, 'Title', lay.textX, lay.textY, lay.textW, rowH, subFont, TEXT_TITLE);
    title.string = content.title;
    const summary = lineageLabel(cellNode, 'Summary', lay.textX, lay.textY - rowH, lay.textW, rowH, subFont, content.empty ? TEXT_EMPTY : TEXT_SUB);
    summary.string = content.summary;
    dressLineageTitan(cellNode, 'plate', ['Frame']);
    return cellNode;
}

/** 頭像：有 id 走共用讀取器；無 id 放未知剪影（依性別挑男女版）。 */
function paintAvatar(avatar: Node, art: NonNullable<LineageCardContent['art']>): void {
    if (art.id) {
        const view = avatar.getComponent(GeneralArtView) ?? avatar.addComponent(GeneralArtView);
        void view.show(art.id, 'avatar');
        return;
    }
    const sprite = avatar.getComponent(Sprite) ?? avatar.addComponent(Sprite);
    void services().resource.loadSpriteFrame(avatarPlaceholderPath(art.gender)).then((frame) => {
        if (frame && avatar.isValid) sprite.spriteFrame = frame;
    }).catch(() => undefined);
}

/** 傳承頁的一格 → 卡片內容。 */
function paintCell(root: Node, cell: LineageTreeCell, x: number, y: number, size: LineageCellSize, translate: LineageTextTranslator): void {
    paintLineageCard(root, `LineageCell_${cell.slot}`, {
        empty: cell.empty,
        gender: cell.gender,
        name: cell.name ?? '',
        title: cell.title ? formatLineageText(cell.title, translate) : '',
        summary: formatLineageText(cell.summary, translate),
        art: { id: cell.id, gender: cell.gender },
    }, x, y, size);
}

/**
 * 在宿主下建立（或更新）傳承頁 7 格。
 * 回傳的節點可直接在武將詳情與人物頁命分頁共用；宿主尺寸變動時重跑即可重排。
 */
export function paintLineageTreePage(host: Node, vm: LineageTreePageViewModel, translate: LineageTextTranslator, layout?: { size: LineageCellSize; reserve: number }): Node {
    const hostW = host.getComponent(UITransform)?.width ?? 0;
    const hostH = host.getComponent(UITransform)?.height ?? 0;
    const root = addLineageNode(host, LINEAGE_TREE_PAGE_NODE_NAME, 0, 0, hostW, hostH);
    const size = layout?.size ?? lineageCellSize(hostW, hostH);

    for (const cell of vm.cells) {
        const raw = lineageCellCenter(cell.xFrac, cell.yFrac, hostW, hostH, layout?.reserve);
        const { x, y } = lineageClampCardCenter(raw.x, raw.y, size.width, size.height, hostW, hostH);
        paintCell(root, cell, x, y, size, translate);
    }
    return root;
}
