// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）；稿件 A（選課）、C（事件）
/**
 * AcademyMobileLayout — 學府修業主畫面的手機直式版面（純 TS，不依賴 cc，可單元測試）。
 *
 * 只有「直式且旗標開且有手機版資料」才用（見 academyMobileEligible）；其餘情況回到 AcademySessionLayout。
 * 外觀「生活模擬風」（色票在 AcademyMobileSkin）。構圖由上而下：回合／目標／返回、所選課卡片＋說明鈕、
 * 學員大立繪（頭上心情泡泡）與右側陪練 Q 頭、五顆課程圓鈕、選單／商店／休息／決定、學員狀態卡（精力、學識點、五圍）。
 * 選課兩下制：第一下 course:<stat> 選取，再按同一顆或「決定」才送 train。
 * 所有文字用 ui.academy.mobile.* 鍵查語系，查不到用中文備援。
 */
import { uxFitText, uxFrame, uxTextWidth, type UxButton, type UxFrame, type UxHead, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';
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
    /** 陪練 Q 頭圖路徑候選；有給就直接畫圖，沒給走 UxHead */
    mentorHeadOf?(id: string): string[];
}

export interface AcademyMobileOptions {
    art: MobileArt;
    lookup: SessionTextLookup;
    /** 選單（外出、食堂、夏訓、學識帳本）是否展開 */
    menuOpen: boolean;
    /** 上課演出播放中：先不顯示結算彈窗 */
    hidePanel: boolean;
    /** 上課前的五圍；結算卡用它算各項增加量（沒給就只列目前數值） */
    settleFrom?: readonly { stat: AcademyStatKey; value: number }[];
}

/** 蓄勢爆發的動態錨點：重畫時由 AcademyMobileFx 對應節點；蓄勢中的陪練頭像也由它畫（會晃動），UxPainter 不畫這一顆 */
export interface MobileFxAnchor { key: string; kind: 'column' | 'mini' | 'pop'; x: number; y: number; w: number; h: number; head?: UxHead; text?: string; size?: number; color?: string }
/** 重要元素的位置（測試用：不重疊、不出界） */
export interface MobileRegion { name: string; rect: UxRect }
export interface AcademyMobileScreen { frame: UxFrame; items: UxItem[]; fx: MobileFxAnchor[]; regions: MobileRegion[] }

export { MOBILE_STAT_COLOR } from './AcademyMobilePalette';
import { BUTTON, CARD, CHIP, SKIN, PILL, flat, glyph, moodFace } from './AcademyMobileSkin';
import { statIconStem } from '../core/AcademyIconMap';
import { drawEventChoices, eventChoiceBlocks, eventChoicesHeight } from './AcademyMobileEventChoices';

const PAD = 8;
/** 按鈕高（設計單位）：360x640 矮機型換算約 0.89 螢幕像素／單位，68 單位 ≈ 60 螢幕像素以上 */
const TAP = 68;
// 小字下限：360x640 換算約 0.89 螢幕像素／單位，16 單位 ≈ 14 螢幕像素（使用者裁定手機小字至少 14px）
const FONT = 16;
/** 按鈕字級（設計單位）：360x640 約 16 螢幕像素 */
const BTN_FONT = 16;
/** 底部學員狀態卡高 */
const PROFILE_H = 108;
/** 課程圓鈕直徑（選中）與下方名牌高 */
const SEL_D = 86;
const PILL_H = 22;

/** 要不要用手機版：直式且有手機版資料，而且沒有只有舊版面才畫得出的覆蓋面板（商店、帳本選單、外出結果、說明、清談手牌） */
export function academyMobileEligible(portrait: boolean, ex: AcademySessionExtra | undefined, helpOpen: boolean, flagOn: boolean): boolean {
    if (!flagOn || !portrait || !ex || !ex.mobile || helpOpen) return false;
    if (ex.shop || ex.menu || ex.outingResult) return false;
    if (ex.panel && (ex.panel.cards?.length ?? 0) > 0) return false;
    return true;
}

export function rectOf(x: number, y: number, w: number, h: number): UxRect { return { x, y, w, h }; }

/** 一行字：顏色給色碼（來自色票）；粗體、預設置中 */
export function txt(out: UxItem[], text: string, size: number, tint: string, r: UxRect, o: { align?: 'left' | 'center' | 'right'; outline?: string } = {}): void {
    if (!text) return;
    out.push({ k: 'text', text, size, color: 'ink', tint, outline: o.outline, bold: true, align: o.align ?? 'center', x: r.x, y: r.y, w: r.w, h: r.h });
}

/** 浮起來的白色面板：柔陰影＋圓角白底；wood＝上緣一條木色細邊 */
export function card(out: UxItem[], r: UxRect, wood = false, paint: UxPaintSpec = CARD): void {
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow, paint.radius), ...rectOf(r.x + 1, r.y + 4, r.w - 2, r.h) });
    out.push({ k: 'box', style: 'paper', paint, ...r });
    if (wood) out.push({ k: 'box', style: 'paper', paint: flat(SKIN.wood), ...rectOf(r.x + 22, r.y + 3, r.w - 44, 4) });
}

/** 按鈕的陰影與亮面：疊層開著、按鈕被拿掉時要一起拿掉，才不會留下空殼 */
const BUTTON_DECO = new WeakSet<UxItem>();

/** 膠囊／圓鈕上半的亮面 */
function gloss(out: UxItem[], r: UxRect): void {
    const inset = Math.max(10, r.w * 0.14);
    const shine: UxItem = { k: 'box', style: 'paper', paint: flat(SKIN.gloss), ...rectOf(r.x + inset, r.y + 5, r.w - inset * 2, Math.min(r.h * 0.22, 16)) };
    BUTTON_DECO.add(shine);
    out.push(shine);
}

/** 底下墊陰影、上面加亮面的按鈕 */
function glossButton(out: UxItem[], b: UxButton): void {
    const shadow: UxItem = { k: 'box', style: 'paper', paint: flat(SKIN.shadow), ...rectOf(b.x + 1, b.y + 5, b.w - 2, b.h - 1) };
    BUTTON_DECO.add(shadow);
    out.push(shadow);
    out.push({ offPaint: BUTTON.off, ...b });
    gloss(out, b);
}

/** 全遊戲共用的扁平屬性圖示（唯一來源：shared/StatIconConfig）；疊在原本的色圓向量圖示上，缺圖就露出原畫法 */
export function statIconPath(stat: AcademyStatKey): string {
    return statIconStem(stat) ?? '';
}
export function statIcon(out: UxItem[], stat: AcademyStatKey, r: UxRect): void {
    out.push({ k: 'image', path: statIconPath(stat), bright: 1, fit: 'contain', ...r });
}

/** 陪練頭像：有圖路徑就畫圓底＋圖（自己持有貼圖引用，不受別處釋放影響） */
export function mentorHead(out: UxItem[], art: MobileArt, head: UxHead): void {
    const paths = art.mentorHeadOf?.(head.id) ?? [];
    if (paths.length === 0) { out.push(head); return; }
    const r = rectOf(head.x, head.y, head.w, head.h);
    out.push({ k: 'dot', color: SKIN.white, ...r });
    out.push({ k: 'image', ...imageOf(paths), bright: 1, fit: 'contain', ...rectOf(r.x + 2, r.y + 2, r.w - 4, r.h - 4) });
}

/** 右上返回與說明（選課、事件共用） */
function backButton(out: UxItem[], label: string, r: UxRect): void {
    glossButton(out, { k: 'button', name: 'MobileBack', action: 'leave', style: 'danger', paint: BUTTON.blue, label, size: BTN_FONT, icon: 'left', ...r });
}
function helpButton(out: UxItem[], r: UxRect): void {
    glossButton(out, { k: 'button', name: 'MobileHelp', action: 'help', style: 'dark', paint: BUTTON.white, label: '？', size: 26, ...r });
}

/**
 * 學府手機直式：一般快訊的中心比例（畫面高度比例，由上往下）。
 * 放在「頭上心情泡泡」之下、「屬性圓鈕（含陪練頭像）」之上，蓋的是角色下半身。
 * 與 academyMobileScreen 同一套幾何（circleTop），版面一改這裡會跟著動。
 */
export function academyMobileToastTopRatio(width: number, height: number, insets: UxInsets = { top: 0, bottom: 0, left: 0, right: 0 }): number {
    if (!(width > 0) || !(height > 0)) return ACADEMY_MOBILE_TOAST_FALLBACK_RATIO;
    const f = uxFrame(width, height, insets);
    const { y: sy, h: sh } = f.safe;
    const profileY = sy + sh - 6 - PROFILE_H;
    const actionY = profileY - 16 - TAP;
    const circleTop = actionY - 8 - SEL_D - PILL_H + 6;
    // 快訊中心＝圓鈕頂端上方 38 設計像素（快訊半高約 15，再留 8 給陪練頭像與間距）
    const designY = circleTop - 38;
    const screenY = (sy + designY) * f.scale;
    return Math.min(0.9, Math.max(0.05, screenY / height));
}
/** 無效尺寸時退回的比例（與 ToastPlacement 的學府預設相同） */
const ACADEMY_MOBILE_TOAST_FALLBACK_RATIO = 0.25;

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

    // ── 底圖：所選課程的場景，鋪一層薄霧讓人物跳出來 ──
    const sceneStat: AcademyStatKey = selStat ?? 'str';
    // 還沒選課（含結算後）用學府庭院：就是場景清單最後的備援圖
    const scenes = selStat ? opts.art.sceneOf(sceneStat) : opts.art.sceneOf(sceneStat).slice(-1);
    out.push({ k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h });
    out.push({ k: 'image', x: 0, y: 0, w: f.w, h: f.h, bright: 1, ...imageOf(scenes) });
    out.push({ k: 'box', style: 'paper', paint: flat(SKIN.mist, 0), x: 0, y: 0, w: f.w, h: f.h });

    // 事件／祈禱／打斷：大面板走稿件 C 的版型，整頁另排
    if (panelKind === 'big' && panel) {
        eventScreen(out, regions, f, mobile, panel, opts, T);
        return { frame: f, items: out, fx, regions };
    }

    // ── 由下往上排：狀態卡 → 功能鈕 → 課程圓鈕 ──
    const profileY = sy + sh - 6 - PROFILE_H;
    const actionY = profileY - 16 - TAP;
    const circleTop = actionY - 8 - SEL_D - PILL_H + 6;
    const smallD = Math.min(68, Math.floor((sw - 16 - SEL_D - 4 * 5) / 4));
    /** 沒選中的圓鈕位置較低（選中的那顆浮高） */
    const smallTop = circleTop + SEL_D - smallD;

    // ── 頂排：剩餘回合、下一個目標、返回 ──
    const top = sy + 4;
    const backX = sx + sw - PAD - TAP;
    const turnW = 80;
    const turnR = rectOf(sx + PAD, top + 6, turnW, TAP - 12);
    card(out, turnR, false, { ...CARD, radius: 44 });
    txt(out, T('rounds_left', '剩餘回合'), FONT, SKIN.dim, rectOf(turnR.x + 6, turnR.y + 8, turnW - 12, 20));
    txt(out, String(mobile.turnsLeft), 26, SKIN.ink, rectOf(turnR.x + 6, turnR.y + 28, turnW - 12, 28));
    out.push({ k: 'dot', color: SKIN.sky, ...rectOf(turnR.x - 8, turnR.y - 10, 22, 22) });
    out.push(...glyph('clock', rectOf(turnR.x - 5, turnR.y - 7, 16, 16), SKIN.white));
    reg('turn', turnR);

    const goalX = turnR.x + turnW + 6;
    const goalR = rectOf(goalX, top + 6, backX - 6 - goalX, TAP - 12);
    const goalAll = (ex.goalLines ?? []).map((g) => g.text).join('\n');
    const goalFirst = (ex.goalLines ?? [])[0]?.text ?? '';
    const gw = goalR.w - 16;
    const fitAll = uxFitText(goalAll, gw, goalR.h - 8, FONT, FONT);
    const two = goalTwoLines(goalFirst);
    const twoFits = !!two && uxFitText(two, gw, goalR.h - 8, FONT, FONT).fits;
    const goalText = fitAll.fits ? goalAll : twoFits ? two : sessionClip(goalFirst, FONT, gw * 2 - FONT);
    if (goalText) {
        card(out, goalR, false, { ...CARD, radius: 44 });
        const fit = uxFitText(goalText, gw, goalR.h - 8, FONT, FONT);
        out.push({ k: 'text', text: goalText, size: fit.size, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, valign: 'middle', align: 'left', x: goalR.x + 9, y: goalR.y + 4, w: gw, h: goalR.h - 8 });
        out.push({ k: 'dot', color: SKIN.pink, ...rectOf(goalR.x - 5, goalR.y - 10, 22, 22) });
        out.push(...glyph('flag', rectOf(goalR.x - 2, goalR.y - 7, 16, 16), SKIN.white));
    }
    reg('goal', goalR);
    backButton(out, T('back', '返回'), rectOf(backX, top, TAP, TAP));
    reg('back', rectOf(backX, top, TAP, TAP));

    // ── 所選課卡片（課名、失敗率、預估增加）＋說明鈕 ──
    const cardY = top + TAP + 8;
    const cardH = 76;
    const courseR = rectOf(sx + PAD, cardY, backX - 6 - sx - PAD, cardH);
    card(out, courseR, true);
    helpButton(out, rectOf(backX, cardY + 4, TAP, TAP));
    reg('help', rectOf(backX, cardY + 4, TAP, TAP));
    if (selCourse && selStat) {
        const iconR = rectOf(courseR.x + 10, cardY + 14, 52, 52);
        out.push({ k: 'dot', color: SKIN.stat[selStat], ...iconR });
        out.push(...glyph(selStat, rectOf(iconR.x + 11, iconR.y + 11, 30, 30), SKIN.white));
        statIcon(out, selStat, iconR);
        const gain = `+${selCourse.gain}`;
        const gainW = Math.max(64, Math.ceil(uxTextWidth(gain, 36)) + 8);
        const gainX = courseR.x + courseR.w - gainW - 10;
        const tx = iconR.x + iconR.w + 10;
        const textW = gainX - tx - 10;
        txt(out, selCourse.name, 21, SKIN.ink, rectOf(tx, cardY + 13, textW, 28), { align: 'left' });
        const label = `${T('fail_rate', '失敗率')} ${selCourse.failPct}%`;
        const fw = Math.min(textW, Math.ceil(uxTextWidth(label, FONT)) + 18);
        const risky = selCourse.failPct >= 10;
        out.push({ k: 'box', style: risky ? 'tag' : 'badge', paint: flat(risky ? SKIN.coral : SKIN.sky), ...rectOf(tx, cardY + 45, fw, 22) });
        txt(out, label, FONT, SKIN.white, rectOf(tx, cardY + 46, fw, 20));
        reg('banner', rectOf(courseR.x, cardY, tx + textW - courseR.x, 44));
        reg('fail', rectOf(tx, cardY + 45, fw, 22));
        if (selCourse.gain > 0) {
            txt(out, gain, 36, SKIN.stat[selStat], rectOf(gainX, cardY + 30, gainW, 42), { outline: SKIN.white });
            reg('gain', rectOf(gainX, cardY + 30, gainW, 42));
        }
        if (selCourse.burst) {
            const br = rectOf(gainX - 8, cardY + 10, gainW + 12, 20);
            out.push({ k: 'box', style: 'tag', paint: flat(SKIN.gold), ...br });
            txt(out, T('burst', '蓄勢爆發'), FONT, SKIN.ink, rectOf(br.x, br.y + 1, br.w, 18));
        } else {
            txt(out, mobile.stats.find((s) => s.stat === selStat)?.name ?? '', FONT, SKIN.stat[selStat], rectOf(gainX, cardY + 11, gainW, 18));
        }
    } else {
        const hint = T('pick_hint', '點選一堂課，再按一次開始上課');
        const fit = uxFitText(hint, courseR.w - 24, cardH - 18, 16, FONT);
        out.push({ k: 'text', text: hint, size: fit.size, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, valign: 'middle', align: 'center', x: courseR.x + 12, y: cardY + 10, w: courseR.w - 24, h: cardH - 16 });
    }
    const headerBottom = cardY + cardH + 6;

    // ── 學員大立繪：頭上是心情泡泡與想上的課，往下鋪到狀態卡（下半身被圓鈕蓋住） ──
    const heroTop = headerBottom + 34;
    out.push(studentImage(opts.art, mobile, rectOf(sx, heroTop, sw, Math.max(1, profileY + 30 - heroTop))));
    const midX = sx + sw / 2;
    if (ex.mood) {
        const d = 46;
        const bx = midX - d / 2 - 4;
        const by = headerBottom + 2;
        out.push({ k: 'dot', color: SKIN.shadow, ...rectOf(bx - 1, by + 1, d + 2, d + 4) });
        out.push({ k: 'dot', color: SKIN.white, ...rectOf(bx, by, d, d) });
        out.push(...glyph('tail', rectOf(bx + d / 2 - 8, by + d - 4, 16, 10), SKIN.white));
        out.push({ k: 'dot', color: SKIN.mood[ex.mood.id] ?? SKIN.teal, ...rectOf(bx + 4, by + 4, d - 8, d - 8) });
        out.push(...glyph(moodFace(ex.mood.id), rectOf(bx + 7, by + 7, d - 14, d - 14), SKIN.white, 0.09));
        const label = sessionClip(ex.mood.label, FONT, 96);
        const lw = Math.ceil(uxTextWidth(label, FONT)) + 16;
        out.push({ k: 'box', style: 'paper', paint: CHIP, ...rectOf(bx - lw - 4, by + 11, lw, 24) });
        txt(out, label, FONT, SKIN.ink, rectOf(bx - lw - 4, by + 13, lw, 20));
        reg('mood', rectOf(bx - lw - 4, by, lw + 4 + d, d + 4));
    }
    if (selCourse && selStat) {
        const bx = midX + 40;
        const by = headerBottom + 16;
        out.push({ k: 'box', style: 'paper', paint: CHIP, ...rectOf(bx, by, 62, 42) });
        out.push(...glyph(selStat, rectOf(bx + 17, by + 7, 28, 28), SKIN.stat[selStat], 0.11));
        statIcon(out, selStat, rectOf(bx + 15, by + 5, 32, 32));
        out.push({ k: 'dot', color: SKIN.white, ...rectOf(bx + 2, by + 39, 13, 13) });
        out.push({ k: 'dot', color: SKIN.white, ...rectOf(bx - 5, by + 52, 8, 8) });
    }
    // 休息結算（沒有上課前五圍）：學員臉旁彈一個開心的音符
    if (panelKind === 'confirm' && !opts.settleFrom) {
        fx.push({ key: `pop:rest:${mobile.turnNo}`, kind: 'pop', ...rectOf(midX + 44, headerBottom + 44, 48, 48), text: '♪', size: 40, color: SKIN.teal });
    }
    // 結算卡高度先算好：台詞泡泡與右側陪練都要讓開它
    const sheetBottom = sy + sh - 4;
    const sheet = panelKind === 'confirm';
    // 增加量已經用圖示跳字顯示，內文同一句「能力 +N」不重複（省下的行數讓字不必縮小）
    const shownGains = mobile.stats.map((s) => `${s.name} +${s.value - (opts.settleFrom?.find((b) => b.stat === s.stat)?.value ?? s.value)}`);
    const plan = sheet && panel ? sheetPlan(panel.body, shownGains, sw - PAD * 2, sheetBottom - headerBottom - 180) : null;
    const sheetTop = plan ? sheetBottom - plan.h : 0;
    if (view.dialogue) {
        const bw = Math.min(150, Math.round(sw * 0.38));
        const fit = uxFitText(view.dialogue, bw - 20, 84, FONT, FONT);
        const bh = Math.min(fit.height, 84) + 18;
        // 靠臉左邊，但不壓到課程圓鈕
        const by = Math.max(headerBottom + 56, Math.min(sy + sh * 0.36, (sheet ? sheetTop - 8 : circleTop - 12) - bh));
        out.push({ k: 'box', style: 'paper', paint: { ...CARD, radius: 36 }, tail: 9, ...rectOf(sx + PAD, by, bw, bh) });
        out.push({ k: 'text', text: view.dialogue, size: fit.size, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, valign: 'middle', align: 'left', x: sx + PAD + 10, y: by + 6, w: bw - 20, h: bh - 12 });
        reg('bubble', rectOf(sx + PAD, by, bw, bh));
    }

    // 右側直排陪練 Q 頭：全部會來的陪練
    columnHeads(out, fx, regions, opts.art, mobile.mentors.filter((m) => !m.noHead), sx + sw - 12, headerBottom + 14, sheet ? sheetTop - 6 : circleTop - 16, T('full', '滿'), sheet);

    // 學員狀態卡：頭像名字、學識點、精力、五圍
    profileCard(out, regions, opts.art, mobile, selStat, rectOf(sx + PAD, profileY, sw - PAD * 2, PROFILE_H), T);

    // 確認結算的矮卡會蓋住圓鈕與功能鈕：這些不畫也不收點擊（卡片關掉後才回來）
    // 五顆課程圓鈕
    const circles = sheet ? [] : ex.courses;
    const totalW = circles.reduce((a, c) => a + (c.selected ? SEL_D : smallD), 0);
    const gap = Math.max(2, (sw - 16 - totalW) / Math.max(1, circles.length - 1));
    let cx0 = sx + 8;
    circles.forEach((c, i) => {
        const d = c.selected ? SEL_D : smallD;
        const mc = course(c.stat ?? '');
        const stat = (c.stat ?? 'str') as AcademyStatKey;
        const r = rectOf(cx0, c.selected ? circleTop : smallTop, d, d);
        const mid = cx0 + d / 2;
        if (c.selected) out.push({ k: 'dot', color: SKIN.gloss, ...rectOf(r.x - 7, r.y - 7, d + 14, d + 14) });
        out.push({ k: 'dot', color: SKIN.shadow, ...rectOf(r.x, r.y + 5, d, d) });
        out.push({ k: 'dot', color: SKIN.white, ...r });
        out.push({ k: 'dot', color: c.enabled ? SKIN.stat[stat] : SKIN.offFill, ...rectOf(r.x + 4, r.y + 4, d - 8, d - 8) });
        out.push({ k: 'box', style: 'paper', paint: flat(SKIN.gloss), ...rectOf(r.x + d * 0.26, r.y + 7, d * 0.48, d * 0.16) });
        const iconS = Math.round(d * 0.46);
        out.push(...glyph(stat, rectOf(mid - iconS / 2, r.y + (d - iconS) / 2, iconS, iconS), SKIN.white, 0.11));
        if (c.enabled) statIcon(out, stat, rectOf(r.x + 4, r.y + 4, d - 8, d - 8));
        // 名牌
        const name = mc?.name ?? c.label;
        const nameSize = c.selected ? 16 : FONT;
        const pw = Math.min(d + gap, Math.max(c.selected ? 64 : 50, Math.ceil(uxTextWidth(name, nameSize)) + 16));
        const pr = rectOf(mid - pw / 2, r.y + d - 4, pw, PILL_H);
        out.push({ k: 'box', style: 'paper', paint: flat(c.selected ? SKIN.stat[stat] : SKIN.slate), ...pr });
        txt(out, name, nameSize, SKIN.white, rectOf(pr.x, pr.y + 1, pr.w, PILL_H - 2));
        // 預估增加的小章
        if (mc) {
            const bw = Math.max(32, Math.ceil(uxTextWidth(`+${mc.gain}`, FONT)) + 12);
            const br = rectOf(r.x + d - bw + 6, r.y + d - 26, bw, 22);
            out.push({ k: 'box', style: 'badge', paint: CHIP, ...br });
            txt(out, `+${mc.gain}`, FONT, SKIN.ink, rectOf(br.x, br.y + 1, br.w, br.h - 2));
        }
        // 來這堂課的陪練小頭像
        const mentors = (mc?.mentors ?? []).filter((m) => !m.noHead).slice(0, 2);
        const hs = c.selected ? 30 : 24;
        mentors.forEach((m, j) => {
            const hr = rectOf(r.x + d - hs + 2 - j * (hs - 4), r.y - 8 + j * 3, hs, hs);
            const head: UxHead = { k: 'head', id: m.id, hideIfMissing: true, ...hr };
            if (m.burst) fx.push({ key: `mini:${stat}:${j}:${m.id}`, kind: 'mini', ...hr, head });
            else mentorHead(out, opts.art, head);
        });
        if (c.enabled) {
            out.push({ k: 'image', path: '', bright: 1, ...r, action: c.selected ? 'train' : c.action });
        }
        reg(`course${i}`, rectOf(r.x - (c.selected ? 4 : 0), r.y - (c.selected ? 4 : 0), d + (c.selected ? 8 : 0), d + (c.selected ? 4 : 0) + PILL_H - 4));
        cx0 += d + gap;
    });

    // 功能鈕：選單、商店、休息、決定（決定在右下）
    const shopOn = ex.shopEntry.visible;
    if (!sheet) {
        glossButton(out, { k: 'button', name: 'MobileMenu', action: 'menu', style: 'row', paint: BUTTON.white, label: T('menu', '選單'), size: 18, x: sx + PAD, y: actionY, w: TAP, h: TAP });
        reg('menu', rectOf(sx + PAD, actionY, TAP, TAP));
        let bx = sx + PAD + TAP + 6;
        if (shopOn) {
            glossButton(out, { k: 'button', name: 'MobileShop', action: 'shop', style: 'row', paint: BUTTON.blue, label: T('shop', '商店'), size: 18, disabled: !ex.shopEntry.enabled, x: bx, y: actionY, w: TAP, h: TAP });
            reg('shop', rectOf(bx, actionY, TAP, TAP));
            bx += TAP + 6;
        }
        const restW = Math.min(104, Math.max(TAP, (sx + sw - PAD - bx) * 0.42));
        glossButton(out, { k: 'button', name: 'MobileRest', action: 'rest', style: 'row', paint: BUTTON.gold, label: view.rest.label, size: 20, disabled: !view.rest.enabled, x: bx, y: actionY, w: restW, h: TAP });
        reg('rest', rectOf(bx, actionY, restW, TAP));
        bx += restW + 6;
        const dr = rectOf(bx, actionY, sx + sw - PAD - bx, TAP);
        if (selCourse && selected) {
            glossButton(out, { k: 'button', name: 'MobileDecide', action: 'train', style: 'gold', paint: BUTTON.green, label: T('confirm', '決定'), size: 24, mark: 'check', disabled: !view.train.enabled, ...dr });
            reg('decide', dr);
        } else {
            // 還沒選課：留一個淡色空位，選了課「決定」就出現在這裡
            out.push({ k: 'box', style: 'paper', paint: { fill: SKIN.gloss, edge: SKIN.white, line: 6, radius: PILL }, ...dr });
            out.push(...glyph('check', rectOf(dr.x + dr.w / 2 - 14, dr.y + dr.h / 2 - 14, 28, 28), SKIN.white, 0.14));
        }
    }

    // 疊層（確認結算矮卡、選單）開著：底下的按鈕、點圖、區域全部拿掉，只留疊層自己的可點項
    if (panelKind === 'confirm' && panel) {
        stripUnderlying(out, regions);
        confirmSheet(out, fx, regions, panel, mobile, plan!, sheetTop, sx, sw, opts);
    } else if (opts.menuOpen) {
        stripUnderlying(out, regions);
        menuSheet(out, regions, ex, f, sy + sh - 4, sx, sw, T('menu', '選單'), T('menu_close', '關閉'));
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
export function studentImage(art: MobileArt, mobile: AcademyMobileData, r: UxRect): UxItem {
    const target = { gender: mobile.studentGender, age: mobile.studentAge };
    const paths = art.studentHeroOf(mobile.studentArtId ?? mobile.studentId, target);
    return { k: 'image', ...imageOf(paths), bright: 1, fit: 'hero', shadowPath: art.studentShadowOf(target), ...r };
}

/** 名牌上的學生小頭像：有本人頭像才畫 */
function studentPlate(art: MobileArt, mobile: AcademyMobileData, r: UxRect): UxItem[] {
    const paths = art.studentHeadOf(mobile.studentArtId ?? mobile.studentId);
    return paths.length > 0 ? [{ k: 'image', ...imageOf(paths), bright: 1, fit: 'contain', ...r }] : [];
}

/** 底部學員狀態卡：圓頭像＋名字、學識點、精力條，下排五圍（圓圖示、等第、數值／上限、能力條） */
function profileCard(out: UxItem[], regions: MobileRegion[], art: MobileArt, mobile: AcademyMobileData, selStat: AcademyStatKey | null, r: UxRect, T: (key: string, fallback: string) => string): void {
    card(out, r, true);
    const av = rectOf(r.x + 6, r.y - 12, 56, 56);
    out.push({ k: 'dot', color: SKIN.teal, ...av });
    out.push({ k: 'dot', color: SKIN.mint, ...rectOf(av.x + 3, av.y + 3, av.w - 6, av.h - 6) });
    const plate = studentPlate(art, mobile, rectOf(av.x + 8, av.y + 8, av.w - 16, av.h - 16));
    if (plate.length > 0) out.push(...plate);
    else txt(out, Array.from(mobile.studentName)[0] ?? '', 24, SKIN.tealDeep, av);
    const nameX = av.x + av.w + 8;
    const nameW = Math.min(76, Math.ceil(uxTextWidth(mobile.studentName, 19)) + 4);
    txt(out, mobile.studentName, 19, SKIN.ink, rectOf(nameX, r.y + 11, nameW, 24), { align: 'left' });

    const knowLabel = T('knowledge', '學識點');
    const know = String(mobile.knowledge);
    const labelW = Math.ceil(uxTextWidth(knowLabel, FONT)) + 2;
    const numW = Math.ceil(uxTextWidth(know, FONT)) + 4;
    const kr = rectOf(nameX + nameW + 6, r.y + 12, labelW + numW + 16, 22);
    out.push({ k: 'box', style: 'badge', paint: flat(SKIN.goldPale), ...kr });
    txt(out, knowLabel, FONT, SKIN.goldDeep, rectOf(kr.x + 6, kr.y + 1, labelW, kr.h - 2));
    txt(out, know, FONT, SKIN.goldDeep, rectOf(kr.x + 8 + labelW, kr.y + 1, numW, kr.h - 2));
    regions.push({ name: 'knowledge', rect: kr });

    const er = rectOf(kr.x + kr.w + 6, r.y + 12, r.x + r.w - 10 - (kr.x + kr.w + 6), 22);
    const ratio = mobile.energyMax > 0 ? Math.max(0, Math.min(1, mobile.energy / mobile.energyMax)) : 0;
    out.push({ k: 'box', style: 'bar', paint: flat(SKIN.track), ...er });
    if (ratio > 0) out.push({ k: 'box', style: 'barFill', paint: flat(ratio < 0.35 ? SKIN.gold : SKIN.teal), ...rectOf(er.x + 2, er.y + 2, Math.max(er.h - 4, (er.w - 4) * ratio), er.h - 4) });
    txt(out, `${T('energy', '精力')} ${mobile.energy}/${mobile.energyMax}`, FONT, SKIN.ink, rectOf(er.x + 4, er.y + 1, er.w - 8, er.h - 2), { outline: SKIN.white });
    regions.push({ name: 'energy', rect: er });

    const cw = (r.w - 8) / Math.max(1, mobile.stats.length);
    mobile.stats.forEach((s, i) => {
        const cell = rectOf(r.x + 4 + i * cw, r.y + 46, cw, 58);
        if (s.stat === selStat) out.push({ k: 'box', style: 'rowOn', paint: flat(SKIN.statPale[s.stat], 28), ...rectOf(cell.x + 1, cell.y, cell.w - 2, cell.h) });
        // 第一列：屬性圖示＋名稱＋評級字（評級字保留，色用屬性色）；寬度不夠時名稱先縮
        const iconD = 20;
        const gradeW = s.grade ? Math.ceil(uxTextWidth(s.grade, FONT)) + 2 : 0;
        const gap = gradeW ? 2 : 0;
        const nw = Math.max(0, Math.min(Math.ceil(uxTextWidth(s.name, FONT)), cw - iconD - 3 - gap - gradeW - 2));
        const rowW = iconD + 3 + nw + gap + gradeW;
        const hx = cell.x + (cw - rowW) / 2;
        const iconR = rectOf(hx, cell.y + 2, iconD, iconD);
        out.push({ k: 'dot', color: SKIN.stat[s.stat], ...iconR });
        statIcon(out, s.stat, iconR);
        txt(out, s.name, FONT, SKIN.ink, rectOf(hx + iconD + 3, cell.y + 2, nw + 2, 20), { align: 'left' });
        if (gradeW) txt(out, s.grade, FONT, SKIN.stat[s.stat], rectOf(hx + iconD + 3 + nw + gap, cell.y + 2, gradeW, 20), { align: 'left' });
        const value = mobile.statCap > 0 ? `${s.value}/${mobile.statCap}` : String(s.value);
        txt(out, value, FONT, SKIN.stat[s.stat], rectOf(cell.x + 2, cell.y + 23, cw - 4, 22));
        const bar = rectOf(cell.x + 6, cell.y + 47, cw - 12, 7);
        out.push({ k: 'box', style: 'bar', paint: flat(SKIN.track), ...bar });
        const pct = mobile.statCap > 0 ? Math.max(0, Math.min(1, s.value / mobile.statCap)) : 0;
        if (pct > 0) out.push({ k: 'box', style: 'barFill', paint: flat(SKIN.stat[s.stat]), ...rectOf(bar.x, bar.y, Math.max(bar.h, bar.w * pct), bar.h) });
        regions.push({ name: `stat${i}`, rect: cell });
    });
}

/** 右側直排陪練 Q 頭：高度不夠時縮小到 34，再不夠只畫放得下的並標「+N」 */
function columnHeads(
    out: UxItem[], fx: MobileFxAnchor[], regions: MobileRegion[], art: MobileArt, mentors: readonly MobileMentor[],
    rightX: number, top: number, bottom: number, fullText: string,
    /** 結算卡開著：只留頭像與專長章（不畫好感條），蓄勢的人也畫靜態頭像 */
    compact: boolean,
): void {
    if (mentors.length === 0) return;
    const avail = Math.max(0, bottom - top);
    const gaugeH = 18;
    const slotOf = (head: number): number => compact ? head + 8 : head + 4 + gaugeH + 6;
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
        if (m.burst && !compact) fx.push({ key: `col:${i}:${m.id}`, kind: 'column', x, y, w: head, h: head, head: item });
        else mentorHead(out, art, item);
        if (m.specialty) {
            // 角標整個放在頭像框左外側，不與框重疊（爆發頭像由 fx 另外畫，會蓋過 out 裡與框重疊的部分）
            const bx = x - 28;
            out.push({ k: 'dot', color: SKIN.white, x: bx, y: y + 2, w: 24, h: 24 });
            out.push({ k: 'dot', color: SKIN.stat[m.specialty], x: bx + 2, y: y + 4, w: 20, h: 20 });
            out.push(...glyph(m.specialty, rectOf(bx + 6, y + 8, 12, 12), SKIN.white, 0.13));
            statIcon(out, m.specialty, rectOf(bx + 1, y + 3, 22, 22));
        }
        if (compact) continue;
        const gy = y + head + 4;
        if (m.bond >= 100) {
            out.push({ k: 'box', style: 'badge', paint: flat(SKIN.pink), x, y: gy, w: head, h: gaugeH });
            txt(out, fullText, FONT, SKIN.ink, rectOf(x, gy - 1, head, gaugeH + 2));
        } else {
            out.push({ k: 'box', style: 'bar', paint: flat(SKIN.white), x, y: gy + 3, w: head, h: 10 });
            const fill = Math.max(6, (head - 4) * (m.bond / 100));
            out.push({ k: 'box', style: 'barFill', paint: flat(SKIN.pink), x: x + 2, y: gy + 5, w: fill, h: 6 });
        }
    }
    const used = n * slot;
    if (n > 0) regions.push({ name: 'heads', rect: rectOf(x - 8, top - 4, head + 11, used + moreH) });
    if (moreH > 0 && n < mentors.length) {
        txt(out, `+${mentors.length - n}`, FONT, SKIN.ink, rectOf(x, top + used, head, moreH), { outline: SKIN.white });
    }
}

// ── 面板：確認結算（矮卡）、事件／祈禱／打斷（大卡，上方是半身立繪） ──

/** 事件／祈禱／打斷的大面板（稿件 C）：左上名牌、右上？與返回、中央半身立繪（cover 置中裁切，不變形）、下方台詞框、全寬選項鈕（左標題、右效果） */
function eventScreen(out: UxItem[], regions: MobileRegion[], f: UxFrame, mobile: AcademyMobileData, panel: NonNullable<AcademySessionExtra['panel']>, opts: AcademyMobileOptions, T: (key: string, fallback: string) => string): void {
    const pad = 12;
    const gap = 8;
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const top = sy + 4;
    const backW = TAP;
    const backX = sx + sw - PAD - backW;
    const helpX = backX - 4 - TAP;
    // 左上名牌：頭像＋名字
    const nameW = Math.max(TAP * 2, Math.min(200, helpX - 8 - (sx + PAD)));
    card(out, rectOf(sx + PAD, top + 4, nameW, TAP), false, CHIP);
    out.push(...studentPlate(opts.art, mobile, rectOf(sx + PAD + 10, top + 10, TAP - 12, TAP - 12)));
    txt(out, mobile.studentName, 19, SKIN.ink, rectOf(sx + PAD + TAP, top + 4, nameW - TAP - 8, TAP), { align: 'left' });
    // 右上：？與返回（位置維持）
    helpButton(out, rectOf(helpX, top + 4, TAP, TAP));
    regions.push({ name: 'help', rect: rectOf(helpX, top + 4, TAP, TAP) });
    backButton(out, T('back', '返回'), rectOf(backX, top + 4, backW, TAP));
    regions.push({ name: 'back', rect: rectOf(backX, top + 4, backW, TAP) });
    // 由下往上排：選項鈕 → 台詞框 → 立繪（立繪的下緣接在台詞框上緣，cover 置中裁切，不變形）
    // 選項長句換行、按鈕跟著長高（版面在 AcademyMobileEventChoices）
    const blocks = eventChoiceBlocks(panel.buttons, sw - PAD * 2);
    const btnsH = eventChoicesHeight(blocks);
    const btnTop = sy + sh - 6 - btnsH;
    const titleH = panel.title ? 24 : 0;
    const heroTop = top + TAP + 8;
    // 台詞框依剩下的空間加高，立繪至少留 220
    const bodyMax = Math.max(120, Math.min(260, btnTop - gap - heroTop - 220 - titleH - pad * 2));
    const fit = uxFitText(panel.body, sw - PAD * 2 - pad * 2, bodyMax, 17, FONT);
    const bodyH = Math.max(40, Math.min(bodyMax, fit.height)) + 4;
    const dialogH = pad + titleH + bodyH + pad;
    const dialogY = btnTop - gap - dialogH;
    out.push(studentImage(opts.art, mobile, rectOf(sx, heroTop, sw, Math.max(1, dialogY - heroTop))));
    // 下方台詞框
    const dx = sx + PAD;
    const dw = sw - PAD * 2;
    card(out, rectOf(dx, dialogY, dw, dialogH), true);
    out.push({ k: 'image', path: '', bright: 1, x: dx, y: dialogY, w: dw, h: dialogH, action: 'noop' });
    let y = dialogY + pad;
    if (panel.title) {
        txt(out, panel.title, 17, SKIN.tealDeep, rectOf(dx + pad, y, dw - pad * 2, titleH), { align: 'left' });
        y += titleH;
    }
    out.push({ k: 'text', text: panel.body, size: fit.size, color: 'ink', tint: SKIN.ink, wrap: true, valign: 'top', align: 'left', x: dx + pad, y, w: dw - pad * 2, h: bodyH });
    drawEventChoices(out, panel.buttons, blocks, dx, btnTop, dw).forEach((rect, i) => regions.push({ name: `panelBtn${i}`, rect }));
    regions.push({ name: 'panel', rect: rectOf(dx, dialogY, dw, btnTop + btnsH - dialogY) });
}

/** 結算卡的字級與各列高（設計單位；360x640 換算後字仍有 16 螢幕像素） */
const SHEET_FONT = 18;
const SHEET_RIBBON = 40;
const SHEET_STATS = 100;

interface SheetPlan { title: string; body: string; bodyH: number; h: number }

/** 內文第一行當卡片標題；卡高跟著內容長，最高到 maxH（再長才縮字） */
export function sheetPlan(text: string, shown: readonly string[], w: number, maxH: number): SheetPlan {
    const lines = text.split('\n').filter((line) => shown.indexOf(line.trim()) < 0);
    const title = lines.length > 1 ? lines[0] : '';
    // 短行兩兩併在同一列（矮機型才放得下 16 像素的字）
    const rows: string[] = [];
    for (const line of lines.slice(title ? 1 : 0)) {
        const joined = rows.length > 0 ? `${rows[rows.length - 1]}　${line}` : '';
        if (joined && uxTextWidth(joined, SHEET_FONT) <= w - 32) rows[rows.length - 1] = joined;
        else rows.push(line);
    }
    const body = rows.join('\n');
    const fixed = 10 + SHEET_RIBBON + 6 + SHEET_STATS + 6 + 8 + TAP + 12;
    const want = Math.ceil(uxFitText(body, w - 24, 400, SHEET_FONT, SHEET_FONT).height) + 6;
    const bodyH = Math.max(SHEET_FONT * 2, Math.min(want, maxH - fixed));
    return { title, body, bodyH, h: fixed + bodyH };
}

/** 結算卡：名字配頭像＋回合標題、五屬性圖示（增加的跳數字）、其餘紀錄、全寬按鈕 */
export function confirmSheet(out: UxItem[], fx: MobileFxAnchor[], regions: MobileRegion[], panel: NonNullable<AcademySessionExtra['panel']>, mobile: AcademyMobileData, plan: SheetPlan, top: number, sx: number, sw: number, opts: AcademyMobileOptions, paint: UxButton['paint'] = BUTTON.green): void {
    const pad = 12;
    const x = sx + PAD;
    const w = sw - PAD * 2;
    const h = plan.h;
    card(out, rectOf(x, top, w, h), true, { ...CARD, fill: SKIN.white });
    out.push({ k: 'image', path: '', bright: 1, x, y: top, w, h, action: 'noop' });
    const ry = top + 10;
    const nameW = Math.ceil(uxTextWidth(mobile.studentName, SHEET_FONT)) + 8;
    const rw = Math.min(w - 20, nameW + SHEET_RIBBON + 20);
    out.push({ k: 'box', style: 'tag', paint: flat(SKIN.mint), x: x + 10, y: ry, w: rw, h: SHEET_RIBBON });
    out.push(...studentPlate(opts.art, mobile, rectOf(x + 16, ry + 2, SHEET_RIBBON - 4, SHEET_RIBBON - 4)));
    txt(out, mobile.studentName, SHEET_FONT, SKIN.tealDeep, rectOf(x + SHEET_RIBBON + 18, ry + 8, nameW, 24), { align: 'left' });
    const titleX = x + 10 + rw + 8;
    txt(out, sessionClip(plan.title, SHEET_FONT, x + w - pad - titleX), SHEET_FONT, SKIN.ink, rectOf(titleX, ry + 8, x + w - pad - titleX, 24), { align: 'right' });
    const statsY = ry + SHEET_RIBBON + 6;
    const cw = (w - 12) / Math.max(1, mobile.stats.length);
    mobile.stats.forEach((s, i) => {
        const cx = x + 6 + i * cw;
        const mid = cx + cw / 2;
        const before = opts.settleFrom?.find((b) => b.stat === s.stat)?.value;
        const gain = before === undefined ? 0 : s.value - before;
        if (gain > 0) out.push({ k: 'box', style: 'rowOn', paint: flat(SKIN.statPale[s.stat], 28), ...rectOf(cx + 2, statsY, cw - 4, SHEET_STATS) });
        const iconR = rectOf(mid - 20, statsY + 4, 40, 40);
        out.push({ k: 'dot', color: SKIN.stat[s.stat], ...iconR });
        out.push(...glyph(s.stat, rectOf(mid - 12, statsY + 12, 24, 24), SKIN.white, 0.11));
        statIcon(out, s.stat, iconR);
        txt(out, s.name, SHEET_FONT, SKIN.ink, rectOf(cx, statsY + 44, cw, 22));
        txt(out, String(s.value), SHEET_FONT, SKIN.stat[s.stat], rectOf(cx, statsY + 64, cw, gain > 0 ? 18 : 24));
        if (gain > 0) fx.push({ key: `pop:${s.stat}:${mobile.turnNo}:${gain}`, kind: 'pop', ...rectOf(cx, statsY + 79, cw, 22), text: `+${gain}`, size: 24, color: SKIN.stat[s.stat] });
    });
    const bodyY = statsY + SHEET_STATS + 6;
    const fit = uxFitText(plan.body, w - pad * 2, plan.bodyH, SHEET_FONT, FONT);
    out.push({ k: 'text', text: plan.body, size: fit.size, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, valign: 'middle', align: 'center', x: x + pad, y: bodyY, w: w - pad * 2, h: plan.bodyH });
    const btn = panel.buttons[0];
    if (btn) {
        const br = rectOf(x + pad, top + h - 12 - TAP, w - pad * 2, TAP);
        glossButton(out, { k: 'button', name: 'MobilePanel0', action: btn.action, style: 'gold', paint, mark: 'check', label: sessionClip(btn.label, 22, br.w - 60), size: 22, disabled: !btn.enabled, ...br });
        regions.push({ name: 'panelBtn0', rect: br });
    }
    regions.push({ name: 'panel', rect: rectOf(x, top, w, h) });
}

/** 疊層開著時拿掉底下所有可點項（按鈕、帶 action 的圖、點擊區），畫面還看得到但點不到 */
export function stripUnderlying(out: UxItem[], regions: MobileRegion[]): void {
    for (let i = out.length - 1; i >= 0; i--) {
        const it = out[i];
        if (it.k === 'button' || BUTTON_DECO.has(it) || (it.k === 'image' && !!it.action)) out.splice(i, 1);
    }
    regions.length = 0;
}

/** 選單：外出、食堂、夏訓、學識帳本（兩欄），點外面或「關閉」收起 */
export function menuSheet(out: UxItem[], regions: MobileRegion[], ex: AcademySessionExtra, f: UxFrame, barY: number, sx: number, sw: number, title: string, closeLabel: string): void {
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
    card(out, rectOf(x, y, w, h), true, { ...CARD, fill: SKIN.white });
    txt(out, title, 17, SKIN.ink, rectOf(x + pad, y + pad, w - pad * 2, 24), { align: 'left' });
    const ew = (w - pad * 2 - gap * (cols - 1)) / cols;
    entries.forEach((e, i) => {
        const ex0 = x + pad + (i % cols) * (ew + gap);
        const ey = y + pad + 24 + gap + Math.floor(i / cols) * (eh + gap);
        const inner = ew - 14;
        const label = fitOneLineSize(e.label, inner, 17, BTN_FONT);
        const sub = e.sub ? entrySub(e, FONT, inner) : null;
        out.push({
            k: 'button', name: `MobileEntry${i}`, action: e.action, style: 'row', paint: { ...BUTTON.white, fill: SKIN.mint, edge: SKIN.teal, radius: 36, sub: SKIN.dim }, offPaint: BUTTON.off, label: sessionClip(e.label, label, inner),
            ...(sub ? { sub: sub.text, subSize: sub.size } : {}), size: label, disabled: !e.enabled, x: ex0, y: ey, w: ew, h: eh,
        });
        regions.push({ name: `entry${i}`, rect: rectOf(ex0, ey, ew, eh) });
    });
    const closeY = y + h - pad - TAP;
    glossButton(out, { k: 'button', name: 'MobileMenuClose', action: 'menu', style: 'gold', paint: BUTTON.green, label: closeLabel, size: 18, x: x + pad, y: closeY, w: w - pad * 2, h: TAP });
    regions.push({ name: 'menuClose', rect: rectOf(x + pad, closeY, w - pad * 2, TAP) });
    regions.push({ name: 'menuPanel', rect: rectOf(x, y, w, h) });
}
