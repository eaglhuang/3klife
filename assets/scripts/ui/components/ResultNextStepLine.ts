// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605)；實作卡 PROG-2-11603
/**
 * ResultNextStepLine — 結算畫面「下一步建議」一句話的共用顯示元件。
 *
 * 勝利版面（VictoryResultComposite）與戰敗版面（ResultPopupComposite）各在版面 JSON 放一個
 * id／name 為 nextStepLabel 的 label 節點（預設隱藏、樣式 result.label.nextStep），顯示邏輯全在這裡：
 * 寫入文字、控制顯示、回傳這一行佔掉的高度，讓呼叫端從自己的彈性區（明細捲動區、主內容列）讓出空間，
 * 不與其他列重疊。文字鍵由 VictoryNextStepHint 規則決定，本檔不做判定。
 */
import { Label, Node, UITransform } from 'cc';
import { readableText } from '../core/ReadableText';

/** 版面中「下一步建議」節點名（勝利、戰敗兩份版面 JSON 一致） */
export const NEXT_STEP_NODE_NAME = 'NextStepLabel';

/** 皮膚原始字級（第一次寫入時記下）；小螢幕放大以此為基準，不會越放越大 */
const baseFont = new WeakMap<Label, { fontSize: number; lineHeight: number }>();

/**
 * 文字標籤寬度上限。引擎把整個標籤畫進一張畫布，寬度超過約 2048 就整行不顯示；
 * 812×375 時勝利卡片寬約 2210，實測整行消失，限寬到 1800 後正常。一句建議遠用不到這麼寬。
 */
const MAX_LABEL_WIDTH = 1800;

/**
 * 顯示或收起下一步建議。回傳這一行在垂直版面中佔掉的高度（節點高度＋列距）；沒文字或節點缺席回 0。
 * gap＝所在垂直 Layout 的列距。
 */
export function writeNextStepLine(node: Node | null | undefined, text: string | null, gap: number): number {
    if (!node || !node.isValid) return 0;
    const show = typeof text === 'string' && text.trim().length > 0;
    if (node.active !== show) node.active = show;
    if (!show) return 0;
    const label = node.getComponent(Label);
    if (label) {
        let base = baseFont.get(label);
        if (!base) {
            base = { fontSize: label.fontSize, lineHeight: label.lineHeight };
            baseFont.set(label, base);
        }
        // 小螢幕（812×375）放大到最小可讀字級，與結算明細一致；放不下由 SHRINK 收尾
        const size = readableText(base.fontSize, base.lineHeight);
        if (label.fontSize !== size.fontSize) label.fontSize = size.fontSize;
        if (label.lineHeight !== size.lineHeight) label.lineHeight = size.lineHeight;
        const tf = node.getComponent(UITransform);
        if (tf && tf.width > MAX_LABEL_WIDTH) tf.width = MAX_LABEL_WIDTH;
        // 整行寬的標籤用點陣快取（BITMAP）在小螢幕實測整行不顯示，改不快取（只有這一行，記憶體可忽略）
        const noneMode = Label.CacheMode?.NONE ?? 0;
        if (label.cacheMode !== noneMode) label.cacheMode = noneMode;
        if (label.string !== text) label.string = text;
    }
    return (node.getComponent(UITransform)?.contentSize.height ?? 0) + gap;
}
