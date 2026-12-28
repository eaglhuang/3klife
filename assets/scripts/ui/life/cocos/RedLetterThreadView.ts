/**
 * RedLetterThreadView — 紅顏往來「往來頁」（B 段畫面，直屏）。
 * 她的信：淡粉絲綢信箋；我的回信：米白箋。
 * 新信先顯示摺好的信封（絲帶信箋），點開才展開（envelope = 'folded' → 'opened'）。
 * 底圖可拉伸（SLICED），長短信不變形。回信、寄出按鈕放右下，高度至少 44px。
 * 旗標關閉時 openRedLetterThread() 回 null。
 */
import { Node } from 'cc';
import { envelopeStateFor, isRedLetterUiEnabled, paperStyleFor, type RedLetterEnvelopeState, type RedLetterSender } from '../RedLetterUiModel';
import { makeLabel, newUiNode, onTapButton, placeBox } from './LifeUiKit';
import {
    colorOf,
    makePlaceholderBlock,
    makeRedLetterButton,
    makeStretchPaper,
    makeTextBlock,
    placeRect,
    RED_LETTER_INK,
    type RedLetterRect,
} from './RedLetterViewKit';
import type { Translate } from './LifePanelView';

export interface RedLetterThreadOpts {
    t: Translate;
    parent: Node;
    rect: RedLetterRect;
    seq: number;
    sender: RedLetterSender;
    /** 信件本文；null 時顯示佔位字（台詞由 Antigravity 寫，這裡不自寫） */
    body: string | null;
    /** 已開過的信（openedSeqs 由呼叫端保存）；新信預設 folded */
    openedSeqs: ReadonlySet<number>;
    /** 點信封時回呼；呼叫端把 seq 加入 openedSeqs 後重建畫面 */
    onOpenEnvelope: (seq: number) => void;
    /** 有值才顯示「回信」按鈕（我的回信頁不顯示） */
    onReply?: () => void;
    onBack: () => void;
}

const BAR_H = 64;
const BTN_W = 200;
const BTN_H = 56;

/** 建立往來頁；旗標關閉回 null */
export function openRedLetterThread(opts: RedLetterThreadOpts): Node | null {
    if (!isRedLetterUiEnabled()) return null;
    const { t, rect } = opts;
    const root = newUiNode('RedLetterThread', opts.parent);
    placeRect(root, rect);

    const state: RedLetterEnvelopeState = envelopeStateFor(opts.seq, opts.openedSeqs);
    const paperH = rect.h - BAR_H - 16;

    if (state === 'folded') {
        // 摺好的信封（絲帶信箋佔位）：點開才展開
        const env = makeStretchPaper(root, 'Envelope', paperStyleFor(opts.sender), { x: 24, y: rect.h / 2 - 180, w: rect.w - 48, h: 360 });
        makePlaceholderBlock(env, 'Ribbon', '#E8A0B4', { x: (rect.w - 48) / 2 - 12, y: 0, w: 24, h: 360 });
        const hint = makeLabel(env, 'Hint', 32, colorOf(RED_LETTER_INK));
        placeBox(hint.node, 0, 150, rect.w - 48, 50);
        hint.string = t('ui.red_letter.thread.sealed');
        onTapButton(env, () => opts.onOpenEnvelope(opts.seq));
    } else {
        // 展開的信箋（可拉伸底圖）
        const paper = makeStretchPaper(root, 'Paper', paperStyleFor(opts.sender), { x: 16, y: BAR_H + 16, w: rect.w - 32, h: paperH });
        // 角落花紋與小印（佔位方塊）
        makePlaceholderBlock(paper, 'CornerFlower', '#F0C4D2', { x: rect.w - 32 - 120, y: paperH - 120, w: 104, h: 104 });
        makePlaceholderBlock(paper, 'Stamp', '#D9A0A0', { x: 16, y: 16, w: 72, h: 72 });
        makeTextBlock(
            paper,
            'Body',
            opts.body ?? t('ui.red_letter.thread.body_placeholder'),
            { x: 0, y: 120, w: rect.w - 32, h: paperH - 240 },
            34,
        );
    }

    // 底列：返回（左）、回信（右下）
    makeRedLetterButton(root, 'BtnBack', t('ui.red_letter.thread.back'), { x: 16, y: 8, w: 160, h: BTN_H }, true, opts.onBack);
    if (opts.onReply) {
        makeRedLetterButton(root, 'BtnReply', t('ui.red_letter.thread.reply'), { x: rect.w - BTN_W - 16, y: 8, w: BTN_W, h: BTN_H }, true, opts.onReply);
    }
    return root;
}
