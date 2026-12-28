/**
 * RedLetterMailboxView — 紅顏往來「信箱列表」（B 段畫面）。
 * 每位寄信者一列：頭像（素粉色塊佔位）、名字、未讀紅點。
 * 入口 openRedLetterMailbox()：旗標關閉時直接回 null，不建任何節點。
 * 不掛進 LobbyScene（由之後的接線負責）。
 */
import { Node } from 'cc';
import { isRedLetterUiEnabled, mailboxRows, showsRedDot, type RedLetterMailboxRow } from '../RedLetterUiModel';
import type { RedLetterBox } from '../../../core/systems/RedLetterLogic';
import { makeBox, makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';
import { colorOf, makePlaceholderBlock, makeRedLetterButton, placeRect, RED_LETTER_DOT, RED_LETTER_INK, type RedLetterRect } from './RedLetterViewKit';
import type { Translate } from './LifePanelView';

export interface RedLetterMailboxOpts {
    t: Translate;
    parent: Node;
    rect: RedLetterRect;
    boxes: Readonly<Record<string, RedLetterBox>>;
    lastReadSeq: Readonly<Record<string, number>>;
    nameOf: (personId: string) => string;
    onOpen: (personId: string) => void;
    onClose: () => void;
}

const ROW_H = 120;
const AVATAR = 96;
const DOT = 18;

/** 建立信箱列表；旗標關閉回 null */
export function openRedLetterMailbox(opts: RedLetterMailboxOpts): Node | null {
    if (!isRedLetterUiEnabled()) return null;
    const { t, rect } = opts;
    const root = newUiNode('RedLetterMailbox', opts.parent);
    placeRect(root, rect);

    const title = makeLabel(root, 'Title', 40, colorOf(RED_LETTER_INK));
    placeBox(title.node, 0, rect.h - 70, rect.w, 60);
    title.string = t('ui.red_letter.mail.title');

    const rows: RedLetterMailboxRow[] = mailboxRows(opts.boxes, opts.lastReadSeq);
    if (rows.length === 0) {
        const empty = makeLabel(root, 'Empty', 34, colorOf(RED_LETTER_INK));
        placeBox(empty.node, 0, rect.h / 2, rect.w, 60);
        empty.string = t('ui.red_letter.mail.empty');
    }

    rows.forEach((row, i) => {
        const y = rect.h - 90 - (i + 1) * ROW_H;
        const r = newUiNode(`Row_${row.personId}`, root);
        placeBox(r, 0, y, rect.w, ROW_H);
        makePlaceholderBlock(r, 'Avatar', '#F2B8C6', { x: 12, y: 12, w: AVATAR, h: AVATAR });

        const name = makeLabel(r, 'Name', 34, colorOf(RED_LETTER_INK), 'left');
        placeBox(name.node, 12 + AVATAR + 16, 40, rect.w - AVATAR - 120, 44);
        name.string = opts.nameOf(row.personId);

        if (showsRedDot(row)) {
            const dot = makeBox(r, 'UnreadDot', colorOf(RED_LETTER_DOT));
            placeBox(dot, rect.w - 44, ROW_H / 2 - DOT / 2, DOT, DOT);
        }

        // 整列可點：開啟往來頁
        onTapButton(r, () => opts.onOpen(row.personId));
    });

    makeRedLetterButton(root, 'BtnBack', t('ui.red_letter.mail.back'), { x: 12, y: 12, w: 160, h: 56 }, true, opts.onClose);
    return root;
}
