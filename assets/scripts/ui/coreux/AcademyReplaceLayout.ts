/**
 * AcademyReplaceLayout — 戰法／特質格滿換法視窗的全螢幕排版（純 TS，不依賴 cc）。
 *
 * 版面單位＝螢幕 CSS px：畫布不論停在哪個設計尺寸、用哪種縮放政策，都靠 cssPerDesign（1 設計單位＝幾個 CSS px）換回來，
 * 所以按鈕高、字級寫多少就是手機上多少。清單放不下就分頁，翻頁鈕放在保留鈕兩側。
 * 文字與可見列全部沿用 academyTacticReplaceView 的畫面內容。
 */
import type { AcademyTacticReplaceViewState } from '../core/AcademyTacticReplaceView';
import { ACADEMY_TACTIC_REPLACE_MAX_ROWS } from '../core/AcademyTacticReplaceView';
import { uxLineCount, UX_LINE, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { CONFIRM_RED, CONFIRM_TINT } from './AcademyMobileSkin';

export interface AcademyReplaceScreen { frame: UxFrame; items: UxItem[]; page: number; pages: number }

/** 可點高度與字級下限（CSS px） */
const TAP = 48;
const FONT = 16;
const TITLE = 19;
const PAD = 10;
const GAP = 6;
const MAX_PANEL_W = 460;
const ARROW_W = 52;
/** 待收新牌決定視窗橫拿兩欄時的面板寬上限 */
const WIDE_PANEL_W = 640;
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };

/** 白瓷釉底＋細金邊；主鈕（保留原有／放棄）用金色 */
const PANEL = { fill: '#f8f5ec', edge: '#c9a24a', line: 3, radius: 28 };
const ROW = { fill: '#ffffff', edge: '#c9a24a', line: 3, radius: 20, text: '#3a2c16' };
const MAIN = { fill: '#e8c872', edge: '#8a6a24', line: 3, radius: 24, text: '#3a2606' };
const ARROW = { fill: '#efe7d2', edge: '#c9a24a', line: 3, radius: 20, text: '#3a2c16' };
/** 材質圖載到前的白底（決定視窗的鈕全部次要樣式，沒有金色主鈕） */
const WHITE = { fill: '#ffffff', edge: '#c9a24a', line: 3, radius: 24, text: '#17445a' };

/** width／height／insets 是畫布可見的設計尺寸；回傳的 frame.scale 把 CSS px 版面放回設計座標 */
export function academyReplaceScreen(
    width: number, height: number, cssPerDesign: number, view: AcademyTacticReplaceViewState, page: number, insets: UxInsets = ZERO,
): AcademyReplaceScreen {
    const s = cssPerDesign > 0 ? cssPerDesign : 1;
    const w = width * s;
    const h = height * s;
    const safe = { x: insets.left * s, y: insets.top * s, w: w - (insets.left + insets.right) * s, h: h - (insets.top + insets.bottom) * s };
    const frame: UxFrame = { portrait: true, scale: 1 / s, w, h, safe };
    const t = view.texts;
    // 待收新牌的決定視窗：用共用白瓷元件，多一顆「先不決定」
    const cancel = view.actives.tacticReplaceCancel === true;
    const confirming = view.actives.tacticReplaceGiveUpConfirm === true;
    /** 橫拿的決定視窗：手牌兩欄，放棄佔第六格，一次看完不分頁 */
    const grid = cancel && safe.w > safe.h;
    const panelW = Math.min(grid ? WIDE_PANEL_W : MAX_PANEL_W, safe.w - 8);
    const innerW = panelW - PAD * 2;
    const textH = (value: string, size: number): number => Math.ceil(uxLineCount(value, size, innerW) * size * UX_LINE);

    const rows: number[] = [];
    for (let i = 0; i < ACADEMY_TACTIC_REPLACE_MAX_ROWS; i++) if (view.actives[`tacticReplaceItem${i}`]) rows.push(i);

    const titleH = textH(t.tacticReplaceTitle, TITLE);
    const newLine = `${t.tacticReplaceNewLabel}：${t.tacticReplaceNewName}`;
    const newH = textH(newLine, FONT + 1);
    const labelH = Math.ceil(FONT * UX_LINE);
    const hintH = textH(t.tacticReplaceHint, FONT);
    const listH = rows.length * (TAP + GAP);
    const cancelH = cancel ? TAP + GAP : 0;
    const fixed = PAD * 2 + titleH + newH + GAP + (grid ? 0 : TAP) + cancelH;
    const gridRows = Math.ceil((rows.length + 1) / 2);
    const bodyH = grid ? gridRows * (TAP + GAP) : listH;
    // 高度夠才放說明與欄位名；矮畫面（畫布停住）讓給清單。橫拿決定視窗的操作說明一定放
    const showHint = grid || fixed + hintH + labelH + GAP * 2 + bodyH <= safe.h;
    const showLabel = fixed + (showHint ? hintH + GAP : 0) + labelH + GAP + bodyH <= safe.h;
    const head = fixed + (showHint ? hintH + GAP : 0) + (showLabel ? labelH + GAP : 0);
    const perPage = grid ? Math.max(1, rows.length) : Math.max(1, Math.min(rows.length, Math.floor((safe.h - head) / (TAP + GAP))));
    const pages = Math.max(1, Math.ceil(rows.length / perPage));
    const at = Math.min(Math.max(0, page), pages - 1);
    const shown = rows.slice(at * perPage, (at + 1) * perPage);

    const panelH = head + (grid ? gridRows : perPage) * (TAP + GAP);
    const px = safe.x + (safe.w - panelW) / 2;
    const py = safe.y + Math.max(0, (safe.h - panelH) / 2);
    const x = px + PAD;
    let y = py + PAD;
    const items: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w, h },
        { k: 'box', style: 'panel', paint: PANEL, x: px, y: py, w: panelW, h: panelH, ...(cancel ? { material: 'panel' as const } : {}) },
    ];
    const text = (value: string, size: number, boxH: number, color: 'ink' | 'brown', bold: boolean): void => {
        items.push({ k: 'text', text: value, size, color, bold, wrap: true, align: 'center', valign: 'middle', x, y, w: innerW, h: boxH });
        y += boxH;
    };
    text(t.tacticReplaceTitle, TITLE, titleH, 'brown', true);
    if (showHint) { y += GAP; text(t.tacticReplaceHint, FONT, hintH, 'ink', false); }
    text(newLine, FONT + 1, newH, 'ink', true);
    y += GAP;
    if (showLabel) {
        text(pages > 1 ? `${t.tacticReplaceCurrentLabel} ${at + 1}/${pages}` : t.tacticReplaceCurrentLabel, FONT, labelH, 'brown', true);
        y += GAP;
    }
    /** 決定視窗的鈕套白瓷；戰法換法視窗照原樣 */
    const porcelain = cancel ? { material: 'sub' as const } : {};
    const cellW = grid ? (innerW - GAP) / 2 : innerW;
    const cell = (n: number): UxRect => (grid
        ? { x: x + (n % 2) * (cellW + GAP), y: y + Math.floor(n / 2) * (TAP + GAP), w: cellW, h: TAP }
        : { x, y: y + n * (TAP + GAP), w: cellW, h: TAP });
    shown.forEach((i, n) => {
        items.push({ k: 'button', name: `AcademyReplaceItem${i}`, action: `item${i}`, style: 'row', paint: ROW, label: t[`tacticReplaceItemName${i}`], size: FONT + 1, ...porcelain, ...cell(n) });
    });

    const by = py + panelH - PAD - TAP - cancelH;
    const side = pages > 1 ? ARROW_W + GAP : 0;
    const giveUpAt: UxRect = grid ? cell(shown.length) : { x: x + side, y: by, w: innerW - side * 2, h: TAP };
    items.push({
        k: 'button', name: 'AcademyReplaceGiveUp', action: 'giveUp', style: cancel ? 'row' : 'gold', label: t.tacticReplaceGiveUpLabel, size: FONT + 1,
        paint: confirming ? CONFIRM_RED : cancel ? WHITE : MAIN, ...porcelain, ...(confirming ? { materialTint: CONFIRM_TINT } : {}), ...giveUpAt,
    });
    if (cancel) {
        const cw = grid ? cellW : innerW;
        items.push({ k: 'button', name: 'AcademyReplaceCancel', action: 'cancel', style: 'row', paint: WHITE, label: t.tacticReplaceCancelLabel, size: FONT + 1, ...porcelain, x: x + (innerW - cw) / 2, y: py + panelH - PAD - TAP, w: cw, h: TAP });
    }
    if (pages > 1) {
        items.push({ k: 'button', name: 'AcademyReplacePrev', action: 'page:-1', style: 'dark', paint: ARROW, label: '‹', size: 22, disabled: at <= 0, x, y: by, w: ARROW_W, h: TAP });
        items.push({ k: 'button', name: 'AcademyReplaceNext', action: 'page:1', style: 'dark', paint: ARROW, label: '›', size: 22, disabled: at >= pages - 1, x: x + innerW - ARROW_W, y: by, w: ARROW_W, h: TAP });
    }
    return { frame, items, page: at, pages };
}
