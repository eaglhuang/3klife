/**
 * RedLetterComposeView — 紅顏往來「寫信頁」（B 段畫面）。
 * 玩家選題材與語氣，寄出前先看到信的內容（2～3 種寫法選一種）。
 * 寄出按鈕放右下，未選寫法或寫法數量不合格時為灰色、不可寄。
 * 寫法的實際文字由 i18n（Antigravity 寫）提供；這裡只顯示。
 * 旗標關閉時 openRedLetterCompose() 回 null。
 */
import { Node } from 'cc';
import { canSend, composeOptionsFor, isRedLetterUiEnabled, paperStyleFor } from '../RedLetterUiModel';
import { makeLabel, newUiNode, placeBox } from './LifeUiKit';
import {
    colorOf,
    makeRedLetterButton,
    makeStretchPaper,
    makeTextBlock,
    placeRect,
    RED_LETTER_INK,
    RED_LETTER_PICKED,
    setFill,
    type RedLetterRect,
} from './RedLetterViewKit';
import type { Translate } from './LifePanelView';

export interface RedLetterComposeOpts {
    t: Translate;
    parent: Node;
    rect: RedLetterRect;
    /** 題材選項的 i18n key（佔位，由 Antigravity 定稿） */
    topicKeys: readonly string[];
    /** 語氣選項的 i18n key */
    toneKeys: readonly string[];
    /** 寫法選項的 i18n key（2～3 個；超過取前 3，不足則不可寄） */
    optionKeys: readonly string[];
    onSend: (pick: { topic: number; tone: number; option: number }) => void;
    onBack: () => void;
}

const CHIP_H = 56;
const CHIP_GAP = 12;

/** 建立寫信頁；旗標關閉回 null。選項變動時整頁重建（節點少，簡單穩定） */
export function openRedLetterCompose(opts: RedLetterComposeOpts): Node | null {
    if (!isRedLetterUiEnabled()) return null;
    const root = newUiNode('RedLetterCompose', opts.parent);
    placeRect(root, opts.rect);
    const options = composeOptionsFor(opts.optionKeys);
    const picks = { topic: 0, tone: 0, option: null as number | null };

    const build = (): void => {
        root.removeAllChildren();
        const { t, rect } = opts;
        const title = makeLabel(root, 'Title', 40, colorOf(RED_LETTER_INK));
        placeBox(title.node, 0, rect.h - 70, rect.w, 60);
        title.string = t('ui.red_letter.compose.title');

        let y = rect.h - 130;
        y = chipRow(root, opts.t, 'Topic', opts.topicKeys, picks.topic, y, rect.w, (i) => {
            picks.topic = i;
            build();
        });
        y = chipRow(root, opts.t, 'Tone', opts.toneKeys, picks.tone, y - CHIP_GAP, rect.w, (i) => {
            picks.tone = i;
            build();
        });

        // 2～3 種寫法選一種
        y -= CHIP_GAP;
        options.options.forEach((key, i) => {
            const selected = picks.option === i;
            const btn = makeRedLetterButton(root, `Option_${i}`, t(key), { x: 16, y: y - CHIP_H, w: rect.w - 32, h: CHIP_H }, true, () => {
                picks.option = i;
                build();
            });
            if (selected) setFill(btn, RED_LETTER_PICKED);
            y -= CHIP_H + CHIP_GAP;
        });
        if (!options.ok) {
            const warn = makeLabel(root, 'Warn', 30, colorOf(RED_LETTER_INK));
            placeBox(warn.node, 16, y - 40, rect.w - 32, 40);
            warn.string = t('ui.red_letter.compose.no_options');
        }

        // 預覽（寄出前先看到信的內容）
        const preview = makeStretchPaper(root, 'Preview', paperStyleFor('mine'), { x: 16, y: 88, w: rect.w - 32, h: Math.max(80, y - 88 - 16) });
        const text = picks.option !== null ? t(options.options[picks.option]) : t('ui.red_letter.compose.preview_placeholder');
        makeTextBlock(preview, 'PreviewBody', text, { x: 0, y: 0, w: rect.w - 32, h: Math.max(80, y - 88 - 16) }, 32);

        // 底列：返回（左）、寄出（右下，可按條件）
        makeRedLetterButton(root, 'BtnBack', t('ui.red_letter.compose.back'), { x: 16, y: 8, w: 160, h: 56 }, true, opts.onBack);
        const ok = canSend(options, picks.option);
        makeRedLetterButton(root, 'BtnSend', t('ui.red_letter.compose.send'), { x: rect.w - 216, y: 8, w: 200, h: 56 }, ok, () => {
            if (picks.option === null) return;
            opts.onSend({ topic: picks.topic, tone: picks.tone, option: picks.option });
        });
    };

    build();
    return root;
}

function chipRow(
    parent: Node,
    t: Translate,
    name: string,
    keys: readonly string[],
    picked: number,
    y: number,
    w: number,
    onPick: (i: number) => void,
): number {
    const n = Math.max(1, keys.length);
    const cw = (w - 32 - CHIP_GAP * (n - 1)) / n;
    keys.forEach((key, i) => {
        const btn = makeRedLetterButton(parent, `${name}_${i}`, t(key), { x: 16 + i * (cw + CHIP_GAP), y: y - CHIP_H, w: cw, h: CHIP_H }, true, () => onPick(i));
        if (i === picked) setFill(btn, RED_LETTER_PICKED);
    });
    return y - CHIP_H;
}
