// @spec-source → 見 docs/cross-reference-index.md
/** MarriageProposalLayout — 名門求親小窗依可視寬高排版（純邏輯，design px）。各框座標相對父節點中心。 */
export interface MpBox { x: number; y: number; w: number; h: number }

export interface MarriageProposalLayout {
    card: { w: number; h: number };
    boxes: Record<string, MpBox>;
}

const MAX_W = 1500;
const MARGIN = 32;
const PAD_X = 40;
const PAD_Y = 48;
const GAP = 12;
const BUTTON_H = 130;

/** 提示框的位置：有提親又有提示（嫁妝列隱藏）時，提示佔嫁妝列的位置；否則維持原來的 mpNotice 框 */
export function marriageNoticeSlot(layout: MarriageProposalLayout, noticeInGiftRow: boolean): MpBox {
    return noticeInGiftRow ? layout.boxes.mpGift : layout.boxes.mpNotice;
}

export function marriageProposalLayout(visibleW: number, visibleH: number): MarriageProposalLayout {
    const portrait = visibleH > visibleW;
    const w = Math.min(MAX_W, visibleW - MARGIN * 2);
    const inner = w - PAD_X * 2;
    const line = portrait ? 210 : 100;
    const small = portrait ? 150 : 80;
    // 由上到下的列；直版的應允、婉拒各佔一列
    const rows: Array<[number, Array<[string, number]>]> = [
        [line, [['mpLine', 1]]],
        [line, [['mpSuitor', 1]]],
        [small, [['mpGift', 1]]],
        [BUTTON_H, [['btnCycleMpStat', 0.57], ['btnProbeMpStat', 0.43]]],
        [small, [['mpStatLine', 1]]],
        ...(portrait
            ? [[BUTTON_H, [['btnAcceptMp', 1]]], [BUTTON_H, [['btnDeclineMp', 1]]]] as Array<[number, Array<[string, number]>]>
            : [[BUTTON_H, [['btnAcceptMp', 0.5], ['btnDeclineMp', 0.5]]]] as Array<[number, Array<[string, number]>]>),
    ];
    const panelH = rows.reduce((sum, [h]) => sum + h, 0) + GAP * (rows.length - 1);
    const h = PAD_Y * 2 + BUTTON_H + GAP + panelH;
    const boxes: Record<string, MpBox> = {};
    const titleY = h / 2 - PAD_Y - BUTTON_H / 2;
    const closeW = 260;
    boxes.btnCloseMp = { x: inner / 2 - closeW / 2, y: titleY, w: closeW, h: BUTTON_H };
    boxes.mpTitle = { x: -(closeW + GAP) / 2, y: titleY, w: inner - closeW - GAP, h: 80 };
    const panelY = -(BUTTON_H + GAP) / 2;
    boxes.mpPanel = { x: 0, y: panelY, w: inner, h: panelH };
    boxes.mpEmptyHint = { x: 0, y: panelY, w: inner, h: 240 };
    boxes.mpNotice = { x: 0, y: panelY, w: inner, h: 240 };
    let top = panelH / 2;
    for (const [rowH, cells] of rows) {
        let left = -inner / 2;
        const room = inner - GAP * (cells.length - 1);
        for (const [id, share] of cells) {
            const cellW = room * share;
            boxes[id] = { x: left + cellW / 2, y: top - rowH / 2, w: cellW, h: rowH };
            left += cellW + GAP;
        }
        top -= rowH + GAP;
    }
    return { card: { w, h }, boxes };
}
