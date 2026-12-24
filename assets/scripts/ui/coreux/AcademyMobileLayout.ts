// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）；稿件 A（選課）、C（事件）
/**
 * AcademyMobileLayout — 學府修業主畫面的手機直式版面（純 TS，不依賴 cc，可單元測試）。
 *
 * 只有「直式且旗標開且有手機版資料」才用（見 academyMobileEligible）；其餘情況回到 AcademySessionLayout。
 * 構圖：上排資訊、中央學員大立繪（背後是所選課程的場景）、右側陪練 Q 頭、五圍列、底部五顆圓鈕、最下排功能鈕。
 * 選課兩下制：第一下 course:<stat> 選取，再按同一顆或「決定」才送 train。
 * 所有文字用 ui.academy.mobile.* 鍵查語系，查不到用中文備援。
 */
import { uxFitText, uxFrame, uxTextWidth, type UxFrame, type UxHead, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';
import { sessionText, type AcademySessionExtra, type AcademySessionPageView, type SessionCourseInput, type SessionTextLookup } from './AcademySessionPageModel';
import { entrySub, fitOneLineSize, sessionClip } from './AcademySessionLayout';
import type { AcademyMobileData, AcademyStatKey, MobileCourse, MobileMentor } from './AcademyMobileTypes';

/** 圖路徑來源（正式用 AcademyMobileArt；測試可塞假的） */
export interface MobileArt {
    sceneOf(stat: AcademyStatKey): string[];
    courseIconOf(stat: AcademyStatKey): string[];
    studentHeroOf(id: string, target?: { gender?: string | null; age?: number | null }): string[];
    studentShadowOf(target?: { gender?: string | null; age?: number | null }): string;
    studentHeadOf(id: string): string[];
}

export interface AcademyMobileOptions {
    art: MobileArt;
    lookup: SessionTextLookup;
    /** 選單（外出、食堂、夏訓、學識帳本）是否展開 */
    menuOpen: boolean;
    /** 上課演出播放中：先不顯示結算彈窗 */
    hidePanel: boolean;
}

/** 蓄勢爆發的動態錨點：重畫時由 AcademyMobileFx 對應節點；蓄勢中的陪練頭像也由它畫（會晃動），UxPainter 不畫這一顆 */
export interface MobileFxAnchor { key: string; kind: 'column' | 'mini'; x: number; y: number; w: number; h: number; head?: UxHead }
/** 重要元素的位置（測試用：不重疊、不出界） */
export interface MobileRegion { name: string; rect: UxRect }
export interface AcademyMobileScreen { frame: UxFrame; items: UxItem[]; fx: MobileFxAnchor[]; regions: MobileRegion[] }

export { MOBILE_STAT_COLOR } from './AcademyMobilePalette';
import { MOBILE_STAT_COLOR, PALETTE_BOND, PALETTE_BAR_TRACK, PALETTE_ENERGY_LOW, PALETTE_ENERGY_OK, PALETTE_FX_TEXT, PALETTE_TITLE_BAR, PALETTE_TITLE_TEXT } from './AcademyMobilePalette';

/** 稿件 A 的卡片樣式：米色紙底、深褐框（圓角與框線是 UxStyle 單位，直式除以 2） */
const INK_EDGE = '#3f2618';
const CARD: UxPaintSpec = { fill: '#f7ecd0', edge: INK_EDGE, line: 6, radius: 22 };
const CARD_ON: UxPaintSpec = { fill: '#fff6c9', edge: '#d98a14', line: 8, radius: 22 };
const CARD_GOLD: UxPaintSpec = { fill: '#fff0b8', edge: INK_EDGE, line: 6, radius: 22 };
/** 標題列（課程斜角色帶）：深墨底，字用米白（色票在 AcademyMobilePalette） */
const RIBBON: UxPaintSpec = { fill: PALETTE_TITLE_BAR, edge: PALETTE_TITLE_TEXT, line: 3, radius: 0 };
const BUBBLE: UxPaintSpec = { fill: '#fbf0d6', edge: '#c29445', line: 6, radius: 20 };
const BTN_CREAM = { ...CARD, radius: 28, text: '#38230f' };
const BTN_RED = { fill: '#b33526', edge: INK_EDGE, line: 6, radius: 24, text: '#fff6e0' };
const BTN_GREEN = { fill: '#5ca83a', edge: '#2c4f17', line: 6, radius: 28, text: '#ffffff' };
const BTN_GOLD = { fill: '#f0bd3e', edge: INK_EDGE, line: 6, radius: 20, text: '#3a2208' };
/** 頭部以上留給資訊列與課名色帶：大立繪頂端落在畫面高度的這個比例 */
const HERO_TOP = 0.2;

const PAD = 8;
/** 按鈕高（設計單位）：360x640 矮機型換算約 0.89 螢幕像素／單位，68 單位 ≈ 60 螢幕像素以上 */
const TAP = 68;
const FONT = 14;
/** 按鈕字級（設計單位）：360x640 約 16 螢幕像素 */
const BTN_FONT = 16;

/** 要不要用手機版：直式且有手機版資料，而且沒有只有舊版面才畫得出的覆蓋面板（商店、帳本選單、外出結果、說明、清談手牌） */
export function academyMobileEligible(portrait: boolean, ex: AcademySessionExtra | undefined, helpOpen: boolean, flagOn: boolean): boolean {
    if (!flagOn || !portrait || !ex || !ex.mobile || helpOpen) return false;
    if (ex.shop || ex.menu || ex.outingResult) return false;
    if (ex.panel && (ex.panel.cards?.length ?? 0) > 0) return false;
    return true;
}

function rectOf(x: number, y: number, w: number, h: number): UxRect { return { x, y, w, h }; }

function txt(out: UxItem[], text: string, size: number, color: 'cream' | 'dim' | 'hi' | 'ink' | 'brown' | 'red', r: UxRect, o: { bold?: boolean; align?: 'left' | 'center' | 'right'; wrap?: boolean } = {}): void {
    if (!text) return;
    out.push({ k: 'text', text, size, color, bold: o.bold, align: o.align ?? 'center', wrap: o.wrap, x: r.x, y: r.y, w: r.w, h: r.h });
}

export function academyMobileScreen(
    width: number, height: number, view: AcademySessionPageView, ex: AcademySessionExtra, mobile: AcademyMobileData,
    insets: UxInsets, opts: AcademyMobileOptions,
): AcademyMobileScreen {
    const f = uxFrame(width, height, insets);
    const T = (key: string, fallback: string, ...args: (string | number)[]): string => sessionText(opts.lookup, `ui.academy.mobile.${key}`, fallback, ...args);
    const out: UxItem[] = [];
    const fx: MobileFxAnchor[] = [];
    const regions: MobileRegion[] = [];
    const reg = (name: string, r: UxRect): void => { regions.push({ name, rect: r }); };
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;

    const selected: SessionCourseInput | undefined = ex.courses.find((c) => c.selected);
    const selStat = (selected?.stat as AcademyStatKey | undefined) ?? null;
    const course = (stat: string): MobileCourse | undefined => mobile.courses.find((c) => c.stat === stat);
    const selCourse = selStat ? course(selStat) : undefined;

    // 判斷這一刻有沒有面板：確認結算是矮卡（底部），事件、祈禱、打斷是大卡
    const panel = opts.hidePanel ? null : ex.panel;
    const panelKind: 'none' | 'confirm' | 'big' = !panel ? 'none' : panel.buttons.some((b) => b.action === 'confirm') ? 'confirm' : 'big';

    // ── 底圖：所選課程的場景，再疊學員大立繪 ──
    const sceneStat: AcademyStatKey = selStat ?? 'str';
    // 還沒選課（含結算後）用學府庭院：就是場景清單最後的備援圖
    const scenes = selStat ? opts.art.sceneOf(sceneStat) : opts.art.sceneOf(sceneStat).slice(-1);
    out.push({ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h });
    out.push({ k: 'image', x: 0, y: 0, w: f.w, h: f.h, bright: 0.9, ...imageOf(scenes) });

    // 事件／祈禱／打斷：大面板走稿件 C 的版型，整頁另排
    if (panelKind === 'big' && panel) {
        eventScreen(out, regions, f, mobile, panel, opts, T);
        return { frame: f, items: out, fx, regions };
    }

    // ── 由下往上排：最下排 → 決定 → 圓鈕 → 失敗率 → 五圍列 ──
    const barH = 60;
    const barY = sy + sh - 6 - barH;
    const decideH = 48;
    const decideY = barY - 4 - decideH;
    const SEL_D = 96;
    const SMALL_D = Math.min(68, Math.floor((sw - 12 - SEL_D - 4 * 5) / 4));
    const circleTop = decideY - 4 - SEL_D;
    /** 沒選中的圓鈕位置較低（稿件 A：選中的那顆浮高） */
    const smallTop = circleTop + 40;
    const failH = 26;
    const failY = circleTop - 5 - failH;
    const statH = 64;
    const statY = failY - 4 - statH;
    const chipH = 30;
    const chipY = statY - chipH;

    // 頂端資訊列：左邊回合牌跨兩排；中間目標＋精力條；右邊 ？返回＋心情
    const top = sy + 4;
    const rowH = 56;
    const row2Y = top + rowH + 4;
    const row2H = 24;
    const headH = row2Y + row2H - top;
    // 窄機型把兩側收窄，目標兩行才放得下
    const narrow = sw < 380;
    const tagW = narrow ? 62 : 70;
    const backW = narrow ? 52 : 56;
    const backX = sx + sw - PAD - backW;
    const helpW = narrow ? 44 : 52;
    const helpX = backX - 4 - helpW;
    const goalX = sx + PAD + tagW + 6;
    const goalW = helpX - 6 - goalX;
    out.push({ k: 'box', style: 'paper', paint: CARD, ...rectOf(sx + PAD, top, tagW, headH) });
    out.push({ k: 'box', style: 'tag', ...rectOf(sx + PAD + 3, top + 3, tagW - 6, 22) });
    txt(out, T('rounds_left', '剩餘回合'), FONT, 'cream', rectOf(sx + PAD, top + 5, tagW, 18), { bold: true });
    txt(out, String(mobile.turnsLeft), 36, 'ink', rectOf(sx + PAD, top + 30, tagW, headH - 36), { bold: true });
    reg('turn', rectOf(sx + PAD, top, tagW, headH));

    out.push({ k: 'box', style: 'paper', paint: CARD, ...rectOf(goalX, top, goalW, rowH) });
    const goalAll = (ex.goalLines ?? []).map((g) => g.text).join('\n');
    const goalFirst = (ex.goalLines ?? [])[0]?.text ?? '';
    const gw = goalW - 12;
    const fitAll = uxFitText(goalAll, gw, rowH - 8, 15, FONT);
    const two = goalTwoLines(goalFirst);
    const twoFits = !!two && uxFitText(two, gw, rowH - 8, 15, FONT).fits;
    const goalText = fitAll.fits ? goalAll : twoFits ? two : sessionClip(goalFirst, FONT, gw * 2 - FONT);
    if (goalText) {
        const fit = uxFitText(goalText, gw, rowH - 8, 15, FONT);
        out.push({ k: 'text', text: goalText, size: fit.size, color: 'ink', bold: true, wrap: true, valign: 'middle', align: 'left', x: goalX + 6, y: top + 4, w: gw, h: rowH - 8 });
    }
    reg('goal', rectOf(goalX, top, goalW, rowH));

    out.push({ k: 'button', name: 'MobileHelp', action: 'help', style: 'dark', paint: { ...BTN_CREAM, radius: 24, text: '#b33526' }, label: '？', size: 24, x: helpX, y: top, w: helpW, h: rowH });
    reg('help', rectOf(helpX, top, helpW, rowH));
    out.push({ k: 'button', name: 'MobileBack', action: 'leave', style: 'danger', paint: BTN_RED, label: T('back', '返回'), size: FONT, icon: 'left', x: backX, y: top, w: backW, h: rowH });
    reg('back', rectOf(backX, top, backW, rowH));

    // 第二排：精力條（目標下方）、心情（？返回下方）
    const moodW = backX + backW - helpX;
    const energyW = goalW;
    const ratio = mobile.energyMax > 0 ? Math.max(0, Math.min(1, mobile.energy / mobile.energyMax)) : 0;
    out.push({ k: 'box', style: 'bar', paint: { fill: PALETTE_BAR_TRACK, edge: INK_EDGE, line: 6, radius: 24 }, ...rectOf(goalX, row2Y, energyW, row2H) });
    if (ratio > 0) out.push({ k: 'box', style: 'barFill', paint: { fill: ratio < 0.35 ? PALETTE_ENERGY_LOW : PALETTE_ENERGY_OK, line: 0, radius: 20 }, ...rectOf(goalX + 3, row2Y + 3, Math.max(row2H - 6, (energyW - 6) * ratio), row2H - 6) });
    out.push({ k: 'text', text: `${T('energy', '精力')}　${mobile.energy}/${mobile.energyMax}`, size: FONT, color: 'cream', tint: '#ffffff', outline: INK_EDGE, bold: true, align: 'left', x: goalX + 10, y: row2Y + 2, w: energyW - 14, h: row2H - 4 });
    reg('energy', rectOf(goalX, row2Y, energyW, row2H));
    if (ex.mood) {
        const mx = sx + sw - PAD - moodW;
        out.push({ k: 'box', style: 'paper', paint: CARD, ...rectOf(mx, row2Y, moodW, row2H) });
        out.push({ k: 'icon', group: 'mood', key: ex.mood.id, x: mx + 6, y: row2Y + 2, w: row2H - 4, h: row2H - 4 });
        txt(out, sessionClip(ex.mood.label, FONT, moodW - row2H - 10), FONT, 'ink', rectOf(mx + row2H + 4, row2Y + 2, moodW - row2H - 8, row2H - 4), { bold: true, align: 'left' });
        reg('mood', rectOf(mx, row2Y, moodW, row2H));
    }
    const headerBottom = row2Y + row2H + 6;

    // 學員大立繪：頭頂約在畫面兩成高，往下鋪到底（下半身被五圍與圓鈕蓋住）
    const heroTop = Math.max(headerBottom, sy + sh * HERO_TOP);
    out.push(studentImage(opts.art, mobile, rectOf(sx, heroTop, sw, Math.max(1, barY + barH - heroTop))));

    // 所選課的斜角色帶（圖示、課名、蓄勢爆發）與台詞泡泡
    let bannerBottom = headerBottom;
    if (selCourse && selStat) {
        const sub = selCourse.burst ? T('burst', '蓄勢爆發') : '';
        const bh = 48;
        const slant = 20;
        const iconS = 34;
        const tx = sx + 12 + iconS + 10;
        const textW = Math.ceil(Math.max(uxTextWidth(selCourse.name, 22), uxTextWidth(sub, FONT)));
        const bw = Math.min(236, Math.max(168, tx - sx + textW + slant + 16));
        out.push({ k: 'box', style: 'tag', paint: RIBBON, slant, ...rectOf(sx, headerBottom, bw, bh) });
        out.push({ k: 'box', style: 'paper', paint: CARD, ...rectOf(sx + 10, headerBottom + 5, iconS + 4, iconS + 4) });
        out.push({ k: 'image', bright: 1, fit: 'contain', ...rectOf(sx + 12, headerBottom + 7, iconS, iconS), ...imageOf(opts.art.courseIconOf(selStat)) });
        txt(out, selCourse.name, 22, 'cream', rectOf(tx, headerBottom + (sub ? 3 : 9), textW + 4, 28), { bold: true, align: 'left' });
        txt(out, sub, FONT, 'hi', rectOf(tx, headerBottom + 29, textW + 4, 17), { bold: true, align: 'left' });
        reg('banner', rectOf(sx, headerBottom, bw, bh));
        bannerBottom = headerBottom + bh;
    }
    if (view.dialogue) {
        const bw = Math.min(172, Math.round(sw * 0.44));
        const fit = uxFitText(view.dialogue, bw - 20, 66, 16, FONT);
        const bh = Math.min(fit.height, 66) + 18;
        // 靠臉旁邊，但不壓到五圍上方的數字
        const by = Math.max(bannerBottom + 8, Math.min(sy + sh * 0.34, chipY - 6 - bh));
        out.push({ k: 'box', style: 'paper', paint: BUBBLE, tail: 9, ...rectOf(sx + PAD, by, bw, bh) });
        out.push({ k: 'text', text: view.dialogue, size: fit.size, color: 'ink', bold: true, wrap: true, valign: 'middle', align: 'left', x: sx + PAD + 10, y: by + 6, w: bw - 20, h: bh - 12 });
        reg('bubble', rectOf(sx + PAD, by, bw, bh));
    }

    // 右側直排陪練 Q 頭：全部會來的陪練
    const colTop = headerBottom + 10;
    const colBottom = chipY - 4;
    columnHeads(out, fx, regions, mobile.mentors.filter((m) => !m.noHead), sx + sw - 10, colTop, colBottom, T('full', '滿'));

    // 本課 +N（大橘字描白邊，浮在對應能力上方）
    const cellGap = 4;
    const cellW = (sw - PAD * 2 - cellGap * 5) / 6;
    const cellX = (i: number): number => sx + PAD + i * (cellW + cellGap);
    const statIndex = selStat ? mobile.stats.findIndex((s) => s.stat === selStat) : -1;
    if (selCourse && statIndex >= 0 && selCourse.gain > 0) {
        const cw = Math.max(cellW, 64);
        const cx = Math.min(Math.max(cellX(statIndex) + cellW / 2 - cw / 2, sx + PAD), sx + sw - PAD - cw);
        out.push({ k: 'text', text: `+${selCourse.gain}`, size: 28, color: 'hi', tint: PALETTE_FX_TEXT, outline: INK_EDGE, bold: true, align: 'center', x: cx, y: chipY, w: cw, h: chipH });
        reg('gain', rectOf(cx, chipY, cw, chipH));
    }
    // 五圍列：米色卡（課色標題、大等第、數值），最右是學識點
    mobile.stats.forEach((s, i) => {
        const on = s.stat === selStat;
        const r = rectOf(cellX(i), statY, cellW, statH);
        out.push({ k: 'box', style: on ? 'rowOn' : 'row', paint: on ? CARD_ON : CARD, ...r });
        out.push({ k: 'text', text: s.name, size: FONT, color: 'ink', tint: MOBILE_STAT_COLOR[s.stat], bold: true, align: 'center', x: r.x, y: r.y + 3, w: r.w, h: 18 });
        txt(out, s.grade, 24, 'ink', rectOf(r.x, r.y + 20, r.w, 26), { bold: true });
        txt(out, mobile.statCap > 0 ? `${s.value}/${mobile.statCap}` : String(s.value), FONT, 'ink', rectOf(r.x + 1, r.y + 44, r.w - 2, 18), { bold: true });
        reg(`stat${i}`, r);
    });
    {
        const r = rectOf(cellX(5), statY, cellW, statH);
        out.push({ k: 'box', style: 'paper', paint: CARD_GOLD, ...r });
        txt(out, T('knowledge', '學識點'), FONT, 'ink', rectOf(r.x, r.y + 6, r.w, 20), { bold: true });
        txt(out, String(mobile.knowledge), 24, 'ink', rectOf(r.x, r.y + 28, r.w, 30), { bold: true });
        reg('knowledge', r);
    }

    // 確認結算的矮卡會蓋住圓鈕、決定、最下排：這些不畫也不收點擊（卡片關掉後才回來）
    const sheet = panelKind === 'confirm';
    // 五顆圓鈕
    const circles = sheet ? [] : ex.courses;
    const totalW = circles.reduce((a, c) => a + (c.selected ? SEL_D : SMALL_D), 0);
    const gap = Math.max(2, (sw - 12 - totalW) / Math.max(1, circles.length - 1));
    let cx0 = sx + 6;
    let selCenterX = 0;
    circles.forEach((c, i) => {
        const d = c.selected ? SEL_D : SMALL_D;
        const mc = course(c.stat ?? '');
        const stat = (c.stat ?? 'str') as AcademyStatKey;
        const r = rectOf(cx0, c.selected ? circleTop : smallTop, d, d);
        const midX = cx0 + d / 2;
        if (c.selected) {
            selCenterX = midX;
            out.push({ k: 'dot', color: '#ffd23f', ...rectOf(r.x - 4, r.y - 4, d + 8, d + 8) });
        }
        // 白邊
        out.push({ k: 'dot', color: '#fff6e0', ...r });
        out.push({ k: 'dot', color: c.enabled ? MOBILE_STAT_COLOR[stat] : '#5a4d40', ...rectOf(r.x + 3, r.y + 3, d - 6, d - 6) });
        const iconS = Math.round(d * 0.4);
        out.push({
            k: 'image', bright: 1, fit: 'contain', ...rectOf(midX - iconS / 2, r.y + d * 0.09, iconS, iconS),
            ...imageOf(opts.art.courseIconOf(stat)),
        });
        const nameSize = c.selected ? 18 : FONT;
        out.push({ k: 'text', text: mc?.name ?? c.label, size: nameSize, color: 'cream', tint: '#ffffff', outline: INK_EDGE, bold: true, align: 'center', x: r.x, y: r.y + d * 0.09 + iconS, w: d, h: nameSize + 5 });
        if (mc) out.push({ k: 'text', text: `+${mc.gain}`, size: c.selected ? 17 : FONT, color: 'hi', outline: INK_EDGE, bold: true, align: 'center', x: r.x, y: r.y + d * 0.09 + iconS + nameSize + 3, w: d, h: FONT + 5 });
        // 來這堂課的陪練小頭像
        const mentors = (mc?.mentors ?? []).filter((m) => !m.noHead).slice(0, 2);
        const hs = c.selected ? 30 : 24;
        mentors.forEach((m, j) => {
            const hr = rectOf(r.x + d - hs + 2 - j * (hs - 4), r.y - 8 + j * 3, hs, hs);
            const head: UxHead = { k: 'head', id: m.id, hideIfMissing: true, ...hr };
            if (m.burst) fx.push({ key: `mini:${stat}:${j}:${m.id}`, kind: 'mini', ...hr, head });
            else out.push(head);
        });
        if (c.enabled) {
            out.push({ k: 'image', path: '', bright: 1, ...r, action: c.selected ? 'train' : c.action });
        }
        reg(`course${i}`, rectOf(r.x - (c.selected ? 4 : 0), r.y - (c.selected ? 4 : 0), d + (c.selected ? 8 : 0), d + (c.selected ? 4 : 0)));
        cx0 += d + gap;
    });

    // 失敗率（選中圓鈕上方）與「決定」（下方）
    if (sheet) {
        // 矮卡接手
    } else if (selCourse && selected) {
        const label = `${T('fail_rate', '失敗率')} ${selCourse.failPct}%`;
        const fw = Math.ceil(uxTextWidth(label, 15)) + 22;
        const fxp = Math.min(Math.max(selCenterX - fw / 2, sx + PAD), sx + sw - PAD - fw);
        const risky = selCourse.failPct >= 10;
        out.push({ k: 'box', style: risky ? 'tag' : 'badge', paint: { fill: risky ? '#c23a2b' : '#2f5f9e', edge: '#fff6e0', line: 5, radius: 26 }, ...rectOf(fxp, failY, fw, failH) });
        txt(out, label, 15, 'cream', rectOf(fxp, failY + 3, fw, failH - 5), { bold: true });
        reg('fail', rectOf(fxp, failY, fw, failH));
        const dw = SEL_D + 4;
        const dx = Math.min(Math.max(selCenterX - dw / 2, sx + 4), sx + sw - 4 - dw);
        out.push({ k: 'button', name: 'MobileDecide', action: 'train', style: 'gold', paint: BTN_GOLD, label: T('confirm', '決定'), size: 20, mark: 'check', disabled: !view.train.enabled, x: dx, y: decideY, w: dw, h: decideH });
        reg('decide', rectOf(dx, decideY, dw, decideH));
    } else {
        out.push({ k: 'text', text: T('pick_hint', '點選一堂課，再按一次開始上課'), size: 15, color: 'cream', outline: INK_EDGE, bold: true, align: 'center', x: sx + PAD, y: decideY + 6, w: sw - PAD * 2, h: decideH - 12 });
    }

    // 最下排：選單、商店、休息（常用在右下，綠色）
    const shopOn = ex.shopEntry.visible;
    if (!sheet) {
        const bw1 = 98;
        const restW = sw - PAD * 2 - bw1 - 6 - (shopOn ? bw1 + 6 : 0);
        out.push({ k: 'button', name: 'MobileMenu', action: 'menu', style: 'row', paint: BTN_CREAM, label: T('menu', '選單'), size: 18, x: sx + PAD, y: barY, w: bw1, h: barH });
        reg('menu', rectOf(sx + PAD, barY, bw1, barH));
        let bx = sx + PAD + bw1 + 6;
        if (shopOn) {
            out.push({ k: 'button', name: 'MobileShop', action: 'shop', style: 'row', paint: BTN_CREAM, label: T('shop', '商店'), size: 18, disabled: !ex.shopEntry.enabled, x: bx, y: barY, w: bw1, h: barH });
            reg('shop', rectOf(bx, barY, bw1, barH));
            bx += bw1 + 6;
        }
        out.push({ k: 'button', name: 'MobileRest', action: 'rest', style: 'row', paint: BTN_GREEN, label: view.rest.label, size: 20, disabled: !view.rest.enabled, x: bx, y: barY, w: restW, h: barH });
        reg('rest', rectOf(bx, barY, restW, barH));
    }

    // 疊層（確認結算矮卡、選單）開著：底下的按鈕、點圖、區域全部拿掉，只留疊層自己的可點項
    if (panelKind === 'confirm' && panel) {
        stripUnderlying(out, regions);
        confirmSheet(out, regions, panel, mobile, circleTop - 4, barY + barH, sx, sw, opts.art);
    } else if (opts.menuOpen) {
        stripUnderlying(out, regions);
        menuSheet(out, regions, ex, f, barY, sx, sw, T('menu', '選單'), T('menu_close', '關閉'));
    }
    return { frame: f, items: out, fx, regions };
}

/**
 * 「下一個目標：期中考評（第 18 回合）　還剩 17 回合」放不下時改成兩行：
 * 第一行去掉冒號前的標頭與括號內的空格，第二行是倒數。不是這種格式回空字串。
 */
export function goalTwoLines(goal: string): string {
    const [title, left] = goal.split('　');
    if (!left) return '';
    const name = title.slice(title.search(/[：:]/) + 1).trim().replace(/（第 (\d+) 回合）/, '（第$1回合）');
    return `${name}\n${left}`;
}

/** 圖路徑候選換成 UxImage 欄位 */
function imageOf(paths: string[]): { path: string; alts?: string[] } {
    return paths.length > 0 ? { path: paths[0], ...(paths.length > 1 ? { alts: paths.slice(1) } : {}) } : { path: '' };
}

/** 學生大圖：學員圖 → 本人立繪 → 壓暗的剪影底圖 */
function studentImage(art: MobileArt, mobile: AcademyMobileData, r: UxRect): UxItem {
    const target = { gender: mobile.studentGender, age: mobile.studentAge };
    const paths = art.studentHeroOf(mobile.studentArtId ?? mobile.studentId, target);
    return { k: 'image', ...imageOf(paths), bright: 1, fit: 'hero', shadowPath: art.studentShadowOf(target), ...r };
}

/** 名牌上的學生小頭像：有本人頭像才畫 */
function studentPlate(art: MobileArt, mobile: AcademyMobileData, r: UxRect): UxItem[] {
    const paths = art.studentHeadOf(mobile.studentArtId ?? mobile.studentId);
    return paths.length > 0 ? [{ k: 'image', ...imageOf(paths), bright: 1, ...r }] : [];
}

/** 右側直排陪練 Q 頭：高度不夠時縮小到 34，再不夠只畫放得下的並標「+N」 */
function columnHeads(
    out: UxItem[], fx: MobileFxAnchor[], regions: MobileRegion[], mentors: readonly MobileMentor[],
    rightX: number, top: number, bottom: number, fullText: string,
): void {
    if (mentors.length === 0) return;
    const avail = Math.max(0, bottom - top);
    const gaugeH = 16;
    const slotOf = (head: number): number => head + 4 + gaugeH + 6;
    let head = 52;
    while (head > 34 && slotOf(head) * mentors.length > avail) head--;
    const slot = slotOf(head);
    let n = Math.min(mentors.length, Math.floor(avail / slot));
    let moreH = 0;
    if (n < mentors.length) { n = Math.max(0, Math.min(n, Math.floor((avail - 20) / slot))); moreH = 20; }
    const x = rightX - head;
    for (let i = 0; i < n; i++) {
        const m = mentors[i];
        const y = top + i * slot;
        // 頭像圖載到才畫（圓盤與性別圈一起）；載不到就留空，不畫灰影
        const item: UxHead = { k: 'head', id: m.id, hideIfMissing: true, x, y, w: head, h: head };
        if (m.burst) fx.push({ key: `col:${i}:${m.id}`, kind: 'column', x, y, w: head, h: head, head: item });
        else out.push(item);
        if (m.specialty) {
            out.push({ k: 'dot', color: '#f7ecd0', x: x - 8, y: y - 4, w: 24, h: 24 });
            out.push({ k: 'dot', color: MOBILE_STAT_COLOR[m.specialty], x: x - 6, y: y - 2, w: 20, h: 20 });
            out.push({ k: 'icon', group: 'stat', key: m.specialty, x: x - 4, y: y, w: 16, h: 16 });
        }
        const gy = y + head + 4;
        if (m.bond >= 100) {
            out.push({ k: 'box', style: 'badge', x, y: gy, w: head, h: gaugeH });
            txt(out, fullText, FONT, 'ink', rectOf(x, gy - 1, head, gaugeH + 2), { bold: true });
        } else {
            out.push({ k: 'box', style: 'bar', paint: { fill: PALETTE_BAR_TRACK, edge: INK_EDGE, line: 3, radius: 6 }, x, y: gy + 3, w: head, h: 10 });
            const fill = Math.max(6, (head - 4) * (m.bond / 100));
            out.push({ k: 'box', style: 'barFill', paint: { fill: PALETTE_BOND, line: 0, radius: 4 }, x: x + 2, y: gy + 5, w: fill, h: 6 });
        }
    }
    const used = n * slot;
    if (n > 0) regions.push({ name: 'heads', rect: rectOf(x - 8, top - 4, head + 11, used + moreH) });
    if (moreH > 0 && n < mentors.length) {
        out.push({ k: 'text', text: `+${mentors.length - n}`, size: FONT, color: 'cream', outline: '#3f2618', bold: true, align: 'center', x, y: top + used, w: head, h: moreH });
    }
}

// ── 面板：確認結算（矮卡）、事件／祈禱／打斷（大卡，上方是半身立繪） ──

/** 事件／祈禱／打斷的大面板（稿件 C）：左上名牌、右上？與返回、中央半身立繪（cover 置中裁切，不變形）、下方台詞框、全寬選項鈕（左標題、右效果） */
function eventScreen(out: UxItem[], regions: MobileRegion[], f: UxFrame, mobile: AcademyMobileData, panel: NonNullable<AcademySessionExtra['panel']>, opts: AcademyMobileOptions, T: (key: string, fallback: string) => string): void {
    const pad = 12;
    const btnH = TAP;
    const gap = 8;
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const top = sy + 4;
    const backW = 64;
    const backX = sx + sw - PAD - backW;
    const helpX = backX - 4 - TAP;
    // 左上名牌：頭像＋名字
    const nameW = Math.max(TAP * 2, Math.min(200, helpX - 8 - (sx + PAD)));
    out.push({ k: 'box', style: 'panel', ...rectOf(sx + PAD, top, nameW, TAP) });
    out.push(...studentPlate(opts.art, mobile, rectOf(sx + PAD + 4, top + 4, TAP - 8, TAP - 8)));
    txt(out, mobile.studentName, 18, 'cream', rectOf(sx + PAD + TAP, top, nameW - TAP - 8, TAP), { bold: true, align: 'left' });
    // 右上：？與返回（位置維持）
    out.push({ k: 'button', name: 'MobileHelp', action: 'help', style: 'dark', label: '？', size: 22, x: helpX, y: top + 4, w: TAP, h: TAP });
    regions.push({ name: 'help', rect: rectOf(helpX, top + 4, TAP, TAP) });
    out.push({ k: 'button', name: 'MobileBack', action: 'leave', style: 'danger', label: T('back', '返回'), size: BTN_FONT, icon: 'left', x: backX, y: top + 4, w: backW, h: TAP });
    regions.push({ name: 'back', rect: rectOf(backX, top + 4, backW, TAP) });
    // 由下往上排：選項鈕 → 台詞框 → 立繪（立繪的下緣接在台詞框上緣，cover 置中裁切，不變形）
    const nBtn = panel.buttons.length;
    const btnsH = nBtn * btnH + Math.max(0, nBtn - 1) * gap;
    const btnTop = sy + sh - 6 - btnsH;
    const titleH = panel.title ? 24 : 0;
    const fit = uxFitText(panel.body, sw - PAD * 2 - pad * 2, 120, 17, FONT);
    const bodyH = Math.max(40, Math.min(120, fit.height)) + 4;
    const dialogH = pad + titleH + bodyH + pad;
    const dialogY = btnTop - gap - dialogH;
    const heroTop = top + TAP + 8;
    out.push(studentImage(opts.art, mobile, rectOf(sx, heroTop, sw, Math.max(1, dialogY - heroTop))));
    // 下方台詞框
    const dx = sx + PAD;
    const dw = sw - PAD * 2;
    out.push({ k: 'box', style: 'paper', x: dx, y: dialogY, w: dw, h: dialogH });
    out.push({ k: 'image', path: '', bright: 1, x: dx, y: dialogY, w: dw, h: dialogH, action: 'noop' });
    let y = dialogY + pad;
    if (panel.title) {
        out.push({ k: 'text', text: panel.title, size: 17, color: 'red', bold: true, align: 'left', x: dx + pad, y, w: dw - pad * 2, h: titleH });
        y += titleH;
    }
    out.push({ k: 'text', text: panel.body, size: fit.size, color: 'ink', wrap: true, valign: 'top', align: 'left', x: dx + pad, y, w: dw - pad * 2, h: bodyH });
    // 選項：全寬大鈕；有效果欄位才左標題、右效果兩欄，沒有就單欄置中
    let by = btnTop;
    panel.buttons.forEach((b, i) => {
        const effect = b.effect ?? '';
        const leftW = effect ? Math.round(dw * 0.6) : dw - 32;
        const labelAlign = effect ? 'left' : 'center';
        out.push({ k: 'button', name: `MobilePanel${i}`, action: b.action, style: i === 0 ? 'gold' : 'row', label: '', size: 18, disabled: !b.enabled, x: dx, y: by, w: dw, h: btnH });
        out.push({ k: 'text', text: sessionClip(b.label, 18, leftW), size: 18, color: 'ink', bold: true, align: labelAlign, x: dx + 16, y: by + (btnH - 24) / 2, w: leftW, h: 24 });
        if (effect) out.push({ k: 'text', text: effect, size: 15, color: 'ink', bold: true, align: 'right', wrap: true, valign: 'middle', x: dx + 16 + leftW, y: by + 4, w: dw - 32 - leftW, h: btnH - 8 });
        regions.push({ name: `panelBtn${i}`, rect: rectOf(dx, by, dw, btnH) });
        by += btnH + gap;
    });
    regions.push({ name: 'panel', rect: rectOf(dx, dialogY, dw, btnTop + btnsH - dialogY) });
}

/** 結算確認矮卡：米色卡＋左上斜角色帶（學員頭像與名字）＋內文置中＋全寬金鈕 */
function confirmSheet(out: UxItem[], regions: MobileRegion[], panel: NonNullable<AcademySessionExtra['panel']>, mobile: AcademyMobileData, top: number, bottom: number, sx: number, sw: number, art: MobileArt): void {
    const pad = 12;
    const btnH = TAP;
    const ribbonH = 36;
    const x = sx + PAD;
    const w = sw - PAD * 2;
    const h = bottom - top - 2;
    out.push({ k: 'box', style: 'paper', paint: { ...CARD, line: 8, radius: 32 }, x, y: top, w, h });
    out.push({ k: 'image', path: '', bright: 1, x, y: top, w, h, action: 'noop' });
    const rw = Math.min(w - 40, Math.max(150, Math.ceil(uxTextWidth(mobile.studentName, 18)) + 80));
    out.push({ k: 'box', style: 'tag', paint: RIBBON, slant: 16, x, y: top + 10, w: rw, h: ribbonH });
    out.push(...studentPlate(art, mobile, rectOf(x + 8, top + 12, ribbonH - 4, ribbonH - 4)));
    txt(out, mobile.studentName, 18, 'cream', rectOf(x + ribbonH + 12, top + 15, rw - ribbonH - 34, ribbonH - 10), { bold: true, align: 'left' });
    const bodyY = top + 10 + ribbonH + 6;
    const bodyH = top + h - pad - btnH - 8 - bodyY;
    const fit = uxFitText(panel.body, w - pad * 2, bodyH, 17, FONT);
    out.push({ k: 'text', text: panel.body, size: fit.size, color: 'ink', bold: true, wrap: true, valign: 'middle', align: 'center', x: x + pad, y: bodyY, w: w - pad * 2, h: bodyH });
    const b = panel.buttons[0];
    if (b) {
        out.push({ k: 'button', name: 'MobilePanel0', action: b.action, style: 'gold', paint: { ...BTN_GOLD, radius: 28 }, mark: 'check', label: sessionClip(b.label, 20, w - pad * 2 - 60), size: 20, disabled: !b.enabled, x: x + pad, y: top + h - pad - btnH, w: w - pad * 2, h: btnH });
        regions.push({ name: 'panelBtn0', rect: rectOf(x + pad, top + h - pad - btnH, w - pad * 2, btnH) });
    }
    regions.push({ name: 'panel', rect: rectOf(x, top, w, h) });
}

/** 疊層開著時拿掉底下所有可點項（按鈕、帶 action 的圖、點擊區），畫面還看得到但點不到 */
function stripUnderlying(out: UxItem[], regions: MobileRegion[]): void {
    for (let i = out.length - 1; i >= 0; i--) {
        const it = out[i];
        if (it.k === 'button' || (it.k === 'image' && !!it.action)) out.splice(i, 1);
    }
    regions.length = 0;
}

/** 選單：外出、食堂、夏訓、學識帳本（兩欄），點外面或「關閉」收起 */
function menuSheet(out: UxItem[], regions: MobileRegion[], ex: AcademySessionExtra, f: UxFrame, barY: number, sx: number, sw: number, title: string, closeLabel: string): void {
    const entries = (ex.entries ?? []).filter((e) => e.visible);
    const pad = 10;
    const cols = 2;
    const eh = TAP;
    const gap = 6;
    const rows = Math.max(1, Math.ceil(entries.length / cols));
    const h = pad + 24 + gap + rows * eh + (rows - 1) * gap + gap + TAP + pad;
    const x = sx + PAD;
    const w = sw - PAD * 2;
    const y = barY - 4 - h;
    // 點疊層外面（整個畫面）就收起選單
    out.push({ k: 'image', path: '', bright: 1, x: 0, y: 0, w: f.w, h: f.h, action: 'menu' });
    out.push({ k: 'box', style: 'paper', x, y, w, h });
    txt(out, title, 17, 'ink', rectOf(x + pad, y + pad, w - pad * 2, 24), { bold: true, align: 'left' });
    const ew = (w - pad * 2 - gap * (cols - 1)) / cols;
    entries.forEach((e, i) => {
        const ex0 = x + pad + (i % cols) * (ew + gap);
        const ey = y + pad + 24 + gap + Math.floor(i / cols) * (eh + gap);
        const inner = ew - 14;
        const label = fitOneLineSize(e.label, inner, 17, BTN_FONT);
        const sub = e.sub ? entrySub(e, FONT, inner) : null;
        out.push({
            k: 'button', name: `MobileEntry${i}`, action: e.action, style: 'row', label: sessionClip(e.label, label, inner),
            ...(sub ? { sub: sub.text, subSize: sub.size } : {}), size: label, disabled: !e.enabled, x: ex0, y: ey, w: ew, h: eh,
        });
        regions.push({ name: `entry${i}`, rect: rectOf(ex0, ey, ew, eh) });
    });
    const closeY = y + h - pad - TAP;
    out.push({ k: 'button', name: 'MobileMenuClose', action: 'menu', style: 'gold', label: closeLabel, size: 18, x: x + pad, y: closeY, w: w - pad * 2, h: TAP });
    regions.push({ name: 'menuClose', rect: rectOf(x + pad, closeY, w - pad * 2, TAP) });
    regions.push({ name: 'menuPanel', rect: rectOf(x, y, w, h) });
}
