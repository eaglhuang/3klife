// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §4A、§12 傳承頁（PROG-2-11364）
/**
 * LineageFamilyArtView — 傳承頁「家學格」的畫面（只負責把 LineageFamilyArtViewModel 畫成文字節點）。
 *
 * 純接線用：宿主節點由傳承頁提供，本檔不碰傳承頁或大廳場景。
 * 節點用程式建在宿主下，重複呼叫只更新文字，不重建節點。
 * 文字經 translate 翻譯（缺鍵時原樣顯示 key），版面撐滿宿主尺寸，不寫死座標。
 */
import { Color, Label, Node, UITransform } from 'cc';
import type { LineageFamilyArtRow, LineageFamilyArtViewModel } from '../../../core/systems/LineageFamilyArtViewModel';
import { formatLineageText, type LineageTextTranslator } from './LineageTreePageView';

export const LINEAGE_FAMILY_ART_NODE_NAME = 'LineageFamilyArt';

const TEXT_MAIN = new Color().fromHEX('#E8E4DC');
const TEXT_SUB = new Color().fromHEX('#B0A880');

/** 把一位後代的一列組成兩行文字：第一行名字與狀態，第二行奧義、來源、覺醒回合。 */
export function formatLineageFamilyArtRow(row: LineageFamilyArtRow, translate: LineageTextTranslator): string {
    const head = `${row.childName}｜${formatLineageText(row.status, translate)}`;
    const art = row.artName ? formatLineageText(row.artName, translate) : '';
    const parts = [art, formatLineageText(row.sourceText, translate), formatLineageText(row.awakenTurn, translate)].filter(
        (p) => p.length > 0,
    );
    return `${head}\n${parts.join('　')}`;
}

/** 組出整個家學格的文字（標題、各後代列或空狀態）。 */
export function formatLineageFamilyArt(vm: LineageFamilyArtViewModel, translate: LineageTextTranslator): string {
    const lines: string[] = [formatLineageText(vm.title, translate)];
    if (vm.emptyText) {
        lines.push(formatLineageText(vm.emptyText, translate));
    } else {
        for (const row of vm.rows) {
            lines.push(formatLineageFamilyArtRow(row, translate));
        }
    }
    return lines.join('\n');
}

/**
 * 在宿主節點下建立（或更新）家學格文字節點。
 * 回傳文字節點，方便呼叫端之後調整位置或隱藏。
 */
export function renderLineageFamilyArt(host: Node, vm: LineageFamilyArtViewModel, translate: LineageTextTranslator): Node {
    let node = host.getChildByName(LINEAGE_FAMILY_ART_NODE_NAME);
    if (!node) {
        node = new Node(LINEAGE_FAMILY_ART_NODE_NAME);
        node.layer = host.layer;
        node.parent = host;
        node.addComponent(UITransform);
    }
    const size = host.getComponent(UITransform);
    node.getComponent(UITransform)?.setContentSize(size?.width ?? 0, size?.height ?? 0);
    node.setPosition(0, 0, 0);

    const label = node.getComponent(Label) ?? node.addComponent(Label);
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = true;
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.verticalAlign = Label.VerticalAlign.TOP;
    label.fontSize = 20;
    label.lineHeight = 26;
    label.color = vm.rows.some((r) => r.awakened) ? TEXT_MAIN : TEXT_SUB;
    label.string = formatLineageFamilyArt(vm, translate);
    return node;
}
