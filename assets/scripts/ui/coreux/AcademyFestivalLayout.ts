// @spec-source → 學府手機版「風華祭大賽結果」頁；風格同 AcademyMobileSkin「生活模擬風」
/**
 * AcademyFestivalLayout — 仲秋・桂月風華祭 8 人排名賽的直式與橫拿版面（純 TS，不依賴 cc）。
 *
 * 分數、名次、獎勵都是 AcademyFestivalContest 算好的，本檔只排版，不算分、不發獎、不寫存檔。
 * 四段畫面：登場 intro → 回合分數 rounds → 名次 ranking → 前三名的頒獎舞台 stage（排版在 AcademyFestivalStageLayout）；progress 0～1 控制該段動態。
 * 同團與對手的挑法固定（同 seed 同結果），圖只取逐張看過的端莊 Q 版清單。
 * 新文案走翻譯鍵（i18n-requests/academy-festival-1224.json），語系檔還沒收之前退回這裡的繁中。
 * 邏輯尺寸下字級最小 16（360×640 換算 ≈ 14 螢幕像素）。
 */
import { festivalFormTier, type AcademyFestivalContestResult, type AcademyFestivalFormTier } from '../../core/systems/nurture/AcademyFestivalContest';
import generalsIndexRaw from '../../../resources/data/generals-index.json';
import { generalIdFromKey } from '../../core/systems/GeneralArtPaths';
import { RIVAL_CHIBI_BY_FACTION, chibiOf, studentChibiOf, studentHeroOf, studentShadowOf } from './AcademyMobileArt';
import { academyRivalFactionOf } from './AcademyRivalLayout';
import { academyWideFrame } from './AcademyWidePageLayout';
import { BUTTON, CARD, CHIP, SKIN, flat, glyph } from './AcademyMobileSkin';
import { academyFestivalHasStage, academyFestivalStageItems } from './AcademyFestivalStageLayout';
import { uxBackdrop, uxFitText, uxFrame, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';

const K = 'ui.academy.festivalpage.';

export const ACADEMY_FESTIVAL_PAGE_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}title.intro`]: '桂月風華祭',
    [`${K}title.round`]: '第 {0} 回合（共 {1} 回合）',
    [`${K}title.rank`]: '你是第 {0} 名！',
    [`${K}title.stage`]: '風華首席',
    [`${K}team`]: '同團夥伴',
    [`${K}rivals`]: '對手登場',
    [`${K}tag.self`]: '你',
    [`${K}tag.team`]: '同團',
    [`${K}tag.rival`]: '對手',
    [`${K}round`]: '第{0}回',
    [`${K}total`]: '目前總分 {0}',
    [`${K}stage.line`]: '{0}在月下摘得首席，全場喝采！',
    [`${K}reward`]: '學識點 +{0}・好感 +{1}',
    [`${K}start`]: '開賽',
    [`${K}form.self.good`]: '你今天手感火熱！',
    [`${K}form.self.even`]: '你今天手感平穩。',
    [`${K}form.self.bad`]: '你今天手感有點卡。',
    [`${K}form.other`]: '手感最旺的對手是{0}。',
    [`${K}reveal`]: '直接看分數',
    [`${K}toRank`]: '看名次',
    [`${K}continue`]: '繼續',
    [`${K}skip`]: '跳過',
    [`${K}title.stage2`]: '風華次席',
    [`${K}title.stage3`]: '風華三席',
    [`${K}stage.line2`]: '{0}拿下第二名，掌聲不斷！',
    [`${K}stage.line3`]: '{0}拿下第三名，前途可期！',
    [`${K}place`]: '第 {0} 名',
    [`${K}reward.knowledge`]: '學識點',
    [`${K}reward.affinity`]: '好感',
    [`${K}cheer.1`]: '實至名歸！',
    [`${K}cheer.2`]: '太精彩了！',
    [`${K}cheer.3`]: '請客請客！',
};

export type AcademyFestivalPhase = 'intro' | 'rounds' | 'ranking' | 'stage';

export interface AcademyFestivalCast {
    /** 3 位同團（對應 contest field 的 1–3） */
    readonly teammates: readonly string[];
    /** 4 位對手（對應 contest field 的 4–7） */
    readonly rivals: readonly string[];
}

export interface AcademyFestivalPageInput {
    /** runAcademyFestivalContest 的結果；totals 順序＝學員、cast.teammates、cast.rivals */
    readonly result: Readonly<AcademyFestivalContestResult>;
    readonly cast: AcademyFestivalCast;
    readonly studentName: string;
    readonly studentId: string;
    readonly studentArtId?: string;
    readonly studentGender?: string | null;
    readonly studentAge?: number | null;
    /** 看完會發獎才給 true；預設不顯示獎勵（本頁不發獎） */
    readonly rewardGranted?: boolean;
    /** 每位對象實際會加到的好感（academyFestivalAffinityGains）；沒給就顯示名次表的數字 */
    readonly affinity?: readonly { readonly generalId: string; readonly delta: number }[];
    /** 在勝利舞台上看完獎勵才收起時呼叫；沒呼叫就由流程另開統一領獎畫面 */
    onStageReward?(): void;
    /** 只秀簡單結果頁（補演時逐回合分數已對不上定案名次） */
    readonly resultOnly?: boolean;
}

/** 好感數字：各對象實加值相同給一個數，有人接近滿級而不同就給「最少~最多」 */
export function academyFestivalAffinityText(input: AcademyFestivalPageInput): string {
    const deltas = input.affinity?.map((entry) => entry.delta) ?? [];
    if (deltas.length === 0) return String(input.result.reward.affinityGain);
    const min = Math.min(...deltas);
    const max = Math.max(...deltas);
    return min === max ? String(max) : `${min}~${max}`;
}

function stableHash(text: string): number {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    return h;
}

/**
 * 同團 3 人與對手 4 人（固定、不重複、不含學生本人）。同團取學生陣營，對手取其他陣營；
 * 陣營查不到（子嗣等）就用 seed 固定選一個陣營。
 */
export function academyFestivalCast(seedKey: string, studentArtId: string, faction?: string | null): AcademyFestivalCast {
    const own = generalIdFromKey(studentArtId);
    const factions = Object.keys(RIVAL_CHIBI_BY_FACTION).sort();
    const given = faction !== undefined ? faction : academyRivalFactionOf(studentArtId);
    const home = given && RIVAL_CHIBI_BY_FACTION[given] ? given : factions[stableHash(seedKey) % factions.length];
    const pick = (pool: readonly string[], count: number, salt: string): string[] => pool
        .filter((id) => id !== own)
        .map((id) => [stableHash(`${seedKey}|${salt}|${id}`), id] as const)
        .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]))
        .slice(0, count)
        .map((pair) => pair[1]);
    return {
        teammates: pick(RIVAL_CHIBI_BY_FACTION[home], 3, 'team'),
        rivals: pick(factions.filter((f) => f !== home).flatMap((f) => [...RIVAL_CHIBI_BY_FACTION[f]]), 4, 'rival'),
    };
}

const NAME_BY_ID: ReadonlyMap<string, string> = new Map(
    ((generalsIndexRaw as unknown as { data?: { uid?: string; name?: string }[] }).data ?? [])
        .flatMap((row) => (row.uid && row.name ? [[row.uid, row.name] as const] : [])),
);
/** 先祖教官的生鍵是 MENTOR_ANCESTOR_<武將 id>：去前綴再查名；查不到回通用稱呼（不回原 id） */
const MENTOR_ANCESTOR_PREFIX = 'MENTOR_ANCESTOR_';
/** 通用稱呼翻譯鍵（已存在：ui.general.overview.role.Mentor＝教官） */
export const ACADEMY_FESTIVAL_GENERIC_NAME_KEY = 'ui.general.overview.role.Mentor';
export function academyFestivalNameOf(id: string, generic = '教官'): string {
    const raw = id.startsWith(MENTOR_ANCESTOR_PREFIX) ? id.slice(MENTOR_ANCESTOR_PREFIX.length) : id;
    return NAME_BY_ID.get(generalIdFromKey(raw)) ?? generic;
}

export interface AcademyFestivalRankRow {
    /** contest field 的 index（0＝學員） */
    readonly index: number;
    readonly rank: number;
    readonly total: number;
}

/** 名次表：排序規則同 AcademyFestivalContest（總分高者先；同分 index 小者先） */
export function academyFestivalRanking(totals: readonly number[]): AcademyFestivalRankRow[] {
    return totals.map((total, index) => ({ total, index }))
        .sort((a, b) => b.total - a.total || a.index - b.index)
        .map((row, i) => ({ ...row, rank: i + 1 }));
}

const BG = 'life/scenes/edu_music';
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const PAD = 12;
const GAP = 10;
const FONT_MIN = 16;
const TITLE_H = 52;
export const ACADEMY_FESTIVAL_BTN_H = 72;
const SKIP_W = 132;
/** 橫拿（邏輯高 375）：上下留白、標題卡高、按鈕高 */
const WIDE_EDGE = 4;
const WIDE_TITLE_H = 40;
const WIDE_BTN_H = 50;

type Lookup = (key: string) => string;
export interface AcademyFestivalTexts {
    lookup: Lookup;
    /** 武將顯示名（依目前語言）；沒給用武將索引的名字 */
    nameOf?(id: string): string;
}

function textOf(lookup: Lookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_FESTIVAL_PAGE_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (m, i: string) => (args[Number(i)] === undefined ? m : String(args[Number(i)])));
}

/** 單行字：放不下就縮字級（下限 16；再放不下交給畫面的 SHRINK） */
function fitLine(text: string, size: number, width: number): number {
    let s = size;
    while (s > FONT_MIN && uxTextWidth(text, s) > width) s--;
    return s;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const easeOut = (v: number): number => 1 - (1 - clamp01(v)) ** 3;
export const academyFestivalScoreText = (v: number): string => v.toFixed(1);

/** rounds 段的進度拆成「第幾回合（0 起）」與該回合內 0～1 */
export function academyFestivalRoundAt(progress: number, rounds: number): { round: number; local: number } {
    const p = clamp01(progress) * rounds;
    const round = Math.min(rounds - 1, Math.floor(p));
    return { round, local: clamp01(p - round) };
}

export function academyFestivalScreen(
    width: number, height: number, input: AcademyFestivalPageInput, phase: AcademyFestivalPhase, progress: number,
    texts: AcademyFestivalTexts, insets: UxInsets = ZERO, idle = 0,
): { frame: UxFrame; items: UxItem[] } {
    // 寬大於高＝橫拿：邏輯高 375，字與鈕照手機實際大小（方形首繪仍走直式）
    const wide = width > height;
    const f = wide ? academyWideFrame(width, height, insets) : uxFrame(width, height, insets);
    const r = input.result;
    const done = progress >= 1;
    const { x, y, w, h } = f.safe;
    const left = x + PAD;
    const iw = w - PAD * 2;
    const t = (key: string, ...args: (string | number)[]): string => textOf(texts.lookup, K + key, ...args);
    const nameOf = (id: string): string => texts.nameOf ? texts.nameOf(id) : academyFestivalNameOf(id, texts.lookup(ACADEMY_FESTIVAL_GENERIC_NAME_KEY));
    const target = { gender: input.studentGender, age: input.studentAge };
    const artId = input.studentArtId ?? input.studentId;
    const studentShadow = studentShadowOf(target);
    const studentPaths = [...studentChibiOf(artId, target), ...studentHeroOf(artId, target).filter((p) => p !== studentShadow), studentShadow];
    const npcShadow = studentShadowOf({ gender: 'm' });
    const npcPaths = (id: string): string[] => [...chibiOf(id), npcShadow];
    if (phase === 'stage') {
        return {
            frame: f,
            items: academyFestivalStageItems(f, { result: r, teammates: input.cast.teammates, studentName: input.studentName, rewardGranted: input.rewardGranted === true, affinityText: academyFestivalAffinityText(input) },
                progress, idle, { t, nameOf, studentPaths, studentShadow, npcPaths, npcShadow }),
        };
    }
    const out: UxItem[] = uxBackdrop(f, BG, 0.85);
    out.push({ k: 'box', style: 'cover', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });
    // 動畫中點畫面任何地方＝直接演完
    if (!done) out.push({ k: 'image', path: '', bright: 1, x: 0, y: 0, w: f.w, h: f.h, action: 'next' });

    const label = (text: string, size: number, rect: UxRect, tint: string = SKIN.ink, outline?: string, align: 'left' | 'center' | 'right' = 'center'): void => {
        out.push({ k: 'text', text, size: fitLine(text, size, rect.w), color: 'ink', tint, bold: true, align, ...(outline ? { outline } : {}), ...rect });
    };
    const card = (rect: UxRect, paint = CARD): void => { out.push({ k: 'box', style: 'paper', paint, ...rect }); };
    const picture = (paths: string[], shadow: string, rect: UxRect): void => {
        out.push({ k: 'image', path: paths[0], ...(paths.length > 1 ? { alts: paths.slice(1) } : {}), shadowPath: shadow, bright: 1, fit: 'contain', ...rect });
    };

    const title = phase === 'intro' ? t('title.intro')
        : phase === 'rounds' ? t('title.round', academyFestivalRoundAt(progress, r.roundScores.length).round + 1, r.roundScores.length)
        : t('title.rank', r.rank);
    if (!wide) card({ x: left, y: y + PAD, w: iw, h: TITLE_H }, CHIP);
    if (!wide) label(title, 26, { x: left + 14, y: y + PAD + 8, w: iw - 28, h: TITLE_H - 16 });
    let cy = y + PAD + TITLE_H + GAP;
    // 今日手感小圖示（index 同 contest field）
    const FORM_FACE: Readonly<Record<AcademyFestivalFormTier, { name: 'faceHappy' | 'faceFlat' | 'faceSad'; color: string }>> = {
        good: { name: 'faceHappy', color: SKIN.coral }, even: { name: 'faceFlat', color: SKIN.goldDeep }, bad: { name: 'faceSad', color: SKIN.tealDeep },
    };
    const formIcon = (index: number, rect: UxRect): void => {
        const face = FORM_FACE[festivalFormTier(r.forms[index])];
        out.push({ k: 'box', style: 'paper', paint: flat(SKIN.white, rect.w / 2), ...rect });
        out.push(...glyph(face.name, { x: rect.x + 3, y: rect.y + 3, w: rect.w - 6, h: rect.h - 6 }, face.color));
    };
    const rewardLine = (): void => {
        card({ x: left, y: cy, w: iw, h: 42 }, { ...CHIP, fill: SKIN.mint });
        label(t('reward', r.reward.knowledgePoints, academyFestivalAffinityText(input)), 18, { x: left + 14, y: cy + 8, w: iw - 28, h: 26 }, SKIN.tealDeep);
    };
    const bottom = y + h - PAD - ACADEMY_FESTIVAL_BTN_H - GAP;
    const skippable = phase === 'intro' || phase === 'rounds' || (phase === 'ranking' && academyFestivalHasStage(r.rank));
    const main = phase === 'intro' ? 'start' : phase === 'rounds' ? (done ? 'toRank' : 'reveal') : 'continue';
    /** 按鈕：主要鈕在右下；還能跳過的段落在左邊放「跳過」 */
    const buttons = (bx: number, by: number, bw: number, bh: number, size: number): void => {
        if (skippable) {
            out.push({ k: 'button', name: 'FestivalSkip', action: 'skip', style: 'dark', paint: BUTTON.white, label: t('skip'), size: size - 4, x: bx, y: by, w: SKIP_W, h: bh });
        }
        const mx = skippable ? bx + SKIP_W + GAP : bx;
        out.push({ k: 'button', name: 'FestivalNext', action: 'next', style: 'gold', paint: BUTTON.green, label: t(main), size, x: mx, y: by, w: bx + bw - mx, h: bh });
    };

    if (wide) {
        // ── 橫拿：左學生、右內容；名次頁全寬分兩欄 ──
        const top = y + WIDE_EDGE;
        const by = y + h - WIDE_EDGE - WIDE_BTN_H;
        const heroW = Math.round(iw * 0.28);
        const rx = phase === 'ranking' ? left : left + heroW + GAP;
        const rw = left + iw - rx;
        card({ x: rx, y: top, w: rw, h: WIDE_TITLE_H }, CHIP);
        label(title, 24, { x: rx + 14, y: top + 6, w: rw - 28, h: WIDE_TITLE_H - 12 });
        const bodyY = top + WIDE_TITLE_H + 6;
        const bodyH = by - 6 - bodyY;

        if (phase === 'intro') {
            const nameH = 32;
            const nameY = y + h - WIDE_EDGE - nameH;
            const lift = Math.round((1 - easeOut(progress / 0.4)) * 30);
            picture(studentPaths, studentShadow, { x: left, y: top + lift, w: heroW, h: nameY - top - lift - 2 });
            card({ x: left + 4, y: nameY, w: heroW - 8, h: nameH }, CHIP);
            label(input.studentName, 18, { x: left + 14, y: nameY + 4, w: heroW - 28, h: nameH - 8 });
            const formH = 50;
            const firstRival = 1 + input.cast.teammates.length;
            let best = firstRival;
            for (let i = firstRival + 1; i < r.forms.length; i++) if (r.forms[i] > r.forms[best]) best = i;
            card({ x: rx, y: bodyY, w: rw, h: formH });
            formIcon(0, { x: rx + 14, y: bodyY + 3, w: 21, h: 21 });
            label(t(`form.self.${festivalFormTier(r.forms[0])}`), 16, { x: rx + 44, y: bodyY + 3, w: rw - 58, h: 22 }, SKIN.ink, undefined, 'left');
            formIcon(best, { x: rx + 14, y: bodyY + 26, w: 21, h: 21 });
            label(t('form.other', nameOf(input.cast.rivals[best - firstRival])), 16, { x: rx + 44, y: bodyY + 26, w: rw - 58, h: 22 }, SKIN.coral, undefined, 'left');
            const rowH = (bodyH - formH - 12) / 2;
            const headW = 108;
            let ry = bodyY + formH + 6;
            const row = (head: string, ids: readonly string[], tint: string, from: number, base: number): void => {
                card({ x: rx, y: ry, w: rw, h: rowH });
                label(head, 16, { x: rx + 10, y: ry + rowH / 2 - 11, w: headW - 14, h: 22 }, tint);
                const cw = (rw - headW - 8) / 4;
                ids.forEach((id, i) => {
                    const show = clamp01((progress - from - i * 0.08) / 0.2);
                    if (show <= 0) return;
                    const drop = Math.round((1 - easeOut(show)) * 12);
                    const px = rx + headW + i * cw;
                    picture(npcPaths(id), npcShadow, { x: px + 2, y: ry + 2 + drop, w: cw - 4, h: rowH - 24 - drop });
                    label(nameOf(id), 16, { x: px + 2, y: ry + rowH - 22, w: cw - 4, h: 20 });
                    formIcon(base + i, { x: px + cw - 24, y: ry + 3, w: 21, h: 21 });
                });
                ry += rowH + 6;
            };
            row(t('team'), input.cast.teammates, SKIN.tealDeep, 0.2, 1);
            row(t('rivals'), input.cast.rivals, SKIN.coral, 0.45, firstRival);
        } else if (phase === 'rounds') {
            const rounds = r.roundScores.length;
            const { round, local } = academyFestivalRoundAt(progress, rounds);
            const shownRolling = r.roundScores[round] * easeOut(local / 0.6);
            const hop = done ? 0 : Math.round(Math.abs(Math.sin(local * Math.PI * 3)) * 8);
            picture(studentPaths, studentShadow, { x: left, y: top + 20 - hop, w: heroW, h: y + h - WIDE_EDGE - top - 20 });
            const cw = (rw - 6 * (rounds - 1)) / rounds;
            const boxH = 50;
            r.roundScores.forEach((score, i) => {
                const bx = rx + i * (cw + 6);
                const passed = done || i < round || (i === round && local >= 0.6);
                card({ x: bx, y: bodyY, w: cw, h: boxH }, i === round && !done ? { ...CARD, fill: SKIN.goldPale, edge: SKIN.gold, radius: 20 } : { ...CARD, radius: 20 });
                label(t('round', i + 1), 16, { x: bx + 2, y: bodyY + 4, w: cw - 4, h: 20 }, SKIN.dim);
                label(passed ? academyFestivalScoreText(score) : '—', 18, { x: bx + 2, y: bodyY + 25, w: cw - 4, h: 22 });
            });
            const midY = bodyY + boxH + 6;
            const totalH = 28;
            const midH = by - 6 - totalH - midY;
            const scoreW = 150;
            card({ x: rx, y: midY, w: scoreW, h: midH });
            label(academyFestivalScoreText(done ? r.roundScores[rounds - 1] : shownRolling), 40, { x: rx + 10, y: midY + midH / 2 - 28, w: scoreW - 20, h: 56 }, SKIN.tealDeep);
            const sx = rx + scoreW + 6;
            const sw = rw - scoreW - 6;
            card({ x: sx, y: midY, w: sw, h: midH });
            const key = r.roundNarrationKeys[round];
            const line = texts.lookup(key);
            const say = (done || local >= 0.6) && line !== key ? line : '……';
            const fit = uxFitText(say, sw - 28, midH - 12, 18, FONT_MIN);
            out.push({ k: 'text', text: say, size: fit.size, color: 'ink', tint: SKIN.ink, wrap: true, align: 'center', valign: 'middle', x: sx + 14, y: midY + 6, w: sw - 28, h: midH - 12 });
            let sum = 0;
            for (let i = 0; i < rounds; i++) sum += done || i < round ? r.roundScores[i] : i === round ? shownRolling : 0;
            label(t('total', academyFestivalScoreText(done ? r.playerTotal : sum)), 18, { x: rx, y: by - 6 - totalH + 2, w: rw, h: totalH - 2 }, SKIN.ink, SKIN.white);
        } else if (phase === 'ranking') {
            const rows = academyFestivalRanking(r.totals);
            const perCol = Math.ceil(rows.length / 2);
            const rewardH = input.rewardGranted ? 34 : 0;
            const rowH = Math.floor((bodyH - (rewardH ? rewardH + 4 : 0)) / perCol);
            const colW = (rw - GAP) / 2;
            rows.forEach((row, i) => {
                const show = clamp01((progress - (rows.length - 1 - i) * 0.1) / 0.3);
                if (show <= 0) return;
                const slide = Math.round((1 - easeOut(show)) * 30);
                const ry = bodyY + (i % perCol) * rowH;
                const self = row.index === 0;
                const team = row.index >= 1 && row.index <= input.cast.teammates.length;
                const id = self ? '' : team ? input.cast.teammates[row.index - 1] : input.cast.rivals[row.index - 1 - input.cast.teammates.length];
                const cx = rx + Math.floor(i / perCol) * (colW + GAP) + slide;
                const cw = colW - slide;
                card({ x: cx, y: ry, w: cw, h: rowH - 4 }, self ? { ...CARD, fill: SKIN.goldPale, edge: SKIN.gold, radius: 20 } : { ...CARD, radius: 20 });
                label(String(row.rank), row.rank <= 3 ? 24 : 20, { x: cx + 6, y: ry + 2, w: 28, h: rowH - 8 }, row.rank <= 3 ? SKIN.goldDeep : SKIN.dim);
                picture(self ? studentPaths : npcPaths(id), self ? studentShadow : npcShadow, { x: cx + 36, y: ry + 2, w: rowH - 8, h: rowH - 8 });
                const nameX = cx + 36 + rowH - 4;
                const scoreW = 64;
                const nameW = cx + cw - scoreW - 10 - nameX;
                const lineH = (rowH - 8) / 2;
                label(self ? input.studentName : nameOf(id), 17, { x: nameX, y: ry + 2, w: nameW, h: lineH }, SKIN.ink, undefined, 'left');
                label(t(self ? 'tag.self' : team ? 'tag.team' : 'tag.rival'), 16, { x: nameX, y: ry + 2 + lineH, w: nameW, h: lineH }, self || team ? SKIN.tealDeep : SKIN.coral, undefined, 'left');
                label(academyFestivalScoreText(row.total), 18, { x: cx + cw - scoreW - 8, y: ry + 4, w: scoreW, h: rowH - 12 }, SKIN.ink, undefined, 'right');
            });
            if (input.rewardGranted) {
                const ry = by - 6 - rewardH;
                card({ x: rx, y: ry, w: rw, h: rewardH }, { ...CHIP, fill: SKIN.mint });
                label(t('reward', r.reward.knowledgePoints, academyFestivalAffinityText(input)), 17, { x: rx + 14, y: ry + 6, w: rw - 28, h: rewardH - 12 }, SKIN.tealDeep);
            }
        }
        // 主鈕靠右下
        const barW = Math.min(rw, 360);
        buttons(rx + rw - barW, by, barW, WIDE_BTN_H, 22);
        return { frame: f, items: out };
    }

    if (phase === 'intro') {
        const nameH = 34;
        const rowH = 96;
        const headH = 26;
        const formH = 66;
        const groups = nameH + 6 + formH + 6 + (headH + rowH + 6) * 2;
        const heroH = Math.round(Math.max(120, Math.min(360, bottom - cy - groups)));
        const lift = Math.round((1 - easeOut(progress / 0.4)) * 40);
        picture(studentPaths, studentShadow, { x: left, y: cy + lift, w: iw, h: heroH - lift });
        cy += heroH;
        card({ x: left + iw / 2 - 90, y: cy, w: 180, h: nameH }, CHIP);
        label(input.studentName, 18, { x: left + iw / 2 - 80, y: cy + 4, w: 160, h: nameH - 8 });
        cy += nameH + 6;
        // 開場就講清楚自己與對手的手感
        const firstRival = 1 + input.cast.teammates.length;
        let best = firstRival;
        for (let i = firstRival + 1; i < r.forms.length; i++) if (r.forms[i] > r.forms[best]) best = i;
        card({ x: left, y: cy, w: iw, h: formH });
        formIcon(0, { x: left + 14, y: cy + 5, w: 27, h: 27 });
        label(t(`form.self.${festivalFormTier(r.forms[0])}`), 18, { x: left + 50, y: cy + 6, w: iw - 64, h: 26 }, SKIN.ink, undefined, 'left');
        formIcon(best, { x: left + 14, y: cy + 35, w: 27, h: 27 });
        label(t('form.other', nameOf(input.cast.rivals[best - firstRival])), 17, { x: left + 50, y: cy + 36, w: iw - 64, h: 25 }, SKIN.coral, undefined, 'left');
        cy += formH + 6;
        const groupRow = (head: string, ids: readonly string[], tint: string, from: number, base: number): void => {
            card({ x: left, y: cy, w: iw, h: headH + rowH });
            label(head, 17, { x: left + 14, y: cy + 4, w: iw - 28, h: headH - 4 }, tint);
            const cw = (iw - 8) / 4;
            const start = left + 4 + (iw - 8 - cw * ids.length) / 2;
            ids.forEach((id, i) => {
                // 一個接一個登場
                const show = clamp01((progress - from - i * 0.08) / 0.2);
                if (show <= 0) return;
                const drop = Math.round((1 - easeOut(show)) * 24);
                const px = start + i * cw;
                picture(npcPaths(id), npcShadow, { x: px + 2, y: cy + headH + drop, w: cw - 4, h: rowH - 26 - drop });
                label(nameOf(id), 16, { x: px + 2, y: cy + headH + rowH - 26, w: cw - 4, h: 22 });
                formIcon(base + i, { x: px + cw - 30, y: cy + headH + 2, w: 26, h: 26 });
            });
            cy += headH + rowH + 6;
        };
        groupRow(t('team'), input.cast.teammates, SKIN.tealDeep, 0.2, 1);
        groupRow(t('rivals'), input.cast.rivals, SKIN.coral, 0.45, firstRival);
    } else if (phase === 'rounds') {
        const rounds = r.roundScores.length;
        const { round, local } = academyFestivalRoundAt(progress, rounds);
        const shownRolling = r.roundScores[round] * easeOut(local / 0.6);
        const cw = (iw - 6 * (rounds - 1)) / rounds;
        r.roundScores.forEach((score, i) => {
            const bx = left + i * (cw + 6);
            const passed = done || i < round || (i === round && local >= 0.6);
            card({ x: bx, y: cy, w: cw, h: 62 }, i === round && !done ? { ...CARD, fill: SKIN.goldPale, edge: SKIN.gold, radius: 28 } : { ...CARD, radius: 28 });
            label(t('round', i + 1), 16, { x: bx + 2, y: cy + 6, w: cw - 4, h: 22 }, SKIN.dim);
            label(passed ? academyFestivalScoreText(score) : '—', 20, { x: bx + 2, y: cy + 30, w: cw - 4, h: 26 });
        });
        cy += 62 + GAP;
        const narrationH = 112;
        const scoreH = 72;
        const totalH = 36;
        const heroH = Math.round(Math.max(110, Math.min(320, bottom - cy - scoreH - narrationH - totalH - GAP * 3)));
        const hop = done ? 0 : Math.round(Math.abs(Math.sin(local * Math.PI * 3)) * 10);
        picture(studentPaths, studentShadow, { x: left + 40, y: cy + 10 - hop, w: iw - 80, h: heroH - 10 });
        cy += heroH + GAP;
        const bigScore = done ? r.roundScores[rounds - 1] : shownRolling;
        card({ x: left + iw / 2 - 100, y: cy, w: 200, h: scoreH });
        label(academyFestivalScoreText(bigScore), 46, { x: left + iw / 2 - 90, y: cy + 6, w: 180, h: scoreH - 12 }, SKIN.tealDeep);
        cy += scoreH + GAP;
        card({ x: left, y: cy, w: iw, h: narrationH });
        const key = r.roundNarrationKeys[round];
        const line = texts.lookup(key);
        const say = (done || local >= 0.6) && line !== key ? line : '……';
        const fit = uxFitText(say, iw - 32, narrationH - 16, 19, FONT_MIN);
        out.push({ k: 'text', text: say, size: fit.size, color: 'ink', tint: SKIN.ink, wrap: true, align: 'center', valign: 'middle', x: left + 16, y: cy + 8, w: iw - 32, h: narrationH - 16 });
        cy += narrationH + GAP;
        let sum = 0;
        for (let i = 0; i < rounds; i++) sum += done || i < round ? r.roundScores[i] : i === round ? shownRolling : 0;
        label(t('total', academyFestivalScoreText(done ? r.playerTotal : sum)), 20, { x: left, y: cy, w: iw, h: totalH }, SKIN.ink, SKIN.white);
    } else if (phase === 'ranking') {
        const rows = academyFestivalRanking(r.totals);
        const rowH = Math.min(76, Math.floor((bottom - cy - (input.rewardGranted ? 48 : 0)) / rows.length));
        rows.forEach((row, i) => {
            // 由下往上揭曉，第一名最後出現
            const show = clamp01((progress - (rows.length - 1 - i) * 0.1) / 0.3);
            if (show <= 0) return;
            const slide = Math.round((1 - easeOut(show)) * 60);
            const ry = cy + i * rowH;
            const self = row.index === 0;
            const team = row.index >= 1 && row.index <= input.cast.teammates.length;
            const id = self ? '' : team ? input.cast.teammates[row.index - 1] : input.cast.rivals[row.index - 1 - input.cast.teammates.length];
            const rx = left + slide;
            const rw = iw - slide;
            card({ x: rx, y: ry, w: rw, h: rowH - 4 }, self ? { ...CARD, fill: SKIN.goldPale, edge: SKIN.gold, radius: 28 } : { ...CARD, radius: 28 });
            label(String(row.rank), row.rank <= 3 ? 28 : 22, { x: rx + 6, y: ry + 4, w: 32, h: rowH - 12 }, row.rank <= 3 ? SKIN.goldDeep : SKIN.dim);
            picture(self ? studentPaths : npcPaths(id), self ? studentShadow : npcShadow, { x: rx + 42, y: ry + 3, w: rowH - 10, h: rowH - 10 });
            const nameX = rx + 42 + rowH - 4;
            const scoreW = 74;
            const nameW = rx + rw - scoreW - 12 - nameX;
            label(self ? input.studentName : nameOf(id), 19, { x: nameX, y: ry + 6, w: nameW, h: (rowH - 16) / 2 + 2 }, SKIN.ink, undefined, 'left');
            label(t(self ? 'tag.self' : team ? 'tag.team' : 'tag.rival'), 16, { x: nameX, y: ry + rowH / 2 + 1, w: nameW, h: (rowH - 16) / 2 }, self || team ? SKIN.tealDeep : SKIN.coral, undefined, 'left');
            label(academyFestivalScoreText(row.total), 20, { x: rx + rw - scoreW - 8, y: ry + 8, w: scoreW, h: rowH - 20 }, SKIN.ink, undefined, 'right');
        });
        if (input.rewardGranted) { cy += rows.length * rowH + 2; rewardLine(); }
    }

    buttons(left, y + h - PAD - ACADEMY_FESTIVAL_BTN_H, iw, ACADEMY_FESTIVAL_BTN_H, 24);
    return { frame: f, items: out };
}

/** 簡單結果頁（橫屏、旗標關、補演）：名次＋學員＋獎勵＋繼續鈕；橫直屏都能排 */
export function academyFestivalResultScreen(
    width: number, height: number, input: AcademyFestivalPageInput, texts: AcademyFestivalTexts, insets: UxInsets = ZERO,
): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const wide = !f.portrait;
    const { x, y, w, h } = f.safe;
    const pad = wide ? 28 : PAD;
    const gap = wide ? 20 : GAP;
    const t = (key: string, ...args: (string | number)[]): string => textOf(texts.lookup, K + key, ...args);
    const out: UxItem[] = uxBackdrop(f, BG, 0.85);
    const label = (text: string, size: number, rect: UxRect, tint: string = SKIN.ink): void => {
        out.push({ k: 'text', text, size: fitLine(text, size, rect.w), color: 'ink', tint, bold: true, align: 'center', ...rect });
    };
    const card = (rect: UxRect, paint = CARD): void => { out.push({ k: 'box', style: 'paper', paint, ...rect }); };
    const r = input.result;
    const titleH = wide ? 100 : TITLE_H;
    const btnH = wide ? 180 : ACADEMY_FESTIVAL_BTN_H;
    card({ x: x + pad, y: y + pad, w: w - pad * 2, h: titleH }, CHIP);
    label(t('title.intro'), wide ? 48 : 26, { x: x + pad + 14, y: y + pad + 10, w: w - pad * 2 - 28, h: titleH - 20 });
    const top = y + pad + titleH + gap;
    const by = y + h - pad - btnH;
    const target = { gender: input.studentGender, age: input.studentAge };
    const shadow = studentShadowOf(target);
    const artId = input.studentArtId ?? input.studentId;
    const paths = [...studentChibiOf(artId, target), ...studentHeroOf(artId, target).filter((p) => p !== shadow), shadow];
    // 橫屏：左圖右字；直屏：上圖下字
    const half = w / 2;
    const colX = wide ? x + half : x + pad;
    const colW = wide ? half - pad : w - pad * 2;
    const nameH = wide ? 70 : 36;
    const rankH = wide ? 180 : 92;
    const rewardH = input.rewardGranted ? (wide ? 100 : 48) : 0;
    const textH = rankH + (rewardH ? rewardH + gap : 0);
    const heroH = wide ? by + btnH - top - nameH - gap : Math.max(120, Math.min(360, by - top - nameH - textH - gap * 3));
    const heroW = wide ? half - pad * 2 : w - pad * 2;
    const nameW = Math.min(heroW, wide ? 420 : 200);
    out.push({ k: 'image', path: paths[0], ...(paths.length > 1 ? { alts: paths.slice(1) } : {}), shadowPath: shadow, bright: 1, fit: 'contain', x: x + pad, y: top, w: heroW, h: heroH });
    card({ x: x + pad + (heroW - nameW) / 2, y: top + heroH, w: nameW, h: nameH }, CHIP);
    label(input.studentName, wide ? 36 : 18, { x: x + pad + (heroW - nameW) / 2 + 10, y: top + heroH + 8, w: nameW - 20, h: nameH - 16 });
    let cy = wide ? top + Math.max(0, (by - gap - top - textH) / 2) : top + heroH + nameH + gap;
    card({ x: colX, y: cy, w: colW, h: rankH }, { ...CARD, fill: SKIN.goldPale, edge: SKIN.gold });
    label(t('title.rank', r.rank), wide ? 72 : 36, { x: colX + 14, y: cy + 14, w: colW - 28, h: rankH - 28 });
    cy += rankH + gap;
    if (input.rewardGranted) {
        card({ x: colX, y: cy, w: colW, h: rewardH }, { ...CHIP, fill: SKIN.mint });
        label(t('reward', r.reward.knowledgePoints, academyFestivalAffinityText(input)), wide ? 40 : 18, { x: colX + 14, y: cy + 10, w: colW - 28, h: rewardH - 20 }, SKIN.tealDeep);
    }
    out.push({ k: 'button', name: 'FestivalNext', action: 'next', style: 'gold', paint: BUTTON.green, label: t('continue'), size: wide ? 48 : 24, x: colX, y: by, w: colW, h: btnH });
    return { frame: f, items: out };
}
