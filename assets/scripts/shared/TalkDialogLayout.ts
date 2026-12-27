/**
 * TalkDialogLayout — 點大廳武將的對白框版面（使用者 iPhone 實機回報 1226）。
 * 左頭像、右邊名在上詞在下；字至少 18 css px。座標以框中心為原點，單位是設計單位。
 */
export const TALK_FONT_CSS = 18;
const PAD_CSS = 12;
const FACE_CSS = 56;
const LINE_CSS = 25;
const CHOICE_CSS = 48;
const MAX_LINES = 6;

export interface TalkBox { x: number; y: number; w: number; h: number }

export interface TalkDialogLayout {
    w: number; h: number; font: number; lineHeight: number;
    face: TalkBox; name: TalkBox; text: TalkBox; choices: TalkBox | null;
}

/** 顯示秒數：隨字數加長，至少 3 秒、最多 12 秒 */
export function talkSeconds(text: string): number {
    return Math.min(12, Math.max(3, 1.5 + Array.from(text).length * 0.2));
}

/** px＝1 css px 是幾個設計單位 */
export function talkDialogLayout(maxWidth: number, px: number, text: string, hasChoices: boolean): TalkDialogLayout {
    const w = Math.min(maxWidth - 2 * PAD_CSS * px, 460 * px);
    const textW = w - (PAD_CSS * 3 + FACE_CSS) * px;
    const cells = Array.from(text).reduce((n, ch) => n + (ch.charCodeAt(0) < 0x2e80 ? 0.55 : 1), 0);
    const columns = Math.max(1, Math.floor(textW / (TALK_FONT_CSS * px)));
    const lines = Math.max(1, Math.min(MAX_LINES, Math.ceil(cells / columns)));
    // Label 的行高取整數；框再留 0.3 行，避免 SHRINK 把字縮到 18 css px 以下
    const lineHeight = Math.ceil(LINE_CSS * px);
    const nameH = Math.ceil(lineHeight * 1.3);
    const textH = Math.ceil((lines + 0.3) * lineHeight);
    const body = Math.max(FACE_CSS * px, nameH + textH);
    const h = body + (PAD_CSS * 2 + (hasChoices ? CHOICE_CSS : 0)) * px;
    const top = h / 2 - PAD_CSS * px;
    const textX = -w / 2 + (PAD_CSS * 2 + FACE_CSS) * px + textW / 2;
    return {
        w, h, font: Math.ceil(TALK_FONT_CSS * px), lineHeight,
        face: { x: -w / 2 + (PAD_CSS + FACE_CSS / 2) * px, y: top - FACE_CSS * px / 2, w: FACE_CSS * px, h: FACE_CSS * px },
        name: { x: textX, y: top - nameH / 2, w: textW, h: nameH },
        text: { x: textX, y: top - nameH - textH / 2, w: textW, h: textH },
        choices: hasChoices ? { x: 0, y: -h / 2 + CHOICE_CSS * px / 2 + 4 * px, w: w - 2 * PAD_CSS * px, h: CHOICE_CSS * px } : null,
    };
}
