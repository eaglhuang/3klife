// @spec-source → 大廳系統 開場信件（PROG-2-1302）；1227-b 直拿字級
/** OpeningLetterPage — 開場信整頁：字級固定、長信用捲的不縮字，確認鈕固定在底。 */
import { Label, Node } from 'cc';
import { OPENING_LETTER_PAGE, openingLetterTextHeight, openingLetterViewHeight, splitLetterParagraphs } from '../../core/systems/OpeningLetter';
import { estimateTextWidth } from '../core/PremiumKitLogic';
import { UI_KIT } from '../kit/UiKitLogic';
import { mountUiButton } from '../kit/UiButton';
import { uiInk, uiLabel, uiMaterial, uiNode, uiPx, uiScroll, uiScrollSize, uiWrite } from '../kit/UiKitNodes';
import { mountUiPopup } from '../kit/UiPopup';

/**
 * 讀信頁文字與選用參數。
 * - reply 不傳：畫面與舊版完全相同（只有確認鈕）。
 * - reply 有傳：底部先顯示選項鈕；選了之後，回應一行接在信文後面，再顯示確認鈕（BtnCloseOpeningLetter）。
 * - paper：信箋樣式 key（占位，例如 'plum_petal_b'）。不傳＝現有底圖不變。
 *   信箋規則（貼圖之後才套用）：整張圖等比顯示；字區放中間留白；字多就讓內文捲動，不拉長紙；不做三段拉伸。
 *   本輪還沒有貼圖，paper 只是資料欄位，不改畫面。
 */
export interface OpeningLetterPageText {
    title: string;
    body: string;
    button: string;
    reply?: {
        options: readonly { id: string; label: string }[];
        responseOf: (id: string) => string | null;
    };
    paper?: string;
}

export interface OpeningLetterPageHandle {
    /** 整頁節點：宿主重排開場層序時要排在開信宿主之上 */
    readonly node: Node;
    /** 蓋回同層最上面（舊面板被提到前面之後用） */
    front(): void;
    destroy(): void;
}

export function mountOpeningLetterPage(parent: Node, text: OpeningLetterPageText, onClose: () => void): OpeningLetterPageHandle {
    let body: Node | null = null;
    let width = 0;
    let height = 0;
    // 回一句狀態：只存在這一次開信的畫面裡，不寫存檔
    let replied = false;
    let replyLine = '';
    const draw = (): void => {
        if (width <= 0 || !body) return;
        body.destroyAllChildren();
        const gap = uiPx(OPENING_LETTER_PAGE.gap);
        const buttonH = uiPx(OPENING_LETTER_PAGE.button);
        // 橫拿很寬時收窄，一行不要太長
        const w = Math.min(width, uiPx(OPENING_LETTER_PAGE.maxWidth));
        // 信的標題用彈窗自己的標題列（那一列本來就會保留），內容區全部給本文
        const available = Math.max(0, height - buttonH - gap);
        const list = uiScroll(body, 'LetterScroll');
        const paragraphs = splitLetterParagraphs(text.body);
        const reply = text.reply;
        if (reply && replied && replyLine.length > 0) paragraphs.push(replyLine);
        const textH = uiPx(openingLetterTextHeight(paragraphs, w / uiPx(1), estimateTextWidth));
        const label = uiLabel(list.content, 'LetterBody');
        uiWrite(label, paragraphs.join('\n\n'), { x: 0, y: -textH / 2, w, h: textH }, OPENING_LETTER_PAGE.body, true);
        const line = Math.ceil(uiPx(OPENING_LETTER_PAGE.line));
        label.lineHeight = line;
        label.horizontalAlign = 0;
        label.verticalAlign = 0;
        uiInk(label, uiMaterial(body), false);
        const viewH = openingLetterViewHeight(available, textH, line);
        uiScrollSize(list, { x: 0, y: height / 2 - viewH / 2, w, h: viewH }, textH);
        // 估高多留一行；扣掉它仍超出才提示下面還有
        if (textH - line > viewH) {
            const more = uiLabel(body, 'LetterMore');
            uiWrite(more, '▼', { x: 0, y: -height / 2 + buttonH + gap / 2, w, h: gap }, UI_KIT.tagFont);
            // 只有一個符號、框比行高矮：不讓引擎把它縮小
            more.overflow = Label.Overflow.NONE;
            uiInk(more, uiMaterial(body), false);
        }

        const bottomY = -height / 2 + buttonH / 2;
        if (reply && !replied) {
            // 選項鈕平分底部一列
            const n = Math.max(1, reply.options.length);
            const optionW = (w - gap * (n - 1)) / n;
            reply.options.forEach((option, i) => {
                const x = -w / 2 + optionW / 2 + i * (optionW + gap);
                const pick = mountUiButton(body!, { id: `openingLetter.reply.${option.id}`, role: 'secondary', text: { literal: option.label } }, (event) => {
                    if (event.type !== 'press') return;
                    replied = true;
                    replyLine = reply.responseOf(option.id) ?? '';
                    draw();
                });
                pick.node.name = `BtnOpeningLetterReply_${option.id}`;
                pick.place(x, bottomY, optionW, buttonH);
            });
            return;
        }

        const button = mountUiButton(body, { id: 'openingLetter.close', role: 'primary', text: { literal: text.button } }, (event) => {
            if (event.type === 'press') onClose();
        });
        // 自動測試靠這個名字點
        button.node.name = 'BtnCloseOpeningLetter';
        button.place(0, bottomY, w, buttonH);
    };
    const popup = mountUiPopup(parent, { key: 'openingLetter', size: 'full', title: { literal: text.title }, titleCss: OPENING_LETTER_PAGE.title, close: { corner: false, mask: false }, back: false }, (event) => {
        if (event.type === 'relayout') { width = event.width; height = event.height; draw(); }
    });
    body = uiNode(popup.content, 'OpeningLetterBody');
    ({ width, height } = popup.contentSize());
    draw();
    return {
        node: popup.node,
        front: () => { if (popup.node.isValid) popup.node.setSiblingIndex(parent.children.length - 1); },
        destroy: () => popup.destroy(),
    };
}
