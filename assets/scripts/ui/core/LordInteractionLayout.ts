// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292)
/** LordInteractionLayout — places the parts of the visiting-lord window. Pure, no cc. */
import { UI_KIT, uiPopupLayout, type UiBox, type UiInsets, type UiSize } from '../kit/UiKitLogic';
import type { UiPopupView } from '../kit/UiKitTypes';
import type { InteractionView } from './LordInteractionController';
import { onboardingLines } from './OnboardingCardLogic';

export const LORD_PANEL_CSS = { titleFont: 18, face: 76, line: 22, bubblePad: 12, gap: 10 } as const;

export interface LordPanelLayout {
    panel: UiBox; title: UiBox; face: UiBox; name: UiBox; body: UiBox; speech: UiBox; buttons: UiBox[];
}

type Words = Pick<InteractionView, 'opening' | 'body' | 'options'>;

/** The window grows with its text; the shared popup rules keep it inside the safe area */
export function lordPanelLayout(host: UiSize, insets: UiInsets, cssScale: number, words: Words): LordPanelLayout {
    const css = Math.max(0.01, cssScale);
    const px = (value: number): number => value / css;
    const { face, line, bubblePad, gap } = LORD_PANEL_CSS;
    const view: UiPopupView = {
        key: 'lord-visit', size: 'small', minButtonCss: Math.max(...words.options.map((o) => Array.from(o.label).length * UI_KIT.buttonFont + 32)), title: { literal: '' }, close: { corner: false, mask: false },
        buttons: words.options.map((option, i) => ({ id: `lordVisit.option${i}`, role: 'secondary', text: { literal: option.label } })),
    };
    const count = (text: string, width: number): number => onboardingLines(text, width, Math.ceil(px(UI_KIT.bodyFont))).split('\n').length;
    // Heights are wanted per width: ask the shared rules for the width first
    const width = uiPopupLayout(host, insets, css, view, 0).content.w;
    const bodyW = width - px(face + gap);
    const bodyCss = Math.max(1, count(words.body, bodyW)) * line;
    const topCss = Math.max(face, line + bodyCss);
    const speechCss = count(words.opening, width - px(bubblePad * 2)) * line + bubblePad;
    const { panel, title, content, buttons } = uiPopupLayout(host, insets, css, view, topCss + gap + speechCss);

    const left = content.x - content.w / 2;
    const top = content.y + content.h / 2;
    const textX = left + px(face + gap) + bodyW / 2;
    // A low screen squeezes the speech last: body and speech share what is left
    const room = content.h - px(gap);
    const topH = Math.min(px(topCss), room * topCss / (topCss + speechCss) + 0.01);
    const speechH = Math.min(px(speechCss), room - topH);
    return {
        panel, title, buttons,
        face: { x: left + px(face / 2), y: top - px(face / 2), w: px(face), h: px(face) },
        name: { x: textX, y: top - px(line / 2), w: bodyW, h: px(line) },
        body: { x: textX, y: top - px(line) - (topH - px(line)) / 2, w: bodyW, h: topH - px(line) },
        speech: { x: content.x, y: top - topH - px(gap) - speechH / 2, w: content.w, h: speechH },
    };
}

/** w holds the longest line of the four languages at the smallest text size (tests/LordFloatWidth) */
const FLOAT_CSS = { w: 270, h: 30, gap: 4, rise: 40, edge: 8 } as const;

export interface LordFloats { tags: UiBox[]; /** They took the place of the choices, which are done with by then */ row: boolean }

/** Where the change tags appear: above the window, or in the row of the choices when there is no room above */
export function lordFloats(host: UiSize, insets: UiInsets, cssScale: number, box: LordPanelLayout, count: number): LordFloats {
    const px = (value: number): number => value / Math.max(0.01, cssScale);
    const { w, h, gap, rise, edge } = FLOAT_CSS;
    const { panel, speech, buttons } = box;
    const panelTop = panel.y + panel.h / 2;
    const index = Array.from({ length: count }, (_, i) => i);
    const stackH = count * h + (count - 1) * gap;
    if (host.height / 2 - insets.top - panelTop >= px(edge * 2 + stackH + rise)) {
        const first = panelTop + px(edge + stackH - h / 2);
        return { row: false, tags: index.map((i) => ({ x: panel.x, y: first - i * px(h + gap), w: px(w), h: px(h) })) };
    }
    // Choices one above the other: one tag in the place of each
    if (buttons.length > 1 && buttons[0].y !== buttons[1].y && count <= buttons.length) {
        const wide = Math.min(px(w), host.width - insets.left - insets.right - px(edge * 2));
        return { row: true, tags: index.map((i) => ({ ...buttons[i], w: Math.max(buttons[i].w, wide), h: px(h) })) };
    }
    const y = buttons.length > 0 ? buttons[0].y : speech.y;
    // Side by side across the screen, not only the window; more rows upwards when they do not fit
    const room = host.width - insets.left - insets.right - px(edge * 2);
    const cols = Math.max(1, Math.min(count, Math.floor((room + px(edge)) / px(w + edge))));
    const each = Math.min(px(w), (room - (cols - 1) * px(edge)) / cols);
    const rows = Math.ceil(count / cols);
    return {
        row: true,
        tags: index.map((i) => {
            const r = Math.floor(i / cols);
            const inRow = r < rows - 1 ? cols : count - cols * (rows - 1);
            const left = speech.x - (inRow * each + (inRow - 1) * px(edge)) / 2;
            return { x: left + each / 2 + (i - r * cols) * (each + px(edge)), y: y + (rows - 1 - r) * px(h + gap), w: each, h: px(h) };
        }),
    };
}
