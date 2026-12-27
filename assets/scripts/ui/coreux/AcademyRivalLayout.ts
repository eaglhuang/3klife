// @spec-source → 學府手機版「勁敵期中／期末比試結果」頁（裁定要做）；風格同 AcademyMobileSkin「生活模擬風」
/**
 * AcademyRivalLayout — 勁敵比試結果頁的直式與橫拿版面（純 TS，不依賴 cc）。
 *
 * 勝負、雙方分數、台詞鍵都是引擎算好的（AcademyRival.rivalResultOf），本檔只排版。
 * progress 0～1 控制分數滾動；未到 1 之前不露出勝負與台詞，點畫面任何地方＝直接看結果。
 * 新文案走翻譯鍵（i18n-requests/academy-rival-1224.json），語系檔還沒收之前退回這裡的繁中。
 * 邏輯尺寸下字級最小 16（360×640 換算 ≈ 14 螢幕像素）。
 */
import type { AcademyRivalResult } from '../../core/systems/nurture/AcademyRival';
import generalsIndexRaw from '../../../resources/data/generals-index.json';
import { rivalChibiOf, studentChibiOf, studentHeroOf, studentShadowOf } from './AcademyMobileArt';
import { BUTTON, CARD, CHIP, SKIN, flat, glyph } from './AcademyMobileSkin';
import { uxBackdrop, uxFitText, uxFrame, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { academyWideFrame } from './AcademyWidePageLayout';
import { generalIdFromKey } from '../../core/systems/GeneralArtPaths';

const K = 'ui.academy.rivalpage.';

export const ACADEMY_RIVAL_PAGE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title.midterm`]: '期中比試',
    [`${K}title.final`]: '期末比試',
    [`${K}vs`]: '對決',
    [`${K}verdict.win`]: '勝利！',
    [`${K}verdict.lose`]: '惜敗',
    [`${K}verdict.draw`]: '平手',
    [`${K}rolling`]: '比分揭曉中…',
    [`${K}diff.win`]: '你比{0}多了 {1} 分',
    [`${K}diff.lose`]: '{0}比你多 {1} 分',
    [`${K}diff.draw.near`]: '你和{0}只差 {1} 分',
    [`${K}diff.draw.even`]: '你和{0}同分',
    [`${K}reveal`]: '直接看結果',
    [`${K}continue`]: '繼續',
};

export interface AcademyRivalPageInput {
    readonly result: Readonly<AcademyRivalResult>;
    readonly studentName: string;
    readonly studentId: string;
    readonly studentArtId?: string;
    readonly studentGender?: string | null;
    readonly studentAge?: number | null;
    /** 學生陣營；沒給就查武將索引（子嗣查不到＝勁敵用預設 Q 版） */
    readonly studentFaction?: string | null;
}

/** 武將索引（generals-index）的陣營：只用來找學生自己的陣營；查不到（子嗣等）回 null，勁敵改用預設 */
const FACTION_BY_ID: ReadonlyMap<string, string> = new Map(
    ((generalsIndexRaw as unknown as { data?: { uid?: string; faction?: string }[] }).data ?? [])
        .flatMap((row) => (row.uid && row.faction ? [[row.uid, row.faction] as const] : [])),
);
export function academyRivalFactionOf(artId: string): string | null {
    return FACTION_BY_ID.get(generalIdFromKey(artId)) ?? null;
}

/** 勁敵 Q 版的淡色調（乘在圖上，讓它和學生本人不同色） */
export const RIVAL_PIC_TINT = '#f4d0c8';
const BG = 'life/scenes/edu_academy';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const PAD = 12;
const GAP = 10;
const FONT_MIN = 16;
const TITLE_H = 52;
const NAME_H = 34;
const SCORE_H = 62;
const VERDICT_H = 66;
const DIFF_H = 26;
const BUBBLE_H = 112;
export const ACADEMY_RIVAL_BTN_H = 72;

type Lookup = (key: string) => string;

function textOf(lookup: Lookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_RIVAL_PAGE_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (m, i: string) => (args[Number(i)] === undefined ? m : String(args[Number(i)])));
}

/** 單行字：放不下就縮字級（下限 16；再放不下交給畫面的 SHRINK） */
function fitLine(text: string, size: number, width: number): number {
    let s = size;
    while (s > FONT_MIN && uxTextWidth(text, s) > width) s--;
    return s;
}

/** 滾動中的分數（先快後慢） */
export function academyRivalShownScore(score: number, progress: number): number {
    const p = Math.max(0, Math.min(1, progress));
    return Math.round(score * (1 - (1 - p) ** 3));
}

/** 對站兩人的圖：學生本人；勁敵用同陣營的核可 Q 版全身（固定挑選、不會是學生本人），載不到才退回剪影 */
function rivalArtOf(input: AcademyRivalPageInput): { student: string[]; shadow: string; rival: readonly string[]; rivalShadow: string } {
    const target = { gender: input.studentGender, age: input.studentAge };
    const artId = input.studentArtId ?? input.studentId;
    const shadow = studentShadowOf(target);
    const faction = input.studentFaction !== undefined ? input.studentFaction : academyRivalFactionOf(artId);
    return {
        student: [...studentChibiOf(artId, target), ...studentHeroOf(artId, target).filter((p) => p !== shadow), shadow],
        shadow,
        rival: rivalChibiOf(input.result.schoolId, faction, artId),
        rivalShadow: studentShadowOf({ gender: 'm' }),
    };
}

export function academyRivalScreen(
    width: number, height: number, input: AcademyRivalPageInput, progress: number, lookup: Lookup, insets: UxInsets = ZERO,
): { frame: UxFrame; items: UxItem[] } {
    // 寬大於高＝橫拿：邏輯高 375，字與鈕照手機實際大小
    const wide = width > height;
    const f = wide ? academyWideFrame(width, height, insets) : uxFrame(width, height, insets);
    const r = input.result;
    const done = progress >= 1;
    const { x, y, w, h } = f.safe;
    const left = x + PAD;
    const iw = w - PAD * 2;
    const out: UxItem[] = uxBackdrop(f, BG, 0.85);
    out.push({ k: 'box', style: 'cover', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });
    // 滾動中：整個畫面都是「直接看結果」
    if (!done) out.push({ k: 'image', path: '', bright: 1, x: 0, y: 0, w: f.w, h: f.h, action: 'next' });

    const label = (text: string, size: number, rect: UxRect, tint: string = SKIN.ink, bold = true, outline?: string): void => {
        out.push({ k: 'text', text, size: fitLine(text, size, rect.w), color: 'ink', tint, bold, align: 'center', ...(outline ? { outline } : {}), ...rect });
    };
    const card = (rect: UxRect, paint = CARD): void => { out.push({ k: 'box', style: 'paper', paint, ...rect }); };

    if (wide) {
        // ── 橫拿：左學生、右勁敵、中間勝負與一句話、下方主鈕 ──
        const top = y + 4;
        const btnH = 50;
        const by = y + h - 4 - btnH;
        const colW = Math.round(iw * 0.27);
        const midX = left + colW + GAP;
        const midW = iw - (colW + GAP) * 2;
        const title = textOf(lookup, `${K}title.${r.exam}`);
        card({ x: midX, y: top, w: midW, h: 40 }, CHIP);
        label(title, 22, { x: midX + 12, y: top + 7, w: midW - 24, h: 26 });
        const rivalName = textOf(lookup, r.rivalNameKey);
        const art = rivalArtOf(input);
        const scoreH = 56;
        const scoreY = y + h - 4 - scoreH;
        const nameY = scoreY - 4 - 30;
        [
            { name: input.studentName, paths: art.student, shadow: art.shadow, score: r.playerScore, won: done && r.outcome === 'win', tint: SKIN.tealDeep, x: left },
            { name: rivalName, paths: [...art.rival, art.rivalShadow], shadow: art.rivalShadow, score: r.rivalScore, won: done && r.outcome === 'lose', tint: SKIN.coral, x: left + iw - colW, picTint: RIVAL_PIC_TINT },
        ].forEach((s) => {
            out.push({
                k: 'image', path: s.paths[0], ...(s.paths.length > 1 ? { alts: s.paths.slice(1) } : {}), shadowPath: s.shadow, bright: 1, fit: 'contain',
                ...(s.picTint ? { tint: s.picTint } : {}), x: s.x, y: top, w: colW, h: nameY - top - 4,
            });
            card({ x: s.x + 6, y: nameY, w: colW - 12, h: 30 }, CHIP);
            label(s.name, 17, { x: s.x + 14, y: nameY + 4, w: colW - 28, h: 22 });
            card({ x: s.x, y: scoreY, w: colW, h: scoreH }, s.won ? { ...CARD, fill: SKIN.goldPale, edge: SKIN.gold } : CARD);
            label(String(academyRivalShownScore(s.score, progress)), 34, { x: s.x + 36, y: scoreY + 6, w: colW - 72, h: scoreH - 12 }, s.tint);
            if (s.won) out.push(...glyph('flag', { x: s.x + 10, y: scoreY + 15, w: 26, h: 26 }, SKIN.goldDeep));
        });
        let cy = top + 46;
        if (done) {
            const tint = r.outcome === 'win' ? SKIN.goldDeep : r.outcome === 'lose' ? SKIN.slate : SKIN.tealDeep;
            label(textOf(lookup, `${K}verdict.${r.outcome}`), 44, { x: midX, y: cy, w: midW, h: 58 }, tint, true, SKIN.white);
            const gap = Math.abs(r.playerScore - r.rivalScore);
            const diffKey = r.outcome === 'draw' ? `diff.draw.${gap === 0 ? 'even' : 'near'}` : `diff.${r.outcome}`;
            label(textOf(lookup, K + diffKey, rivalName, gap), 17, { x: midX, y: cy + 58, w: midW, h: 24 }, SKIN.ink, true, SKIN.white);
        } else {
            label(textOf(lookup, `${K}rolling`), 22, { x: midX, y: cy, w: midW, h: 58 }, SKIN.ink, true, SKIN.white);
        }
        cy += 58 + 24 + 8;
        const bubbleH = by - 8 - cy;
        card({ x: midX, y: cy, w: midW, h: bubbleH });
        out.push({ k: 'text', text: rivalName, size: FONT_MIN, color: 'ink', tint: SKIN.dim, bold: true, x: midX + 16, y: cy + 8, w: midW - 32, h: 22 });
        const say = done ? textOf(lookup, r.lineKey) : '……';
        const fit = uxFitText(say, midW - 32, bubbleH - 40, 18, FONT_MIN);
        out.push({ k: 'text', text: say, size: fit.size, color: 'ink', tint: SKIN.ink, wrap: true, valign: 'top', x: midX + 16, y: cy + 33, w: midW - 32, h: bubbleH - 40 });
        out.push({
            k: 'button', name: 'RivalNext', action: 'next', style: 'gold', paint: done ? BUTTON.green : BUTTON.white,
            label: textOf(lookup, `${K}${done ? 'continue' : 'reveal'}`), size: 22, x: midX, y: by, w: midW, h: btnH,
        });
        return { frame: f, items: out };
    }

    let cy = y + PAD;
    const title = textOf(lookup, `${K}title.${r.exam}`);
    const titleW = Math.min(iw, Math.max(220, Math.ceil(uxTextWidth(title, 26) * 1.5) + 32));
    card({ x: left + (iw - titleW) / 2, y: cy, w: titleW, h: TITLE_H }, CHIP);
    label(title, 26, { x: left + (iw - titleW) / 2 + 12, y: cy + 8, w: titleW - 24, h: TITLE_H - 16 });
    cy += TITLE_H + GAP;

    // 雙方對站：學生在左、勁敵在右
    const colW = (iw - GAP) / 2;
    const fixed = PAD + TITLE_H + GAP + NAME_H + 4 + SCORE_H + GAP + VERDICT_H + DIFF_H + GAP + BUBBLE_H + GAP + ACADEMY_RIVAL_BTN_H + PAD;
    const heroH = Math.round(Math.max(120, Math.min(300, h - fixed)));
    const rivalName = textOf(lookup, r.rivalNameKey);
    const art = rivalArtOf(input);
    const { student: studentPaths, shadow, rival: rivalPaths, rivalShadow } = art;
    const sides = [
        { name: input.studentName, paths: studentPaths, shadow, score: r.playerScore, won: done && r.outcome === 'win', tint: SKIN.tealDeep },
        { name: rivalName, paths: [...rivalPaths, rivalShadow], shadow: rivalShadow, score: r.rivalScore, won: done && r.outcome === 'lose', tint: SKIN.coral, picTint: RIVAL_PIC_TINT },
    ];
    sides.forEach((s, i) => {
        const cx = left + i * (colW + GAP);
        out.push({
            k: 'image', path: s.paths[0], ...(s.paths.length > 1 ? { alts: s.paths.slice(1) } : {}), shadowPath: s.shadow, bright: 1, fit: 'contain',
            ...(s.picTint ? { tint: s.picTint } : {}),
            x: cx, y: cy, w: colW, h: heroH,
        });
        const nameY = cy + heroH + 4;
        card({ x: cx + 6, y: nameY, w: colW - 12, h: NAME_H }, CHIP);
        label(s.name, 18, { x: cx + 14, y: nameY + 4, w: colW - 28, h: NAME_H - 8 });
        const scoreY = nameY + NAME_H + 4;
        card({ x: cx, y: scoreY, w: colW, h: SCORE_H }, s.won ? { ...CARD, fill: SKIN.goldPale, edge: SKIN.gold } : CARD);
        label(String(academyRivalShownScore(s.score, progress)), 38, { x: cx + 36, y: scoreY + 6, w: colW - 72, h: SCORE_H - 12 }, s.tint);
        if (s.won) out.push(...glyph('flag', { x: cx + 10, y: scoreY + 18, w: 26, h: 26 }, SKIN.goldDeep));
    });
    const vs = textOf(lookup, `${K}vs`);
    const vsSize = 54;
    const vsX = left + iw / 2 - vsSize / 2;
    const vsY = cy + heroH * 0.42 - vsSize / 2;
    card({ x: vsX, y: vsY, w: vsSize, h: vsSize }, { ...CHIP, fill: SKIN.gold });
    label(vs, 18, { x: vsX + 4, y: vsY + 12, w: vsSize - 8, h: vsSize - 24 });
    cy += heroH + 4 + NAME_H + 4 + SCORE_H + GAP;

    // 勝負大字與分差
    if (done) {
        const tint = r.outcome === 'win' ? SKIN.goldDeep : r.outcome === 'lose' ? SKIN.slate : SKIN.tealDeep;
        label(textOf(lookup, `${K}verdict.${r.outcome}`), 52, { x: left, y: cy, w: iw, h: VERDICT_H }, tint, true, SKIN.white);
        const gap = Math.abs(r.playerScore - r.rivalScore);
        const diffKey = r.outcome === 'draw' ? `diff.draw.${gap === 0 ? 'even' : 'near'}` : `diff.${r.outcome}`;
        label(textOf(lookup, K + diffKey, rivalName, gap), 17, { x: left, y: cy + VERDICT_H, w: iw, h: DIFF_H }, SKIN.ink, true, SKIN.white);
    } else {
        label(textOf(lookup, `${K}rolling`), 22, { x: left, y: cy, w: iw, h: VERDICT_H }, SKIN.ink, true, SKIN.white);
    }
    cy += VERDICT_H + DIFF_H + GAP;

    // 對手一句話
    card({ x: left, y: cy, w: iw, h: BUBBLE_H });
    out.push({ k: 'shape', color: SKIN.white, paths: [[0.5, 0, 1, 1, 0, 1]], x: left + colW + GAP + colW / 2 - 11, y: cy - 9, w: 22, h: 11 });
    out.push({ k: 'text', text: rivalName, size: FONT_MIN, color: 'ink', tint: SKIN.dim, bold: true, x: left + 16, y: cy + 8, w: iw - 32, h: 22 });
    const say = done ? textOf(lookup, r.lineKey) : '……';
    const fit = uxFitText(say, iw - 32, BUBBLE_H - 40, 19, FONT_MIN);
    out.push({ k: 'text', text: say, size: fit.size, color: 'ink', tint: SKIN.ink, wrap: true, valign: 'top', x: left + 16, y: cy + 33, w: iw - 32, h: BUBBLE_H - 40 });

    out.push({
        k: 'button', name: 'RivalNext', action: 'next', style: 'gold', paint: done ? BUTTON.green : BUTTON.white,
        label: textOf(lookup, `${K}${done ? 'continue' : 'reveal'}`), size: 24,
        x: left, y: y + h - PAD - ACADEMY_RIVAL_BTN_H, w: iw, h: ACADEMY_RIVAL_BTN_H,
    });
    return { frame: f, items: out };
}
