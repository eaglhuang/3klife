// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）；稿件 A（選課）、C（事件）
/**
 * AcademyMobileLayout — 學府修業主畫面的手機直式版面（純 TS，不依賴 cc，可單元測試）。
 *
 * 只有「直式且旗標開且有手機版資料」才用（見 academyMobileEligible）；其餘情況回到 AcademySessionLayout。
 * 構圖：上排資訊、中央學員大立繪（背後是所選課程的場景）、右側陪練 Q 頭、五圍列、底部五顆圓鈕、最下排功能鈕。
 * 選課兩下制：第一下 course:<stat> 選取，再按同一顆或「決定」才送 train。
 * 所有文字用 ui.academy.mobile.* 鍵查語系，查不到用中文備援。
 */
import { uxFitText, uxFrame, uxTextWidth, type UxFrame, type UxHead, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import { sessionText, type AcademySessionExtra, type AcademySessionPageView, type SessionCourseInput, type SessionTextLookup } from './AcademySessionPageModel';
import { entrySub, fitOneLineSize, sessionClip } from './AcademySessionLayout';
import type { AcademyMobileData, AcademyStatKey, MobileCourse, MobileMentor } from './AcademyMobileTypes';

/** 圖路徑來源（正式用 AcademyMobileArt；測試可塞假的） */
export interface MobileArt {
    sceneOf(stat: AcademyStatKey): string[];
    courseIconOf(stat: AcademyStatKey): string[];
    studentHeroOf(id: string): string[];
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

/** 五課圓鈕底色（稿件 A） */
export const MOBILE_STAT_COLOR: Readonly<Record<AcademyStatKey, string>> = {
    str: '#b8382c', lea: '#2f5f9e', int: '#6a4aa3', pol: '#3d7a45', cha: '#d58a1f',
};

const PAD = 8;
const TAP = 48;
const FONT = 14;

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
    const sceneStat: AcademyStatKey = selStat ?? (mobile.courses[0]?.stat ?? 'str');
    const scenes = opts.art.sceneOf(sceneStat);
    out.push({ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h });
    out.push({ k: 'image', x: 0, y: 0, w: f.w, h: f.h, bright: 0.9, ...imageOf(scenes) });

    // 事件／祈禱／打斷：大面板走稿件 C 的版型，整頁另排
    if (panelKind === 'big' && panel) {
        eventScreen(out, regions, f, mobile, panel, opts, T);
        return { frame: f, items: out, fx, regions };
    }

    // ── 由下往上排：最下排 → 決定 → 圓鈕 → 失敗率 → 五圍列 ──
    const barH = 52;
    const barY = sy + sh - 6 - barH;
    const decideH = TAP;
    const decideY = barY - 4 - decideH;
    const SEL_D = 88;
    const SMALL_D = 66;
    const circleTop = decideY - 6 - SEL_D;
    const failH = 26;
    const failY = circleTop - 4 - failH;
    const statH = 64;
    const statY = failY - 4 - statH;
    const chipH = 28;
    const chipY = statY - chipH;

    // 頂端資訊列
    const top = sy + 4;
    const rowH = 56;
    const tagW = 72;
    const backW = 64;
    const backX = sx + sw - PAD - backW;
    const helpX = backX - 4 - TAP;
    const goalX = sx + PAD + tagW + 4;
    const goalW = helpX - 4 - goalX;
    out.push({ k: 'box', style: 'tag', ...rectOf(sx + PAD, top, tagW, rowH) });
    txt(out, T('rounds_left', '剩餘回合'), FONT, 'cream', rectOf(sx + PAD, top + 4, tagW, 18));
    txt(out, String(mobile.turnsLeft), 26, 'cream', rectOf(sx + PAD, top + 22, tagW, 32), { bold: true });
    reg('turn', rectOf(sx + PAD, top, tagW, rowH));

    out.push({ k: 'box', style: 'panel', ...rectOf(goalX, top, goalW, rowH) });
    const goalAll = (ex.goalLines ?? []).map((g) => g.text).join('\n');
    const goalFirst = (ex.goalLines ?? [])[0]?.text ?? '';
    const gw = goalW - 16;
    const fitAll = uxFitText(goalAll, gw, rowH - 8, 15, FONT);
    const goalText = fitAll.fits ? goalAll : sessionClip(goalFirst, FONT, gw * 2 - FONT);
    if (goalText) {
        const fit = uxFitText(goalText, gw, rowH - 8, 15, FONT);
        out.push({ k: 'text', text: goalText, size: fit.size, color: 'cream', wrap: true, valign: 'middle', align: 'left', x: goalX + 8, y: top + 4, w: gw, h: rowH - 8 });
    }
    reg('goal', rectOf(goalX, top, goalW, rowH));

    out.push({ k: 'button', name: 'MobileHelp', action: 'help', style: 'dark', label: '？', size: 22, x: helpX, y: top + 4, w: TAP, h: TAP });
    reg('help', rectOf(helpX, top + 4, TAP, TAP));
    out.push({ k: 'button', name: 'MobileBack', action: 'leave', style: 'danger', label: T('back', '返回'), size: FONT, icon: 'left', x: backX, y: top + 4, w: backW, h: TAP });
    reg('back', rectOf(backX, top + 4, backW, TAP));

    // 第二列：精力條、心情
    const row2Y = top + rowH + 4;
    const row2H = 26;
    const moodW = 104;
    const energyW = sw - PAD * 2 - moodW - 6;
    const ratio = mobile.energyMax > 0 ? Math.max(0, Math.min(1, mobile.energy / mobile.energyMax)) : 0;
    out.push({ k: 'box', style: 'bar', ...rectOf(sx + PAD, row2Y, energyW, row2H) });
    if (ratio > 0) out.push({ k: 'box', style: 'barFill', ...rectOf(sx + PAD + 2, row2Y + 2, Math.max(row2H - 4, (energyW - 4) * ratio), row2H - 4) });
    txt(out, `${T('energy', '精力')}　${mobile.energy}/${mobile.energyMax}`, FONT, 'cream', rectOf(sx + PAD, row2Y + 3, energyW, row2H - 4), { bold: true });
    reg('energy', rectOf(sx + PAD, row2Y, energyW, row2H));
    if (ex.mood) {
        const mx = sx + sw - PAD - moodW;
        out.push({ k: 'box', style: 'panel', ...rectOf(mx, row2Y, moodW, row2H) });
        out.push({ k: 'icon', group: 'mood', key: ex.mood.id, x: mx + 4, y: row2Y + 1, w: row2H - 2, h: row2H - 2 });
        txt(out, sessionClip(ex.mood.label, FONT, moodW - row2H - 8), FONT, 'cream', rectOf(mx + row2H + 2, row2Y + 3, moodW - row2H - 6, row2H - 4), { bold: true, align: 'left' });
        reg('mood', rectOf(mx, row2Y, moodW, row2H));
    }
    const headerBottom = row2Y + row2H + 6;

    // 學員大立繪：頭部到最下排上方，整張放進（不裁切）
    const heroH = barY - headerBottom;
    const heroes = opts.art.studentHeroOf(mobile.studentId);
    if (heroes.length > 0) {
        const hero: UxItem = { k: 'image', path: heroes[0], alts: heroes.slice(1), bright: 1, fit: 'contain', x: sx, y: headerBottom, w: sw, h: Math.max(1, heroH) };
        out.push(hero);
    }

    // 所選課的名牌與台詞泡泡
    let bubbleY = headerBottom + 4;
    if (selCourse) {
        const label = `${selCourse.name}${selCourse.burst ? `　${T('burst', '蓄勢爆發')}` : ''}`;
        const bw = Math.min(196, Math.ceil(uxTextWidth(label, 16) + 24));
        out.push({ k: 'box', style: 'tag', ...rectOf(sx, bubbleY, bw, 32) });
        txt(out, label, 16, 'cream', rectOf(sx + 8, bubbleY + 4, bw - 16, 24), { bold: true, align: 'left' });
        reg('banner', rectOf(sx, bubbleY, bw, 32));
        bubbleY += 32 + 8;
    }
    if (view.dialogue) {
        const bw = Math.min(214, Math.round(sw * 0.56));
        const fit = uxFitText(view.dialogue, bw - 24, 66, 15, FONT);
        const bh = Math.min(fit.height, 66) + 20;
        out.push({ k: 'box', style: 'paper', ...rectOf(sx + PAD, bubbleY, bw, bh) });
        out.push({ k: 'text', text: view.dialogue, size: fit.size, color: 'ink', wrap: true, valign: 'middle', align: 'left', x: sx + PAD + 12, y: bubbleY + 6, w: bw - 24, h: bh - 12 });
        reg('bubble', rectOf(sx + PAD, bubbleY, bw, bh));
    }

    // 右側直排陪練 Q 頭：全部會來的陪練
    const colTop = headerBottom + 4;
    const colBottom = chipY - 4;
    columnHeads(out, fx, regions, mobile.mentors, sx + sw - PAD, colTop, colBottom, T('full', '滿'));

    // 本課 +N（浮在對應能力上方）
    const cellGap = 4;
    const cellW = (sw - PAD * 2 - cellGap * 5) / 6;
    const cellX = (i: number): number => sx + PAD + i * (cellW + cellGap);
    const statIndex = selStat ? mobile.stats.findIndex((s) => s.stat === selStat) : -1;
    if (selCourse && statIndex >= 0 && selCourse.gain > 0) {
        const cw = Math.max(cellW, 56);
        const cx = Math.min(Math.max(cellX(statIndex) + cellW / 2 - cw / 2, sx + PAD), sx + sw - PAD - cw);
        txt(out, `+${selCourse.gain}`, 22, 'hi', rectOf(cx, chipY, cw, chipH), { bold: true });
        reg('gain', rectOf(cx, chipY, cw, chipH));
    }
    // 五圍列：等第與數值、學識點
    mobile.stats.forEach((s, i) => {
        const on = s.stat === selStat;
        const r = rectOf(cellX(i), statY, cellW, statH);
        out.push({ k: 'box', style: on ? 'rowOn' : 'row', ...r });
        txt(out, s.name, FONT, 'dim', rectOf(r.x, r.y + 3, r.w, 18));
        txt(out, s.grade, 22, 'cream', rectOf(r.x, r.y + 20, r.w, 26), { bold: true });
        txt(out, String(s.value), FONT, 'cream', rectOf(r.x, r.y + 44, r.w, 18));
        reg(`stat${i}`, r);
    });
    {
        const r = rectOf(cellX(5), statY, cellW, statH);
        out.push({ k: 'box', style: 'paper', ...r });
        txt(out, T('knowledge', '學識點'), FONT, 'brown', rectOf(r.x, r.y + 6, r.w, 20));
        txt(out, String(mobile.knowledge), 22, 'ink', rectOf(r.x, r.y + 28, r.w, 30), { bold: true });
        reg('knowledge', r);
    }

    // 確認結算的矮卡會蓋住圓鈕、決定、最下排：這些不畫也不收點擊（卡片關掉後才回來）
    const sheet = panelKind === 'confirm';
    // 五顆圓鈕
    const circles = sheet ? [] : ex.courses;
    const totalW = circles.reduce((a, c) => a + (c.selected ? SEL_D : SMALL_D), 0);
    const gap = Math.max(2, (sw - 12 - totalW) / Math.max(1, circles.length - 1));
    const cy = circleTop + SEL_D / 2;
    let cx0 = sx + 6;
    let selCenterX = 0;
    circles.forEach((c, i) => {
        const d = c.selected ? SEL_D : SMALL_D;
        const mc = course(c.stat ?? '');
        const stat = (c.stat ?? 'str') as AcademyStatKey;
        const r = rectOf(cx0, cy - d / 2, d, d);
        const midX = cx0 + d / 2;
        if (c.selected) {
            selCenterX = midX;
            out.push({ k: 'dot', color: '#ffe08a', ...rectOf(r.x - 3, r.y - 3, d + 6, d + 6) });
        }
        out.push({ k: 'dot', color: c.enabled ? MOBILE_STAT_COLOR[stat] : '#5a4d40', ...r });
        const iconS = Math.round(d * 0.38);
        out.push({
            k: 'image', bright: 1, fit: 'contain', ...rectOf(midX - iconS / 2, r.y + d * 0.1, iconS, iconS),
            ...imageOf(opts.art.courseIconOf(stat)),
        });
        const nameSize = c.selected ? 16 : FONT;
        txt(out, mc?.name ?? c.label, nameSize, 'cream', rectOf(r.x, r.y + d * 0.1 + iconS, d, nameSize + 5), { bold: true });
        if (mc) txt(out, `+${mc.gain}`, FONT, 'hi', rectOf(r.x, r.y + d * 0.1 + iconS + nameSize + 4, d, FONT + 4), { bold: true });
        // 來這堂課的陪練小頭像
        const mentors = (mc?.mentors ?? []).slice(0, 2);
        const hs = c.selected ? 26 : 22;
        mentors.forEach((m, j) => {
            const hr = rectOf(r.x + d - hs + 4 - j * (hs - 4), r.y - 4 + j * (hs - 6), hs, hs);
            if (m.burst) fx.push({ key: `mini:${stat}:${m.id}`, kind: 'mini', ...hr, head: { k: 'head', id: m.id, ...hr } });
            else out.push({ k: 'head', id: m.id, ...hr });
        });
        if (c.enabled) {
            out.push({ k: 'image', path: '', bright: 1, ...r, action: c.selected ? 'train' : c.action });
        }
        reg(`course${i}`, rectOf(r.x - (c.selected ? 3 : 0), r.y - (c.selected ? 3 : 0), d + (c.selected ? 6 : 0), d + (c.selected ? 6 : 0)));
        cx0 += d + gap;
    });

    // 失敗率與「決定」
    if (sheet) {
        // 矮卡接手
    } else if (selCourse && selected) {
        const label = `${T('fail_rate', '失敗率')} ${selCourse.failPct}%`;
        const fw = Math.ceil(uxTextWidth(label, FONT)) + 24;
        const fxp = Math.min(Math.max(selCenterX - fw / 2, sx + PAD), sx + sw - PAD - fw);
        out.push({ k: 'box', style: selCourse.failPct >= 10 ? 'tag' : 'badge', ...rectOf(fxp, failY, fw, failH) });
        txt(out, label, FONT, selCourse.failPct >= 10 ? 'cream' : 'ink', rectOf(fxp, failY + 3, fw, failH - 4), { bold: true });
        reg('fail', rectOf(fxp, failY, fw, failH));
        const dw = 124;
        const dx = Math.min(Math.max(selCenterX - dw / 2, sx + PAD), sx + sw - PAD - dw);
        out.push({ k: 'button', name: 'MobileDecide', action: 'train', style: 'gold', label: T('confirm', '決定'), size: 20, mark: 'check', disabled: !view.train.enabled, x: dx, y: decideY, w: dw, h: decideH });
        reg('decide', rectOf(dx, decideY, dw, decideH));
    } else {
        txt(out, T('pick_hint', '點選一堂課，再按一次開始上課'), FONT, 'cream', rectOf(sx + PAD, decideY + 4, sw - PAD * 2, decideH - 8));
    }

    // 最下排：選單、商店、休息（常用在右下）
    const shopOn = ex.shopEntry.visible;
    if (!sheet) {
    const bw1 = 96;
    const restW = sw - PAD * 2 - bw1 - 6 - (shopOn ? bw1 + 6 : 0);
    out.push({ k: 'button', name: 'MobileMenu', action: 'menu', style: 'row', label: T('menu', '選單'), size: 17, x: sx + PAD, y: barY, w: bw1, h: barH });
    reg('menu', rectOf(sx + PAD, barY, bw1, barH));
    let bx = sx + PAD + bw1 + 6;
    if (shopOn) {
        out.push({ k: 'button', name: 'MobileShop', action: 'shop', style: 'row', label: sessionClip(ex.shopEntry.label, 17, bw1 - 14), size: 17, disabled: !ex.shopEntry.enabled, x: bx, y: barY, w: bw1, h: barH });
        reg('shop', rectOf(bx, barY, bw1, barH));
        bx += bw1 + 6;
    }
    out.push({ k: 'button', name: 'MobileRest', action: 'rest', style: 'row', label: view.rest.label, size: 20, disabled: !view.rest.enabled, x: bx, y: barY, w: restW, h: barH });
    reg('rest', rectOf(bx, barY, restW, barH));
    }

    // 確認結算：矮卡蓋在圓鈕與最下排的位置
    if (panelKind === 'confirm' && panel) confirmSheet(out, regions, panel, f, circleTop - 4, barY + barH, sx, sw);
    else if (opts.menuOpen) menuSheet(out, regions, ex, f, barY, sx, sw, T('menu', '選單'), T('menu_close', '關閉'));
    return { frame: f, items: out, fx, regions };
}

/** 圖路徑候選換成 UxImage 欄位 */
function imageOf(paths: string[]): { path: string; alts?: string[] } {
    return paths.length > 0 ? { path: paths[0], ...(paths.length > 1 ? { alts: paths.slice(1) } : {}) } : { path: '' };
}

/** 右側直排陪練 Q 頭：高度不夠時縮小到 34，再不夠只畫放得下的並標「+N」 */
function columnHeads(
    out: UxItem[], fx: MobileFxAnchor[], regions: MobileRegion[], mentors: readonly MobileMentor[],
    rightX: number, top: number, bottom: number, fullText: string,
): void {
    if (mentors.length === 0) return;
    const avail = Math.max(0, bottom - top);
    const gaugeH = 16;
    const slotOf = (head: number): number => head + 2 + gaugeH + 4;
    let head = 40;
    while (head > 34 && slotOf(head) * mentors.length > avail) head--;
    const slot = slotOf(head);
    let n = Math.min(mentors.length, Math.floor(avail / slot));
    let moreH = 0;
    if (n < mentors.length) { n = Math.max(0, Math.min(n, Math.floor((avail - 20) / slot))); moreH = 20; }
    const x = rightX - head;
    for (let i = 0; i < n; i++) {
        const m = mentors[i];
        const y = top + i * slot;
        if (m.burst) fx.push({ key: `col:${m.id}`, kind: 'column', x, y, w: head, h: head, head: { k: 'head', id: m.id, x, y, w: head, h: head } });
        else out.push({ k: 'head', id: m.id, x, y, w: head, h: head });
        if (m.specialty) {
            out.push({ k: 'dot', color: MOBILE_STAT_COLOR[m.specialty], x: x - 6, y: y - 2, w: 20, h: 20 });
            out.push({ k: 'icon', group: 'stat', key: m.specialty, x: x - 4, y: y, w: 16, h: 16 });
        }
        const gy = y + head + 2;
        if (m.bond >= 100) {
            out.push({ k: 'box', style: 'badge', x, y: gy, w: head, h: gaugeH });
            txt(out, fullText, FONT, 'ink', rectOf(x, gy - 1, head, gaugeH + 2), { bold: true });
        } else {
            out.push({ k: 'box', style: 'bar', x, y: gy + 3, w: head, h: 10 });
            const fill = Math.max(6, (head - 4) * (m.bond / 100));
            out.push({ k: 'box', style: 'barFill', x: x + 2, y: gy + 5, w: fill, h: 6 });
        }
    }
    const used = n * slot;
    if (n > 0) regions.push({ name: 'heads', rect: rectOf(x - 6, top - 2, head + 6, used + moreH) });
    if (moreH > 0 && n < mentors.length) {
        txt(out, `+${mentors.length - n}`, FONT, 'cream', rectOf(x, top + used, head, moreH), { bold: true });
    }
}

// ── 面板：確認結算（矮卡）、事件／祈禱／打斷（大卡，上方是半身立繪） ──

/** 事件／祈禱／打斷的大面板（稿件 C）：左上名牌、右上？與返回、中央半身立繪（cover 置中裁切，不變形）、下方台詞框、全寬選項鈕（左標題、右效果） */
function eventScreen(out: UxItem[], regions: MobileRegion[], f: UxFrame, mobile: AcademyMobileData, panel: NonNullable<AcademySessionExtra['panel']>, opts: AcademyMobileOptions, T: (key: string, fallback: string) => string): void {
    const pad = 12;
    const btnH = 60;
    const gap = 8;
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const top = sy + 4;
    const backW = 64;
    const backX = sx + sw - PAD - backW;
    const helpX = backX - 4 - TAP;
    // 左上名牌：頭像＋名字
    const nameW = Math.max(TAP * 2, Math.min(200, helpX - 8 - (sx + PAD)));
    out.push({ k: 'box', style: 'panel', ...rectOf(sx + PAD, top, nameW, TAP) });
    out.push({ k: 'head', id: mobile.studentId, ...rectOf(sx + PAD + 4, top + 4, TAP - 8, TAP - 8) });
    txt(out, mobile.studentName, 18, 'cream', rectOf(sx + PAD + TAP, top, nameW - TAP - 8, TAP), { bold: true, align: 'left' });
    // 右上：？與返回（位置維持）
    out.push({ k: 'button', name: 'MobileHelp', action: 'help', style: 'dark', label: '？', size: 22, x: helpX, y: top + 4, w: TAP, h: TAP });
    regions.push({ name: 'help', rect: rectOf(helpX, top + 4, TAP, TAP) });
    out.push({ k: 'button', name: 'MobileBack', action: 'leave', style: 'danger', label: T('back', '返回'), size: FONT, icon: 'left', x: backX, y: top + 4, w: backW, h: TAP });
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
    const heroes = opts.art.studentHeroOf(mobile.studentId);
    if (heroes.length > 0) {
        out.push({ k: 'image', path: heroes[0], alts: heroes.slice(1), bright: 1, fit: 'cover', x: sx, y: heroTop, w: sw, h: Math.max(1, dialogY - heroTop) });
    }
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
    // 選項：全寬大鈕；左側標題、右側效果（沒有效果欄位時整句放左側，右側留空）
    let by = btnTop;
    panel.buttons.forEach((b, i) => {
        const effect = b.effect ?? '';
        const leftW = effect ? Math.round(dw * 0.6) : dw - 32;
        out.push({ k: 'button', name: `MobilePanel${i}`, action: b.action, style: i === 0 ? 'gold' : 'row', label: '', size: 18, disabled: !b.enabled, x: dx, y: by, w: dw, h: btnH });
        out.push({ k: 'text', text: sessionClip(b.label, 18, leftW), size: 18, color: 'ink', bold: true, align: 'left', x: dx + 16, y: by + (btnH - 24) / 2, w: leftW, h: 24 });
        if (effect) out.push({ k: 'text', text: effect, size: 15, color: 'ink', bold: true, align: 'right', wrap: true, valign: 'middle', x: dx + 16 + leftW, y: by + 4, w: dw - 32 - leftW, h: btnH - 8 });
        regions.push({ name: `panelBtn${i}`, rect: rectOf(dx, by, dw, btnH) });
        by += btnH + gap;
    });
    regions.push({ name: 'panel', rect: rectOf(dx, dialogY, dw, btnTop + btnsH - dialogY) });
}

function confirmSheet(out: UxItem[], regions: MobileRegion[], panel: NonNullable<AcademySessionExtra['panel']>, f: UxFrame, top: number, bottom: number, sx: number, sw: number): void {
    void f;
    const pad = 12;
    const btnH = 56;
    const x = sx + PAD;
    const w = sw - PAD * 2;
    const h = bottom - top - 6;
    out.push({ k: 'box', style: 'paper', x, y: top, w, h });
    out.push({ k: 'image', path: '', bright: 1, x, y: top, w, h, action: 'noop' });
    const bodyH = h - pad * 2 - btnH - 8;
    const fit = uxFitText(panel.body, w - pad * 2, bodyH, 16, FONT);
    out.push({ k: 'text', text: panel.body, size: fit.size, color: 'ink', wrap: true, valign: 'top', align: 'left', x: x + pad, y: top + pad, w: w - pad * 2, h: bodyH });
    const b = panel.buttons[0];
    if (b) {
        out.push({ k: 'button', name: 'MobilePanel0', action: b.action, style: 'gold', label: sessionClip(b.label, 20, w - pad * 2 - 24), size: 20, disabled: !b.enabled, x: x + pad, y: top + h - pad - btnH, w: w - pad * 2, h: btnH });
        regions.push({ name: 'panelBtn0', rect: rectOf(x + pad, top + h - pad - btnH, w - pad * 2, btnH) });
    }
    regions.push({ name: 'panel', rect: rectOf(x, top, w, h) });
}

/** 選單：外出、食堂、夏訓、學識帳本（兩欄），點外面或「關閉」收起 */
function menuSheet(out: UxItem[], regions: MobileRegion[], ex: AcademySessionExtra, f: UxFrame, barY: number, sx: number, sw: number, title: string, closeLabel: string): void {
    void f;
    const entries = (ex.entries ?? []).filter((e) => e.visible);
    const pad = 10;
    const cols = 2;
    const eh = 56;
    const gap = 6;
    const rows = Math.max(1, Math.ceil(entries.length / cols));
    const h = pad + 24 + gap + rows * eh + (rows - 1) * gap + gap + TAP + pad;
    const x = sx + PAD;
    const w = sw - PAD * 2;
    const y = barY - 4 - h;
    out.push({ k: 'image', path: '', bright: 1, x: sx, y: 0, w: sw, h: barY, action: 'menu' });
    out.push({ k: 'box', style: 'paper', x, y, w, h });
    txt(out, title, 17, 'ink', rectOf(x + pad, y + pad, w - pad * 2, 24), { bold: true, align: 'left' });
    const ew = (w - pad * 2 - gap * (cols - 1)) / cols;
    entries.forEach((e, i) => {
        const ex0 = x + pad + (i % cols) * (ew + gap);
        const ey = y + pad + 24 + gap + Math.floor(i / cols) * (eh + gap);
        const inner = ew - 14;
        const label = fitOneLineSize(e.label, inner, 17, FONT);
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
