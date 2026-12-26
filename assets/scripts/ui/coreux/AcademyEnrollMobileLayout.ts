// @spec-source → 學府手機版「生活模擬風」（使用者定案 2026-12-24）；直式入學頁重做
/**
 * AcademyEnrollMobileLayout — 「學府入學」的直式手機畫面（純 TS，不依賴 cc）。
 *
 * 可點狀態與動作字串沿用 enrollView（動作＝原本的按鈕 id），只換版面。由上而下：
 * 標題／入學令／返回、學員大立繪（左右換人、名字與五圍）、五所書院圖卡、教官頭像、
 * 控制模式與課程偏向、底列（說明／商城／大顆入學鈕）。長文字收進說明面板（動作 help／helpClose，只改畫面）。
 * 教官頭像由呼叫端用共用頭像框元件畫在 avatars 指定的位置。
 */
import type { AcademyFlowTextLookup, AcademyFlowViewState, EnrollViewModel } from '../core/AcademyFlowView';
import type { FormationMentorInfo } from './AcademyFormationMobileLayout';
import { studentHeroOf, studentShadowOf } from './AcademyMobileArt';
import { BUTTON, CARD, SKIN, PILL, flat, glyph, type GlyphName } from './AcademyMobileSkin';
import { uxFitText, uxFrame, uxTextWidth, UX_LINE, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';

export interface AcademyEnrollPageData {
    view: AcademyFlowViewState;
    vm: Readonly<EnrollViewModel>;
    /** 目前這位子嗣的立繪資料；沒有可入學的子嗣為 null */
    student: { artId: string; gender?: string | null; age?: number | null } | null;
    /** 各教官槽的頭像資料；空位為 null */
    mentorArt: readonly (FormationMentorInfo | null)[];
}

export interface EnrollAvatar { x: number; y: number; size: number; info: FormationMentorInfo }
export interface EnrollMobileScreen {
    frame: UxFrame;
    items: UxItem[];
    avatars: EnrollAvatar[];
    /** 要蓋在頭像框上面的小標 */
    badges: UxItem[];
}

export const ACADEMY_ENROLL_PAGE_FALLBACK: Readonly<Record<string, string>> = {
    'ui.academy.enrollpage.mentors_title': '教官（點頭像更換）',
    'ui.academy.enrollpage.ancestor_tag': '先祖',
    'ui.academy.enrollpage.bias_short': '偏向：{0}',
    'ui.academy.enrollpage.bias_none_short': '偏向：不偏向',
    'ui.academy.enrollpage.help_title': '入學說明',
    'ui.academy.enrollpage.help_close': '知道了',
};

/** 五所書院圖卡用的場景圖（順序同 ACADEMY_ORDER） */
export const ACADEMY_ENROLL_CARD_ART: readonly string[] = [
    'life/scenes/edu_academy', 'life/scenes/mil_ground', 'life/scenes/mil_arena', 'life/scenes/gov_hall', 'life/scenes/edu_tutor',
];
const BG = 'life/scenes/edu_academy';

const PAD = 8;
const GAP = 6;
/** 按鈕高（設計單位）：360×640 約 60 螢幕像素 */
const TAP = 68;
/** 小字下限：360×640 約 14 螢幕像素 */
const FONT = 16;
const ACADEMY_H = 108;
const MENTOR_H = 110;
const BAR_H = 72;
/** 缺入學令提示列 */
const NOTE_H = 60;
const NOTE_FONT = 21;
const STATS = ['str', 'lea', 'int', 'pol', 'cha'] as const;
const LOCK: number[][] = [[0.2, 0.46, 0.8, 0.46, 0.8, 0.9, 0.2, 0.9]];
const SHACKLE: number[][] = [[0.32, 0.46, 0.32, 0.26, 0.42, 0.12, 0.58, 0.12, 0.68, 0.26, 0.68, 0.46]];
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };

function rect(x: number, y: number, w: number, h: number): UxRect { return { x, y, w, h }; }

type TextOpts = { align?: 'left' | 'center' | 'right'; wrap?: boolean; outline?: string };
function txt(out: UxItem[], text: string, size: number, tint: string, r: UxRect, o: TextOpts = {}): void {
    if (!text) return;
    const fit = o.wrap ? uxFitText(text, r.w, r.h, size, Math.min(size, FONT)) : null;
    // 放不下最小字時繼續往下縮（繪圖器的 SHRINK 也會縮），保證不超出框
    const px = fit && !fit.fits ? uxFitText(text, r.w, r.h, FONT, 11).size : fit?.size ?? size;
    out.push({ k: 'text', text, size: px, color: 'ink', tint, outline: o.outline, bold: true, wrap: o.wrap, align: o.align ?? 'center', ...(o.wrap ? { valign: 'middle' as const } : {}), ...r });
}

function card(out: UxItem[], r: UxRect, paint: UxPaintSpec = CARD): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow, paint.radius), ...rect(r.x + 1, r.y + 4, r.w - 2, r.h) });
    out.push({ k: 'box', style: 'paper', paint, ...r });
}

/** 陰影＋亮面的膠囊鈕 */
function button(out: UxItem[], b: Omit<UxButton, 'k' | 'style'>): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow), ...rect(b.x + 1, b.y + 5, b.w - 2, b.h - 1) });
    out.push({ k: 'button', style: 'dark', offPaint: BUTTON.off, ...b });
    const inset = Math.max(10, b.w * 0.14);
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.gloss), ...rect(b.x + inset, b.y + 5, b.w - inset * 2, Math.min(b.h * 0.2, 14)) });
}

/** 「即將開放」畫在圖框裡：一行放不下就拆兩行，字級不縮（手機上仍 ≥14px） */
function soonLines(status: string, width: number): string[] {
    if (uxTextWidth(status, FONT) + 6 <= width) return [status];
    const chars = [...status];
    const half = Math.ceil(chars.length / 2);
    return status.includes(' ') ? status.split(' ') : [chars.slice(0, half).join(''), chars.slice(half).join('')];
}

/** 整張卡可點：按鈕墊底，內容畫在上面 */
function tapCard(out: UxItem[], name: string, action: string, r: UxRect, paint: UxPaintSpec, enabled: boolean): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow, paint.radius), ...rect(r.x + 1, r.y + 4, r.w - 2, r.h) });
    const look = { ...paint, text: SKIN.ink };
    out.push({ k: 'button', name, action, style: 'row', label: '', paint: look, offPaint: { ...paint, text: SKIN.offText }, disabled: !enabled, ...r });
}

export function academyEnrollMobileScreen(
    width: number, height: number, data: AcademyEnrollPageData, lookup: AcademyFlowTextLookup,
    helpOpen: boolean, insets: UxInsets = ZERO,
): EnrollMobileScreen {
    const f = uxFrame(width, height, insets);
    const { x, y, w, h } = f.safe;
    const t = data.view.texts ?? {};
    const actives = data.view.actives ?? {};
    const enabled = data.view.enabled ?? {};
    const T = (key: string, ...args: (string | number)[]): string => {
        const full = `ui.academy.enrollpage.${key}`;
        const found = lookup(full);
        const template = found === full ? ACADEMY_ENROLL_PAGE_FALLBACK[full] ?? full : found;
        return template.replace(/\{(\d+)\}/g, (m, i: string) => String(args[Number(i)] ?? m));
    };
    const left = x + PAD;
    const iw = w - PAD * 2;
    const out: UxItem[] = [];
    const avatars: EnrollAvatar[] = [];
    const badges: UxItem[] = [];

    out.push({ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h });
    out.push({ k: 'image', path: BG, x: 0, y: 0, w: f.w, h: f.h, bright: 1 });
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });

    // ── 頂列：標題、入學令、返回 ──
    const top = y + PAD;
    const backW = 84;
    const backX = x + w - PAD - backW;
    const tokens = data.vm.child ? t.acEnrollTokens ?? '' : '';
    const tokenW = tokens ? 122 : 0;
    const titleW = backX - GAP - left - (tokens ? tokenW + GAP : 0);
    card(out, rect(left, top + 6, titleW, TAP - 12), { ...CARD, radius: PILL });
    txt(out, t.acEnrollTitle ?? '', 21, SKIN.ink, rect(left + 10, top + 10, titleW - 20, TAP - 20), { wrap: true });
    if (tokens) {
        const tx = left + titleW + GAP;
        card(out, rect(tx, top + 6, tokenW, TAP - 12), { fill: SKIN.goldPale, edge: SKIN.white, line: 5, radius: PILL });
        txt(out, tokens, FONT, SKIN.goldDeep, rect(tx + 8, top + 10, tokenW - 16, TAP - 20), { wrap: true });
    }
    // 說明面板開著時不放返回鈕，避免點到被蓋住的按鈕
    if (!helpOpen || !data.vm.child) button(out, { name: 'EnrollBack', action: 'btnAcEnrollBack', paint: BUTTON.blue, label: t.acEnrollBackLabel ?? '', size: FONT, icon: 'left', x: backX, y: top, w: backW, h: TAP });

    // ── 沒有可入學的子嗣：整頁一張籌備看板 ──
    if (!data.vm.child || !data.student) {
        const by = top + TAP + GAP;
        const bh = y + h - PAD - BAR_H - GAP * 2 - by;
        card(out, rect(left, by, iw, bh));
        const art = Math.min(200, bh * 0.34);
        out.push({ k: 'image', path: BG, framed: true, bright: 1, x: left + 10, y: by + 10, w: iw - 20, h: art });
        txt(out, t.acEnrollEmpty ?? '', 18, SKIN.ink, rect(left + 16, by + art + 18, iw - 32, bh - art - 30), { wrap: true });
        button(out, { name: 'EnrollEmptyBack', action: 'btnAcEnrollBack', paint: BUTTON.green, label: t.acEnrollBackLabel ?? '', size: 24, x: left, y: y + h - PAD - BAR_H, w: iw, h: BAR_H });
        return { frame: f, items: out, avatars, badges };
    }

    // ── 說明面板 ──
    if (helpOpen) {
        out.push({ k: 'box', style: 'paper', paint: flat('#143a50aa', 0), x: 0, y: 0, w: f.w, h: f.h });
        const closeY = y + h - PAD - BAR_H;
        const by = top + TAP + GAP;
        const bh = closeY - GAP * 2 - by;
        card(out, rect(left, by, iw, bh));
        txt(out, T('help_title'), 24, SKIN.tealDeep, rect(left + 16, by + 12, iw - 32, 34));
        const picked = (t.acAcademyLabel0 ?? '').replace(/^[▶>]\s*/, '').replace('\n', '：');
        const body = [t.acEnrollHint, t.acMentorHint, picked, actives.btnAcEnrollBias ? t.acEnrollBiasLabel : '', t.acEnrollModeLabel]
            .filter((s) => !!s).join('\n\n');
        txt(out, body, 18, SKIN.ink, rect(left + 18, by + 54, iw - 36, bh - 68), { wrap: true });
        button(out, { name: 'EnrollHelpClose', action: 'helpClose', paint: BUTTON.green, label: T('help_close'), size: 24, x: left, y: closeY, w: iw, h: BAR_H });
        return { frame: f, items: out, avatars, badges };
    }

    // 矮機型（360×640）把高度讓給立繪：教官區省掉標題列、書院卡縮矮、一般提示收進說明
    const compact = h < 790;
    const mentorTitle = !compact || !!data.vm.guestTeaching;
    const mentorH = data.vm.guestTeaching ? MENTOR_H + 2 : mentorTitle ? MENTOR_H : MENTOR_H - 22;

    const names = [0, 1, 2, 3, 4].map((i) => (t[`acAcademyLabel${i}`] ?? '').replace(/^[▶>]\s*/, '').split('\n'));
    // 五張一列放得下（中日文）就一列；長語言改三欄兩列
    const oneRowW = (iw - GAP * 4) / 5;
    const fitsOne = names.every(([n]) => n.split(' ').every((word) => !/^[\x20-\x7e]+$/.test(word) || uxTextWidth(word, FONT) <= oneRowW - 4) && uxFitText(n, oneRowW - 4, 48, FONT, FONT).fits);
    const cols = fitsOne ? 5 : 3;
    const cardRows = Math.ceil(5 / cols);
    const cardW = (iw - GAP * (cols - 1)) / cols;
    /** 矮機型又要排兩列：名字疊在圖上，鎖頭代替「即將開放」字樣 */
    const overlay = compact && cardRows > 1;
    const cardH = cardRows === 1 ? (compact ? ACADEMY_H - 4 : ACADEMY_H) : overlay ? 72 : 90;
    /** 圖下方留給名字的高度：一列五張時名字可能兩行 */
    const nameH = cardRows === 1 ? 56 : 48;
    const academyH = cardRows * cardH + (cardRows - 1) * GAP;

    const barY = y + h - PAD - BAR_H;
    /** 缺入學令：原因放大、緊貼在入學鈕上方 */
    const tokenNote = data.vm.needToken ? t.acEnrollNotice ?? '' : '';
    const noteH = tokenNote ? NOTE_H + GAP : 0;
    const modeY = barY - GAP - 4 - TAP - noteH;
    const mentorY = modeY - GAP - mentorH;
    const academyY = mentorY - GAP - academyH;
    const heroY = top + TAP + GAP;
    const heroH = academyY - GAP - heroY;

    // ── 學員大立繪 ──
    const plateH = 66;
    const plateY = heroY + heroH - plateH;
    const target = { gender: data.student.gender, age: data.student.age };
    const paths = studentHeroOf(data.student.artId, target);
    const hint = tokenNote ? '' : t.acEnrollNotice || (compact ? '' : (t.acEnrollHint ?? '').split('\n')[0]);
    // 提示泡泡在立繪上方，不蓋住臉
    const artY = heroY + (hint ? 46 : 0);
    out.push({ k: 'image', path: paths[0], alts: paths.slice(1), shadowPath: studentShadowOf(target), bright: 1, fit: 'hero', x: left + 56, y: artY, w: iw - 112, h: plateY + 14 - artY });
    if (enabled.btnAcPrevChild) {
        const ay = heroY + Math.max(0, (heroH - plateH - TAP) / 2 + 20);
        button(out, { name: 'EnrollPrev', action: 'btnAcPrevChild', paint: BUTTON.white, icon: 'left', x: left, y: ay, w: TAP, h: TAP });
        button(out, { name: 'EnrollNext', action: 'btnAcNextChild', paint: BUTTON.white, icon: 'right', x: left + iw - TAP, y: ay, w: TAP, h: TAP });
    }
    if (hint) {
        const bad = !!t.acEnrollNotice;
        const hr = rect(left + 4, heroY, iw - 8, 44);
        card(out, hr, { fill: bad ? '#fde6e3' : SKIN.mint, edge: SKIN.white, line: 4, radius: 40 });
        txt(out, hint, FONT, bad ? SKIN.coral : SKIN.tealDeep, rect(hr.x + 10, hr.y + 1, hr.w - 20, hr.h - 2), { wrap: true });
    }
    card(out, rect(left, plateY, iw, plateH), { ...CARD, radius: 36 });
    const pager = data.vm.childCount > 1 ? t.acEnrollPager ?? '' : '';
    txt(out, t.acEnrollChild ?? '', 21, SKIN.ink, rect(left + 14, plateY + 5, iw - 28 - (pager ? 64 : 0), 28), { align: pager ? 'left' : 'center' });
    txt(out, pager, FONT, SKIN.dim, rect(left + iw - 74, plateY + 7, 60, 24), { align: 'right' });
    const statW = (iw - 16) / STATS.length;
    STATS.forEach((stat, i) => {
        const sx = left + 8 + i * statW;
        out.push({ k: 'dot', color: SKIN.stat[stat], ...rect(sx + 6, plateY + 36, 24, 24) });
        out.push(...glyph(stat as GlyphName, rect(sx + 10, plateY + 40, 16, 16), SKIN.white, 0.12));
        txt(out, String(data.vm.child!.stats[stat]), 20, SKIN.ink, rect(sx + 34, plateY + 36, statW - 36, 24), { align: 'left' });
    });

    // ── 五所書院圖卡 ──
    names.forEach(([name, status], i) => {
        const rowStart = Math.floor(i / cols) * cols;
        const inRow = Math.min(cols, 5 - rowStart);
        const rowW = inRow * cardW + (inRow - 1) * GAP;
        const cx = left + (iw - rowW) / 2 + (i - rowStart) * (cardW + GAP);
        const cy = academyY + Math.floor(i / cols) * (cardH + GAP);
        const open = !!enabled[`btnAcAcademy${i}`];
        tapCard(out, `EnrollAcademy${i}`, `btnAcAcademy${i}`, rect(cx, cy, cardW, cardH),
            { fill: open ? SKIN.mint : SKIN.panel, edge: open ? SKIN.teal : SKIN.white, line: open ? 8 : 4, radius: 28 }, open);
        const artH = overlay ? cardH - 10 : cardH - nameH;
        const art = rect(cx + 5, cy + 5, cardW - 10, artH);
        out.push({ k: 'image', path: ACADEMY_ENROLL_CARD_ART[i], framed: true, bright: open ? 1 : 0.55, ...art });
        if (open) {
            out.push({ k: 'dot', color: SKIN.teal, ...rect(cx + cardW - 24, cy - 4, 26, 26) });
            out.push(...glyph('check', rect(cx + cardW - 19, cy + 1, 16, 16), SKIN.white, 0.18));
        } else if (overlay) {
            // 名字要用整張卡（長語言三行），鎖頭移到右上角
            const badge = rect(cx + cardW - 24, cy - 4, 26, 26);
            out.push({ k: 'dot', color: SKIN.slate, ...badge });
            out.push({ k: 'shape', color: SKIN.white, paths: LOCK, ...rect(badge.x + 5, badge.y + 5, 16, 16) });
            out.push({ k: 'shape', color: SKIN.white, paths: SHACKLE, stroke: 2.5, ...rect(badge.x + 5, badge.y + 5, 16, 16) });
        } else {
            const lx = cx + cardW / 2 - 9;
            const lines = status ? soonLines(status, art.w) : [];
            // 兩行字佔滿圖框時不再畫鎖頭，免得疊在一起
            if (lines.length < 2) {
                out.push({ k: 'shape', color: SKIN.white, paths: LOCK, ...rect(lx, cy + 7, 18, 18) });
                out.push({ k: 'shape', color: SKIN.white, paths: SHACKLE, stroke: 2.5, ...rect(lx, cy + 7, 18, 18) });
            }
            if (lines.length) {
                const th = Math.ceil(lines.length * FONT * UX_LINE);
                txt(out, lines.join('\n'), FONT, SKIN.white, rect(art.x, art.y + art.h - th, art.w, th), { wrap: true, outline: SKIN.slate });
            }
        }
        if (overlay) txt(out, name, FONT, SKIN.white, rect(cx + 4, cy + 1, cardW - 8, cardH - 2), { wrap: true, outline: SKIN.ink });
        else txt(out, name, FONT, open ? SKIN.tealDeep : SKIN.dim, rect(cx + 2, cy + 5 + artH, cardW - 4, cardH - artH - 7), { wrap: true });
    });

    // ── 教官頭像 ──
    card(out, rect(left, mentorY, iw, mentorH));
    const guest = data.vm.guestTeaching;
    if (mentorTitle) txt(out, guest ? t.acMentorHint ?? '' : T('mentors_title'), FONT, SKIN.dim, rect(left + 12, mentorY + 3, iw - 24, guest ? 36 : 22), { wrap: true });
    const slots = [0, 1, 2, 3].filter((i) => actives[`btnAcMentor${i}`]);
    const slotW = (iw - 12 - GAP * (slots.length - 1)) / Math.max(1, slots.length);
    const size = guest ? 42 : 54;
    slots.forEach((i) => {
        const sx = left + 6 + i * (slotW + GAP);
        const above = guest ? 40 : mentorTitle ? 25 : 4;
        const sy = mentorY + above;
        const sh = mentorH - above - 4;
        const mentor = data.vm.mentors[i];
        tapCard(out, `EnrollMentor${i}`, `btnAcMentor${i}`, rect(sx, sy, slotW, sh),
            { fill: mentor?.name ? SKIN.mint : '#eef4f6', edge: SKIN.white, line: 3, radius: 28 }, !!enabled[`btnAcMentor${i}`]);
        const art = data.mentorArt[i];
        const ax = sx + (slotW - size) / 2;
        const d = rect(ax, sy + 2, size, size);
        // 缺頭像圖時露出名字首字
        out.push({ k: 'dot', color: mentor?.name ? SKIN.teal : SKIN.track, ...d });
        txt(out, mentor?.name ? mentor.name.charAt(0) : '＋', 24, mentor?.name ? SKIN.white : SKIN.dim, d);
        if (art) avatars.push({ x: d.x, y: d.y, size, info: art });
        const label = mentor?.name ?? (t[`acMentorLabel${i}`] ?? '').split('\n').pop() ?? '';
        txt(out, label, FONT, SKIN.ink, rect(sx + 2, sy + size + 3, slotW - 4, sh - size - 4));
        if (mentor?.isAncestor) {
            const tag = T('ancestor_tag');
            const tw = Math.min(slotW - 4, uxTextWidth(tag, FONT) + 10);
            badges.push({ k: 'box', style: 'paper', paint: flat(SKIN.gold), ...rect(sx + 1, sy - 3, tw, 22) });
            txt(badges, tag, FONT, SKIN.ink, rect(sx + 1, sy - 3, tw, 22));
        }
    });

    // ── 控制模式／課程偏向 ──
    const bias = !!actives.btnAcEnrollBias;
    const modeW = bias ? (iw - GAP) * 0.6 : iw;
    button(out, { name: 'EnrollMode', action: 'btnAcEnrollMode', paint: BUTTON.white, label: t.acEnrollModeLabel ?? '', size: FONT, wrap: true, disabled: !enabled.btnAcEnrollMode, x: left, y: modeY, w: modeW, h: TAP });
    if (bias) {
        const stat = data.vm.courseBias?.stat;
        const label = stat ? T('bias_short', lookupStat(lookup, stat)) : T('bias_none_short');
        button(out, { name: 'EnrollBias', action: 'btnAcEnrollBias', paint: BUTTON.blue, label, size: FONT, wrap: true, x: left + modeW + GAP, y: modeY, w: iw - modeW - GAP, h: TAP });
    }

    if (tokenNote) {
        const nr = rect(left, barY - GAP - NOTE_H, iw, NOTE_H);
        card(out, nr, { fill: SKIN.goldPale, edge: SKIN.gold, line: 6, radius: 32 });
        txt(out, tokenNote, NOTE_FONT, SKIN.goldDeep, rect(nr.x + 10, nr.y + 3, nr.w - 20, nr.h - 6), { wrap: true });
    }

    // ── 底列：說明、商城、入學 ──
    button(out, { name: 'EnrollHelp', action: 'help', paint: BUTTON.white, label: '？', size: 28, x: left, y: barY + 2, w: TAP, h: TAP });
    let cx = left + TAP + GAP;
    if (enabled.btnAcEnrollShop) {
        button(out, { name: 'EnrollShop', action: 'btnAcEnrollShop', paint: BUTTON.gold, label: t.acEnrollShopLabel ?? '', size: 18, wrap: true, x: cx, y: barY + 2, w: 124, h: TAP });
        cx += 124 + GAP;
    }
    button(out, { name: 'EnrollConfirm', action: 'btnAcEnrollConfirm', paint: BUTTON.green, label: t.acEnrollConfirmLabel ?? '', size: 30, mark: 'check', disabled: !enabled.btnAcEnrollConfirm, x: cx, y: barY, w: left + iw - cx, h: BAR_H });

    return { frame: f, items: out, avatars, badges };
}

const STAT_FALLBACK: Readonly<Record<string, string>> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };
function lookupStat(lookup: AcademyFlowTextLookup, stat: string): string {
    const key = `ui.stat.${stat}`;
    const found = lookup(key);
    return found === key ? STAT_FALLBACK[stat] ?? stat : found;
}
