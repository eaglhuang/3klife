// @spec-source → 學府橫拿藍白風（總PM 2026-12-26）；內容與動作同直拿入學頁 AcademyEnrollMobileLayout
/**
 * AcademyEnrollWideLayout — 「學府入學」橫拿畫面（純 TS，不依賴 cc）。
 * 左欄：學員立繪、左右換人、名字與五圍。右欄由上而下：標題／入學令／返回、五所書院、教官、控制模式與偏向、底列。
 */
import { studentHeroOf, studentShadowOf } from './AcademyMobileArt';
import { BUTTON, CARD, SKIN, PILL, flat, glyph, type GlyphName } from './AcademyMobileSkin';
import { ACADEMY_ENROLL_CARD_ART, ACADEMY_ENROLL_PAGE_FALLBACK, type AcademyEnrollPageData, type EnrollAvatar, type EnrollMobileScreen } from './AcademyEnrollMobileLayout';
import { academyWideFrame } from './AcademyWidePageLayout';
import { WIDE_FONT, wideButton, wideCard, wideRect as rect, wideText } from './AcademyWideSkin';
import type { AcademyFlowTextLookup } from '../core/AcademyFlowView';
import type { UxInsets, UxItem } from './UxDraw';

const BG = 'life/scenes/edu_academy';
const PAD = 8;
const GAP = 6;
const HEAD_H = 48;
const CARDS_H = 92;
const MENTOR_H = 100;
const MODE_H = 46;
const BAR_H = 52;
const STATS = ['str', 'lea', 'int', 'pol', 'cha'] as const;
const STAT_NAME: Readonly<Record<string, string>> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };

export function academyEnrollWideScreen(width: number, height: number, data: AcademyEnrollPageData, lookup: AcademyFlowTextLookup, helpOpen = false, insets: UxInsets = ZERO): EnrollMobileScreen {
    const f = academyWideFrame(width, height, insets);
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
    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: BG, x: 0, y: 0, w: f.w, h: f.h, bright: 1 },
        { k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h },
    ];
    const avatars: EnrollAvatar[] = [];
    const badges: UxItem[] = [];
    const done = (): EnrollMobileScreen => ({ frame: f, items: out, avatars, badges });

    const hasStudent = !!data.vm.child && !!data.student;
    const leftW = hasStudent && !helpOpen ? Math.round(Math.min(250, w * 0.3)) : 0;
    const rx = x + PAD + (leftW ? leftW + GAP : 0);
    const rw = x + w - PAD - rx;
    const top = y + PAD;
    const barY = y + h - PAD - BAR_H;

    // ── 頂列：標題、入學令、返回 ──
    const backW = 92;
    const tokens = data.vm.child ? t.acEnrollTokens ?? '' : '';
    const tokenW = tokens ? 150 : 0;
    const titleW = rw - backW - GAP - (tokens ? tokenW + GAP : 0);
    wideCard(out, rect(rx, top, titleW, HEAD_H - 4), { ...CARD, radius: PILL });
    wideText(out, t.acEnrollTitle ?? '', 20, SKIN.ink, rect(rx + 10, top + 4, titleW - 20, HEAD_H - 12), { wrap: true });
    if (tokens) {
        const tx = rx + titleW + GAP;
        wideCard(out, rect(tx, top, tokenW, HEAD_H - 4), { fill: SKIN.goldPale, edge: SKIN.white, line: 5, radius: PILL });
        wideText(out, tokens, WIDE_FONT, SKIN.goldDeep, rect(tx + 8, top + 4, tokenW - 16, HEAD_H - 12), { wrap: true });
    }
    if (!helpOpen || !data.vm.child) wideButton(out, { name: 'EnrollBack', action: 'btnAcEnrollBack', paint: BUTTON.blue, label: t.acEnrollBackLabel ?? '', size: WIDE_FONT, icon: 'left', x: rx + rw - backW, y: top, w: backW, h: HEAD_H - 4 });
    const bodyY = top + HEAD_H + GAP;

    if (!hasStudent) {
        wideCard(out, rect(rx, bodyY, rw, barY - GAP * 2 - bodyY));
        wideText(out, t.acEnrollEmpty ?? '', 20, SKIN.ink, rect(rx + 20, bodyY + 12, rw - 40, barY - GAP * 2 - bodyY - 24), { wrap: true });
        wideButton(out, { name: 'EnrollEmptyBack', action: 'btnAcEnrollBack', paint: BUTTON.green, label: t.acEnrollBackLabel ?? '', size: 22, x: rx, y: barY, w: rw, h: BAR_H });
        return done();
    }
    const picked = (t.acAcademyLabel0 ?? '').replace(/^[▶>]\s*/, '').replace('\n', '：');
    if (helpOpen) {
        wideCard(out, rect(rx, bodyY, rw, barY - GAP * 2 - bodyY));
        wideText(out, T('help_title'), 22, SKIN.tealDeep, rect(rx + 16, bodyY + 8, rw - 32, 28));
        const body = [t.acEnrollHint, t.acMentorHint, picked, actives.btnAcEnrollBias ? t.acEnrollBiasLabel : '', t.acEnrollModeLabel].filter((s) => !!s).join('\n');
        wideText(out, body, WIDE_FONT, SKIN.ink, rect(rx + 18, bodyY + 42, rw - 36, barY - GAP * 2 - bodyY - 50), { wrap: true, top: true, align: 'left' });
        wideButton(out, { name: 'EnrollHelpClose', action: 'helpClose', paint: BUTTON.green, label: T('help_close'), size: 22, x: rx, y: barY, w: rw, h: BAR_H });
        return done();
    }

    // ── 左欄：立繪與名牌 ──
    const lx = x + PAD;
    const plateH = 86;
    const plateY = y + h - PAD - plateH;
    const target = { gender: data.student!.gender, age: data.student!.age };
    const paths = studentHeroOf(data.student!.artId, target);
    out.push({ k: 'image', path: paths[0], alts: paths.slice(1), shadowPath: studentShadowOf(target), bright: 1, fit: 'hero', x: lx, y: top, w: leftW, h: plateY + 8 - top });
    if (enabled.btnAcPrevChild) {
        const ay = top + (plateY - top - 52) / 2;
        wideButton(out, { name: 'EnrollPrev', action: 'btnAcPrevChild', paint: BUTTON.white, icon: 'left', x: lx, y: ay, w: 44, h: 52 });
        wideButton(out, { name: 'EnrollNext', action: 'btnAcNextChild', paint: BUTTON.white, icon: 'right', x: lx + leftW - 44, y: ay, w: 44, h: 52 });
    }
    wideCard(out, rect(lx, plateY, leftW, plateH), { ...CARD, radius: 24 });
    const pager = data.vm.childCount > 1 ? t.acEnrollPager ?? '' : '';
    wideText(out, t.acEnrollChild ?? '', WIDE_FONT, SKIN.ink, rect(lx + 4, plateY + 4, leftW - 8, 26), { wrap: true });
    // 第幾位子嗣另掛一顆小牌，名字才有整排寬度
    if (pager) {
        const pr = rect(lx + leftW / 2 - 32, plateY - 30, 64, 26);
        wideCard(out, pr, { ...CARD, radius: PILL });
        wideText(out, pager, WIDE_FONT, SKIN.dim, pr);
    }
    const statW = (leftW - 8) / STATS.length;
    STATS.forEach((stat, i) => {
        const sx = lx + 4 + i * statW;
        out.push({ k: 'dot', color: SKIN.stat[stat], ...rect(sx + statW / 2 - 12, plateY + 34, 24, 24) });
        out.push(...glyph(stat as GlyphName, rect(sx + statW / 2 - 8, plateY + 38, 16, 16), SKIN.white, 0.12));
        wideText(out, String(data.vm.child!.stats[stat]), WIDE_FONT, SKIN.ink, rect(sx, plateY + 60, statW, 22));
    });

    // ── 五所書院 ──
    const cardW = (rw - GAP * 4) / 5;
    for (let i = 0; i < 5; i++) {
        const [name] = (t[`acAcademyLabel${i}`] ?? '').replace(/^[▶>]\s*/, '').split('\n');
        const cx = rx + i * (cardW + GAP);
        const open = !!enabled[`btnAcAcademy${i}`];
        const paint = { fill: open ? SKIN.mint : SKIN.panel, edge: open ? SKIN.teal : SKIN.white, line: open ? 6 : 3, radius: 20 };
        wideCard(out, rect(cx, bodyY, cardW, CARDS_H), paint);
        out.push({ k: 'button', name: `EnrollAcademy${i}`, action: `btnAcAcademy${i}`, style: 'row', label: '', paint: { ...paint, text: SKIN.ink }, offPaint: { ...paint, text: SKIN.offText }, disabled: !open, x: cx, y: bodyY, w: cardW, h: CARDS_H });
        out.push({ k: 'image', path: ACADEMY_ENROLL_CARD_ART[i], framed: true, bright: open ? 1 : 0.55, ...rect(cx + 4, bodyY + 4, cardW - 8, 40) });
        if (open) {
            out.push({ k: 'dot', color: SKIN.teal, ...rect(cx + cardW - 20, bodyY - 4, 24, 24) });
            out.push(...glyph('check', rect(cx + cardW - 16, bodyY, 16, 16), SKIN.white, 0.18));
        }
        wideText(out, name, WIDE_FONT, open ? SKIN.tealDeep : SKIN.dim, rect(cx + 2, bodyY + 46, cardW - 4, CARDS_H - 48), { wrap: true });
    }

    // ── 教官 ──
    const mentorY = bodyY + CARDS_H + GAP;
    wideCard(out, rect(rx, mentorY, rw, MENTOR_H), { ...CARD, radius: 24 });
    const guest = data.vm.guestTeaching;
    wideText(out, guest ? t.acMentorHint ?? '' : T('mentors_title'), WIDE_FONT, SKIN.dim, rect(rx + 10, mentorY + 2, rw - 20, 22), { wrap: true });
    const slots = [0, 1, 2, 3].filter((i) => actives[`btnAcMentor${i}`]);
    const slotW = (rw - 12 - GAP * (slots.length - 1)) / Math.max(1, slots.length);
    const size = 40;
    slots.forEach((i) => {
        const sx = rx + 6 + i * (slotW + GAP);
        const sy = mentorY + 27;
        const mentor = data.vm.mentors[i];
        const paint = { fill: mentor?.name ? SKIN.mint : '#eef4f6', edge: SKIN.white, line: 3, radius: 18 };
        out.push({ k: 'button', name: `EnrollMentor${i}`, action: `btnAcMentor${i}`, style: 'row', label: '', paint: { ...paint, text: SKIN.ink }, offPaint: { ...paint, text: SKIN.offText }, disabled: !enabled[`btnAcMentor${i}`], x: sx, y: sy, w: slotW, h: MENTOR_H - 31 });
        const d = rect(sx + (slotW - size) / 2, sy + 2, size, size);
        out.push({ k: 'dot', color: mentor?.name ? SKIN.teal : SKIN.track, ...d });
        wideText(out, mentor?.name ? mentor.name.charAt(0) : '＋', 22, mentor?.name ? SKIN.white : SKIN.dim, d);
        const art = data.mentorArt[i];
        if (art) avatars.push({ x: d.x, y: d.y, size, info: art });
        const label = mentor?.name ?? (t[`acMentorLabel${i}`] ?? '').split('\n').pop() ?? '';
        wideText(out, label, WIDE_FONT, SKIN.ink, rect(sx + 2, sy + size + 3, slotW - 4, MENTOR_H - 31 - size - 4));
        if (mentor?.isAncestor) {
            const tag = rect(sx, sy - 4, 52, 22);
            badges.push({ k: 'box', style: 'paper', paint: flat(SKIN.gold), ...tag });
            wideText(badges, T('ancestor_tag'), WIDE_FONT, SKIN.ink, tag);
        }
    });

    // ── 控制模式／課程偏向 ──
    const modeY = mentorY + MENTOR_H + GAP;
    const bias = !!actives.btnAcEnrollBias;
    /** 缺入學令或入學鈕按不下去：說明鈕挪到模式列，底列讓給放大的原因，緊貼入學鈕 */
    const tokenNote = data.vm.needToken || !enabled.btnAcEnrollConfirm ? t.acEnrollNotice ?? '' : '';
    const helpW = 56;
    const modeX = tokenNote ? rx + helpW + GAP : rx;
    const rowW = rx + rw - modeX;
    const modeW = bias ? (rowW - GAP) * 0.6 : rowW;
    wideButton(out, { name: 'EnrollMode', action: 'btnAcEnrollMode', paint: BUTTON.white, label: t.acEnrollModeLabel ?? '', size: WIDE_FONT, wrap: true, disabled: !enabled.btnAcEnrollMode, x: modeX, y: modeY, w: modeW, h: MODE_H });
    if (bias) {
        const stat = data.vm.courseBias?.stat;
        const found = stat ? lookup(`ui.stat.${stat}`) : '';
        const label = stat ? T('bias_short', found === `ui.stat.${stat}` ? STAT_NAME[stat] ?? stat : found) : T('bias_none_short');
        wideButton(out, { name: 'EnrollBias', action: 'btnAcEnrollBias', paint: BUTTON.blue, label, size: WIDE_FONT, wrap: true, x: modeX + modeW + GAP, y: modeY, w: rowW - modeW - GAP, h: MODE_H });
    }

    // ── 底列：說明、商城、入學（缺入學令時：原因、商城、入學） ──
    wideButton(out, { name: 'EnrollHelp', action: 'help', paint: BUTTON.white, label: '？', size: 24, x: rx, y: tokenNote ? modeY : barY, w: helpW, h: tokenNote ? MODE_H : BAR_H });
    const shopW = enabled.btnAcEnrollShop ? (tokenNote ? 96 : 120) : 0;
    const confirmW = tokenNote ? 100 : rw - helpW - GAP - (shopW ? shopW + GAP : 0);
    const confirmX = rx + rw - confirmW;
    const shopX = tokenNote ? confirmX - GAP - shopW : rx + helpW + GAP;
    if (shopW) wideButton(out, { name: 'EnrollShop', action: 'btnAcEnrollShop', paint: BUTTON.gold, label: t.acEnrollShopLabel ?? '', size: WIDE_FONT, wrap: true, x: shopX, y: barY, w: shopW, h: BAR_H });
    if (tokenNote) {
        const nr = rect(rx, barY, (shopW ? shopX : confirmX) - GAP - rx, BAR_H);
        wideCard(out, nr, { fill: SKIN.goldPale, edge: SKIN.gold, line: 6, radius: 24 });
        wideText(out, tokenNote, 20, SKIN.goldDeep, rect(nr.x + 8, nr.y + 2, nr.w - 16, nr.h - 4), { wrap: true });
    }
    wideButton(out, { name: 'EnrollConfirm', action: 'btnAcEnrollConfirm', paint: BUTTON.green, label: t.acEnrollConfirmLabel ?? '', size: 24, mark: tokenNote ? undefined : 'check', disabled: !enabled.btnAcEnrollConfirm, x: confirmX, y: barY, w: confirmW, h: BAR_H });
    return done();
}
