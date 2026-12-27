// @spec-source → 學府入學頁半身像版（使用者 2026-12-27 核准稿「學府入學-新舊對照-1227」；規格 spec-academy-enroll.md）
/**
 * AcademyEnrollMobileLayout — 「學府入學」的直式手機畫面（純 TS，不依賴 cc）。
 *
 * 版面以 390×844 設計單位為準（座標即核准稿）：上半是學員半身像（共用武將圖讀取器、裁到腰、不壓臉），
 * 下半依序是名牌（名字＋1/2＋五圍）、學院一列（「更換」開清單）、教官三槽、控制一列、底列（「？」說明＋主鈕）。
 * 可點狀態與動作字串沿用 enrollView（動作＝原本的按鈕 id）；只換版面。
 * 缺入學令：底列主鈕只剩「前往商城」，下方小字「入學要 1 張入學令」；有令：主鈕「入學」。
 * 長文字（教官提示、入學提示、缺令原因）收進「？」說明面板（動作 help／helpClose，只改畫面）。
 * 學院清單（動作 academyList／academyListClose，只改畫面）：未開放的書院也在清單裡，標「即將開放」。
 * 教官頭像由呼叫端用共用頭像框元件畫在 avatars 指定的位置。
 */
import type { AcademyFlowTextLookup, AcademyFlowViewState, EnrollViewModel } from '../core/AcademyFlowView';
import type { FormationMentorInfo } from './AcademyFormationMobileLayout';
import { BUTTON, CARD, SKIN, PILL, flat, glyph, type GlyphName } from './AcademyMobileSkin';
import { uxFitText, uxFrame, uxTextWidth, type UxButton, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';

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
    'ui.academy.enrollpage.need_token_hint': '入學要 1 張入學令',
    'ui.academy.enrollpage.change_academy': '更換',
    'ui.academy.enrollpage.academy_list_title': '選擇書院',
    'ui.academy.enrollpage.list_close': '收起',
    'ui.academy.enrollpage.mentor_label': '教官',
};

/** 五所書院圖卡用的場景圖（順序同 ACADEMY_ORDER） */
export const ACADEMY_ENROLL_CARD_ART: readonly string[] = [
    'life/scenes/edu_academy', 'life/scenes/mil_ground', 'life/scenes/mil_arena', 'life/scenes/gov_hall', 'life/scenes/edu_tutor',
];
const BG = 'life/scenes/edu_academy';

/** 核准稿的設計畫布（390×844）；內容寬 350，左右各 20 */
const SPEC_H = 844;
const CONTENT_W = 350;
const PAD = 8;
const GAP = 6;
/** 按鈕高（設計單位）：可按處最小 44 */
const TAP = 44;
/** 小字下限 */
const FONT = 16;
/** 底列主鈕高 */
const BAR_H = 48;
const STATS = ['str', 'lea', 'int', 'pol', 'cha'] as const;
const LOCK: number[][] = [[0.2, 0.46, 0.8, 0.46, 0.8, 0.9, 0.2, 0.9]];
const SHACKLE: number[][] = [[0.32, 0.46, 0.32, 0.26, 0.42, 0.12, 0.58, 0.12, 0.68, 0.26, 0.68, 0.46]];
const ZERO: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };
/** 切換圖示（⇄）的兩道箭頭，座標在 0～1 的方框內 */
const SWAP_TOP: number[][] = [[0, 0.3, 1, 0.3, 0.75, 0.05]];
const SWAP_BOTTOM: number[][] = [[1, 0.7, 0, 0.7, 0.25, 0.95]];
const ALL_ACADEMY = [0, 1, 2, 3, 4] as const;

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

/** 整張卡可點：按鈕墊底，內容畫在上面 */
function tapCard(out: UxItem[], name: string, action: string, r: UxRect, paint: UxPaintSpec, enabled: boolean): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow, paint.radius), ...rect(r.x + 1, r.y + 4, r.w - 2, r.h) });
    const look = { ...paint, text: SKIN.ink };
    out.push({ k: 'button', name, action, style: 'row', label: '', paint: look, offPaint: { ...paint, text: SKIN.offText }, disabled: !enabled, ...r });
}

/** 目前選的書院：標了 ▶ 的；沒有就取第一間開放的 */
function currentAcademy(t: Readonly<Record<string, string>>, enabled: Readonly<Record<string, boolean>>): number {
    return ALL_ACADEMY.find((i) => (t[`acAcademyLabel${i}`] ?? '').startsWith('▶'))
        ?? ALL_ACADEMY.find((i) => !!enabled[`btnAcAcademy${i}`]) ?? 0;
}

export function academyEnrollMobileScreen(
    width: number, height: number, data: AcademyEnrollPageData, lookup: AcademyFlowTextLookup,
    helpOpen: boolean, insets: UxInsets = ZERO, listOpen = false,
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
    const cw = Math.min(CONTENT_W, w - 40);
    const left = x + (w - cw) / 2;
    /** 上方元件以核准稿的 y 為準；下方元件貼著底部往上算（矮機型整段上移，不重疊） */
    const Yt = (v: number): number => y + v;
    const Yb = (v: number): number => y + h - SPEC_H + v;
    const out: UxItem[] = [];
    const avatars: EnrollAvatar[] = [];
    const badges: UxItem[] = [];
    const needToken = !!data.vm.needToken;
    const tokens = data.vm.child ? t.acEnrollTokens ?? '' : '';

    out.push({ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h });
    out.push({ k: 'image', path: BG, x: 0, y: 0, w: f.w, h: f.h, bright: 1 });
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });

    // ── 頂列：標題、入學令、返回（座標：x20 y60 w130、x158 w120、x286 w84，高 44）──
    const hy = Yt(60);
    card(out, rect(left, hy, 130, 44), { ...CARD, radius: PILL });
    txt(out, t.acEnrollTitle ?? '', 21, SKIN.ink, rect(left + 8, hy + 1, 114, 42), { wrap: true });
    if (tokens) {
        card(out, rect(left + 138, hy, 120, 44), { fill: SKIN.goldPale, edge: SKIN.white, line: 5, radius: PILL });
        txt(out, tokens, FONT, SKIN.goldDeep, rect(left + 146, hy + 1, 104, 42), { wrap: true });
    }
    // 說明面板開著時不放返回鈕，避免點到被蓋住的按鈕
    if (!helpOpen || !data.vm.child) button(out, { name: 'EnrollBack', action: 'btnAcEnrollBack', paint: BUTTON.blue, label: t.acEnrollBackLabel ?? '', size: FONT, icon: 'left', x: left + cw - 84, y: hy, w: 84, h: 44 });

    // ── 沒有可入學的子嗣：整頁一張籌備看板 ──
    if (!data.vm.child || !data.student) {
        const by = Yt(116);
        const bh = y + h - PAD - BAR_H - GAP * 2 - by;
        card(out, rect(left, by, cw, bh));
        const art = Math.min(200, bh * 0.34);
        out.push({ k: 'image', path: BG, framed: true, bright: 1, x: left + 10, y: by + 10, w: cw - 20, h: art });
        txt(out, t.acEnrollEmpty ?? '', 18, SKIN.ink, rect(left + 16, by + art + 18, cw - 32, bh - art - 30), { wrap: true });
        button(out, { name: 'EnrollEmptyBack', action: 'btnAcEnrollBack', paint: BUTTON.green, label: t.acEnrollBackLabel ?? '', size: 24, x: left, y: y + h - PAD - BAR_H, w: cw, h: BAR_H });
        return { frame: f, items: out, avatars, badges };
    }

    // ── 說明面板（「？」）：長提示都收在這裡 ──
    if (helpOpen) {
        out.push({ k: 'box', style: 'paper', paint: flat('#143a50aa', 0), x: 0, y: 0, w: f.w, h: f.h });
        const closeY = y + h - PAD - BAR_H;
        const by = Yt(116);
        const bh = closeY - GAP * 2 - by;
        card(out, rect(left, by, cw, bh));
        txt(out, T('help_title'), 24, SKIN.tealDeep, rect(left + 16, by + 12, cw - 32, 34));
        const picked = (t.acAcademyLabel0 ?? '').replace(/^[▶>]\s*/, '').replace('\n', '：');
        const body = [needToken ? t.acEnrollNotice : '', t.acEnrollHint, t.acMentorHint, picked, actives.btnAcEnrollBias ? t.acEnrollBiasLabel : '', t.acEnrollModeLabel]
            .filter((s) => !!s).join('\n\n');
        txt(out, body, 18, SKIN.ink, rect(left + 18, by + 54, cw - 36, bh - 68), { wrap: true });
        button(out, { name: 'EnrollHelpClose', action: 'helpClose', paint: BUTTON.green, label: T('help_close'), size: 24, x: left, y: closeY, w: cw, h: BAR_H });
        return { frame: f, items: out, avatars, badges };
    }

    // ── 底列（所有非說明狀態共用）：「？」＋主鈕 ──
    const barY = Yb(734);
    button(out, { name: 'EnrollHelp', action: 'help', paint: BUTTON.white, label: '？', size: 28, x: left, y: Yb(736), w: TAP, h: TAP });
    if (needToken) {
        button(out, { name: 'EnrollShop', action: 'btnAcEnrollShop', paint: BUTTON.gold, label: t.acEnrollShopLabel ?? '', size: 24, disabled: !enabled.btnAcEnrollShop, x: left + 56, y: barY, w: cw - 56, h: BAR_H });
        card(out, rect(left + 90, Yb(787), 226, 20), { fill: SKIN.white, edge: SKIN.white, line: 0, radius: 10 });
        txt(out, T('need_token_hint'), FONT, SKIN.ink, rect(left + 90, Yb(787), 226, 20));
    } else {
        button(out, { name: 'EnrollConfirm', action: 'btnAcEnrollConfirm', paint: BUTTON.green, label: t.acEnrollConfirmLabel ?? '', size: 30, mark: 'check', disabled: !enabled.btnAcEnrollConfirm, x: left + 56, y: barY, w: cw - 56, h: BAR_H });
    }

    // ── 學院清單（「更換」開）：蓋住半身像到控制列，未開放的也列在這裡 ──
    if (listOpen) {
        const top = Yt(130);
        const bottom = Yb(664) - GAP;
        card(out, rect(left, top, cw, bottom - top));
        txt(out, T('academy_list_title'), 21, SKIN.tealDeep, rect(left + 14, top + 8, cw - 28, 34), { align: 'left' });
        const names = ALL_ACADEMY.map((i) => (t[`acAcademyLabel${i}`] ?? '').replace(/^[▶>]\s*/, '').split('\n'));
        const cur = currentAcademy(t, enabled);
        ALL_ACADEMY.forEach((i) => {
            const [name = '', status = ''] = names[i];
            const open = !!enabled[`btnAcAcademy${i}`];
            const row = rect(left + 8, top + 50 + i * 58, cw - 16, 50);
            tapCard(out, `EnrollAcademy${i}`, `btnAcAcademy${i}`, row,
                { fill: open ? SKIN.mint : SKIN.panel, edge: i === cur ? SKIN.teal : SKIN.white, line: i === cur ? 6 : 3, radius: 24 }, open);
            out.push({ k: 'image', path: ACADEMY_ENROLL_CARD_ART[i], framed: true, bright: open ? 1 : 0.55, x: row.x + 6, y: row.y + 7, w: 46, h: 36 });
            // 開放：名稱單行置中；未開放：名稱在上、「即將開放」在下（整列寬，免得字縮小）
            if (open) {
                txt(out, name, FONT, SKIN.tealDeep, rect(row.x + 60, row.y + 4, row.w - 70, 42), { align: 'left', wrap: true });
            } else {
                out.push({ k: 'shape', color: SKIN.slate, paths: LOCK, ...rect(row.x + row.w - 26, row.y + 14, 16, 16) });
                txt(out, name, FONT, SKIN.dim, rect(row.x + 60, row.y + 1, row.w - 96, 24), { align: 'left', wrap: true });
                txt(out, status, FONT, SKIN.dim, rect(row.x + 60, row.y + 25, row.w - 96, 24), { align: 'left', wrap: true });
            }
        });
        button(out, { name: 'EnrollListClose', action: 'academyListClose', paint: BUTTON.white, label: T('list_close'), size: FONT, x: left, y: Yb(664), w: cw, h: TAP });
        return { frame: f, items: out, avatars, badges };
    }

    // ── 學員半身像：上緣 y130，下緣藏在名牌後（裁到腰），寬 350 ──
    const plateH = 66;
    const plateY = Yb(432);
    const heroTop = Yt(130);
    const heroH = plateY - heroTop;
    out.push({ k: 'image', path: '', bright: 1, x: left, y: heroTop, w: cw, h: heroH, clip: true, portrait: { id: data.student.artId, cover: true, x: left, y: heroTop, w: cw, h: heroH } });
    if (enabled.btnAcPrevChild) {
        const ay = plateY - 64;
        button(out, { name: 'EnrollPrev', action: 'btnAcPrevChild', paint: BUTTON.white, icon: 'left', x: left, y: ay, w: TAP, h: TAP });
        button(out, { name: 'EnrollNext', action: 'btnAcNextChild', paint: BUTTON.white, icon: 'right', x: left + cw - TAP, y: ay, w: TAP, h: TAP });
    }

    // ── 名牌：名字＋1/2、五圍一排 ──
    card(out, rect(left, plateY, cw, plateH), { ...CARD, radius: 36 });
    const pager = data.vm.childCount > 1 ? t.acEnrollPager ?? '' : '';
    txt(out, t.acEnrollChild ?? '', 21, SKIN.ink, rect(left + 14, plateY + 5, cw - 28 - (pager ? 64 : 0), 28), { align: pager ? 'left' : 'center' });
    txt(out, pager, FONT, SKIN.dim, rect(left + cw - 74, plateY + 7, 60, 24), { align: 'right' });
    const statW = (cw - 16) / STATS.length;
    STATS.forEach((stat, i) => {
        const sx = left + 8 + i * statW;
        out.push({ k: 'dot', color: SKIN.stat[stat], ...rect(sx + 6, plateY + 36, 24, 24) });
        out.push(...glyph(stat as GlyphName, rect(sx + 10, plateY + 40, 16, 16), SKIN.white, 0.12));
        txt(out, String(data.vm.child!.stats[stat]), 20, SKIN.ink, rect(sx + 34, plateY + 36, statW - 36, 24), { align: 'left' });
    });

    // ── 學院一列：縮圖＋名稱＋「更換 ›」（開清單） ──
    const acY = Yb(506);
    const names = ALL_ACADEMY.map((i) => (t[`acAcademyLabel${i}`] ?? '').replace(/^[▶>]\s*/, '').split('\n'));
    const cur = currentAcademy(t, enabled);
    tapCard(out, 'EnrollAcademyChange', 'academyList', rect(left, acY, cw, 48), { ...CARD, radius: 24 }, true);
    out.push({ k: 'image', path: ACADEMY_ENROLL_CARD_ART[cur], framed: true, bright: 1, x: left + 8, y: acY + 6, w: 44, h: 36 });
    txt(out, names[cur][0] ?? '', 18, SKIN.ink, rect(left + 60, acY + 6, cw - 150, 36), { align: 'left', wrap: true });
    txt(out, `${T('change_academy')} ›`, FONT, SKIN.teal, rect(left + cw - 90, acY + 6, 82, 36), { align: 'right' });

    // ── 教官三槽一列（空位顯示「＋」） ──
    const mentorY = Yb(562);
    const mentorH = 94;
    card(out, rect(left, mentorY, cw, mentorH));
    txt(out, T('mentor_label'), FONT, SKIN.dim, rect(left + 10, mentorY + 36, 52, 22), { align: 'left' });
    const slots = [0, 1, 2, 3].filter((i) => actives[`btnAcMentor${i}`]);
    const cellW = (cw - 78) / Math.max(1, slots.length);
    const size = 56;
    slots.forEach((i, k) => {
        const cellX = left + 70 + k * cellW;
        const cell = rect(cellX + 4, mentorY + 6, cellW - 8, 82);
        const mentor = data.vm.mentors[i];
        tapCard(out, `EnrollMentor${i}`, `btnAcMentor${i}`, cell,
            { fill: mentor?.name ? SKIN.mint : '#eef4f6', edge: SKIN.white, line: 3, radius: 28 }, !!enabled[`btnAcMentor${i}`]);
        const d = rect(cell.x + (cell.w - size) / 2, cell.y + 2, size, size);
        // 缺頭像圖時露出名字首字
        out.push({ k: 'dot', color: mentor?.name ? SKIN.teal : SKIN.track, ...d });
        txt(out, mentor?.name ? mentor.name.charAt(0) : '＋', 24, mentor?.name ? SKIN.white : SKIN.dim, d);
        const art = data.mentorArt[i];
        if (art) avatars.push({ x: d.x, y: d.y, size, info: art });
        const label = mentor?.name ?? (t[`acMentorLabel${i}`] ?? '').split('\n').pop() ?? '';
        txt(out, label, FONT, SKIN.ink, rect(cell.x + 2, cell.y + size + 4, cell.w - 4, 20));
        if (mentor?.isAncestor) {
            const tag = T('ancestor_tag');
            const tw = Math.min(cell.w - 4, uxTextWidth(tag, FONT) + 10);
            badges.push({ k: 'box', style: 'paper', paint: flat(SKIN.gold), ...rect(cell.x + 1, cell.y - 3, tw, 22) });
            txt(badges, tag, FONT, SKIN.ink, rect(cell.x + 1, cell.y - 3, tw, 22));
        }
    });

    // ── 控制一列：控制模式（⇄）＋課程偏向（有偏向時靠右） ──
    const controlY = Yb(664);
    const bias = !!actives.btnAcEnrollBias;
    const modeW = bias ? (cw - GAP) * 0.6 : cw;
    button(out, { name: 'EnrollMode', action: 'btnAcEnrollMode', paint: BUTTON.white, label: t.acEnrollModeLabel ?? '', size: FONT, wrap: true, disabled: !enabled.btnAcEnrollMode, x: left, y: controlY, w: modeW, h: TAP });
    // 切換圖示（⇄）：程式畫兩道反向箭頭，靠右
    const swapR = rect(left + modeW - 34, controlY + (TAP - 18) / 2, 22, 18);
    out.push({ k: 'shape', color: SKIN.teal, paths: SWAP_TOP, stroke: 2.5, ...swapR });
    out.push({ k: 'shape', color: SKIN.teal, paths: SWAP_BOTTOM, stroke: 2.5, ...swapR });
    if (bias) {
        const stat = data.vm.courseBias?.stat;
        const label = stat ? T('bias_short', lookupStat(lookup, stat)) : T('bias_none_short');
        button(out, { name: 'EnrollBias', action: 'btnAcEnrollBias', paint: BUTTON.blue, label, size: FONT, wrap: true, x: left + modeW + GAP, y: controlY, w: cw - modeW - GAP, h: TAP });
    }

    return { frame: f, items: out, avatars, badges };
}

const STAT_FALLBACK: Readonly<Record<string, string>> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };
function lookupStat(lookup: AcademyFlowTextLookup, stat: string): string {
    const key = `ui.stat.${stat}`;
    const found = lookup(key);
    return found === key ? STAT_FALLBACK[stat] ?? stat : found;
}
