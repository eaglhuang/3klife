// @spec-source → 學府手機版訓練畫面（doc_spec_0302 第 6 節，使用者裁定 2026-12-23）；稿件 A（選課）、C（事件）
/**
 * AcademyMobileLayout — 學府修業主畫面的手機直式版面（純 TS，不依賴 cc，可單元測試）。
 *
 * 只有「直式且旗標開且有手機版資料」才用（見 academyMobileEligible）；其餘情況回到 AcademySessionLayout。
 * 外觀「生活模擬風」（色票在 AcademyMobileSkin）。構圖由上而下：回合／目標／返回、所選課卡片＋說明鈕、
 * 學員大立繪（頭上心情泡泡）與右側陪練 Q 頭、五張課程卡、暫離／選單／商店／休息／修習、學員狀態卡（精力、學識點、五圍）。
 * 選課兩下制：第一下 course:<stat> 選取，再按同一顆或「決定」才送 train。
 * 所有文字用 ui.academy.mobile.* 鍵查語系，查不到用中文備援。
 */
import { uxFitText, uxFrame, uxTextWidth, type UxButton, type UxFrame, type UxHead, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';
import { sessionText, type AcademySessionExtra, type AcademySessionPageView, type SessionCourseInput, type SessionTextLookup } from './AcademySessionPageModel';
import { entrySub, fitOneLineSize, sessionClip } from './AcademySessionLayout';
import { academyLessonPrefs, courseRoster, mentorRingLit } from './AcademyMobileTypes';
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
    /** 剛結算那堂課裡陪練帶來的增加量（已含在總增加量內）；0 或沒給就不寫 */
    settleBonus?: number;
}

/** 蓄勢爆發的動態錨點：重畫時由 AcademyMobileFx 對應節點；蓄勢中的陪練頭像也由它畫（會晃動），UxPainter 不畫這一顆 */
export interface MobileFxAnchor { key: string; kind: 'column' | 'mini' | 'pop'; x: number; y: number; w: number; h: number; head?: UxHead; text?: string; size?: number; color?: string }
/** 重要元素的位置（測試用：不重疊、不出界） */
export interface MobileRegion { name: string; rect: UxRect }
export interface AcademyMobileScreen { frame: UxFrame; items: UxItem[]; fx: MobileFxAnchor[]; regions: MobileRegion[] }

export { MOBILE_STAT_COLOR } from './AcademyMobilePalette';
import { BUTTON, CARD, CHIP, SKIN, PILL, flat, glyph, moodFace } from './AcademyMobileSkin';
import { APT_TEXT, STAT_DEEP, aptitudeLabel, statRow, trainCircle } from './AcademyTrainDock';
import { statIconStem } from '../core/AcademyIconMap';
import { splitLessonGain } from './AcademyLessonSplit';
import { drawEventChoices, eventChoiceBlocks, eventChoicesHeight } from './AcademyMobileEventChoices';

const PAD = 8;
/** 按鈕高（設計單位）：360x640 矮機型換算約 0.89 螢幕像素／單位，68 單位 ≈ 60 螢幕像素以上 */
const TAP = 68;
// 小字下限：360x640 換算約 0.89 螢幕像素／單位，16 單位 ≈ 14 螢幕像素（使用者裁定手機小字至少 14px）
const FONT = 16;
/** 按鈕字級（設計單位）：360x640 約 16 螢幕像素 */
const BTN_FONT = 16;
/** 課程場地名（語系鍵 ui.academy.mobile.place_<stat>）；場景圖對照見 AcademyMobileArt */
export const PLACE_NAME: Readonly<Record<AcademyStatKey, string>> = { str: '練武場', lea: '校場', int: '書齋', pol: '議事堂', cha: '樂坊' };

/** 上課頂牌：「課名 Lv・場地」 */
export function lessonPlaque(lookup: SessionTextLookup, stat: AcademyStatKey, name: string, level: number): string {
    const place = sessionText(lookup, `ui.academy.mobile.place_${stat}`, PLACE_NAME[stat]);
    return sessionText(lookup, 'ui.academy.mobile.lesson.plaque', '{0} Lv{1}・{2}', name, level, place);
}

/** 本次預覽：total＝引擎預估增加；bonus＝其中陪練帶來的部分（與上課演出同一套拆法） */
export function coursePreview(course: MobileCourse): { total: number; bonus: number } {
    const base = Math.round((course.gain * 100) / (100 + Math.max(0, course.bonusPct)));
    const split = splitLessonGain(course.stat, course.gain, base, course.mentors);
    return { total: split.total, bonus: Math.max(0, split.total - split.base) };
}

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
    out.push({ k: 'image', ...imageOf(paths), bright: 1, fit: 'contain', round: true, ...rectOf(r.x + 2, r.y + 2, r.w - 4, r.h - 4) });
}

/** 右上返回與說明（選課、事件共用） */
function backButton(out: UxItem[], label: string, r: UxRect): void {
    glossButton(out, { k: 'button', name: 'MobileBack', action: 'leave', style: 'danger', paint: BUTTON.blue, label, size: BTN_FONT, icon: 'left', ...r });
}
function helpButton(out: UxItem[], r: UxRect): void {
    glossButton(out, { k: 'button', name: 'MobileHelp', action: 'help', style: 'dark', paint: BUTTON.white, label: '？', size: 26, ...r });
}

/** 快訊預留高（CSS px，兩行以內；字級 22 CSS px） */
const TOAST_H = 80;

/** 由下往上的分層：功能列 → 決定 → 圓鈕扇形 → 五維格 → 本次預覽；版面與快訊位置共用 */
function dockRows(f: UxFrame): { barY: number; decideY: number; circleBottom: number; statsY: number; previewY: number } {
    const barY = f.safe.y + f.safe.h - 4 - BAR_H;
    const decideY = barY - 6 - DECIDE_H;
    const circleBottom = decideY - 2;
    // 選中課上方的失敗率＋精力兩行標籤（FAIL2_H）要放在五維格上方，留足空間不蓋到數值格
    const statsY = circleBottom - CIRCLE_ON - Math.max(...FAN_DROP) - FAIL2_ROOM - STAT_H;
    return { barY, decideY, circleBottom, statsY, previewY: statsY - PREVIEW_H };
}

/** 阿米的共用武將圖 id（讀取器缺圖時寫名字暫代；名字走 life.find.name.ami） */
export const AMI_GENERAL_ID = 'ami';
/** 阿米泡泡上方頭像＋名字那一列高 */
const AMI_HEADER_H = 34;

/** 快訊佔的範圍（版面單位）：停在能力列上方，下面的能力列、圓鈕、按鈕一顆都不蓋到 */
export function academyMobileToastRect(f: UxFrame): UxRect {
    const h = TOAST_H / f.scale;
    return rectOf(f.safe.x, dockRows(f).previewY - 6 - h, f.safe.w, h);
}

/** 學府手機直式：一般快訊的中心比例（畫面高度比例，由上往下）；上課與爆發演出時整個暫停 */
export function academyMobileToastTopRatio(width: number, height: number, insets: UxInsets = { top: 0, bottom: 0, left: 0, right: 0 }): number {
    if (!(width > 0) || !(height > 0)) return ACADEMY_MOBILE_TOAST_FALLBACK_RATIO;
    const f = uxFrame(width, height, insets);
    const r = academyMobileToastRect(f);
    return Math.min(0.9, Math.max(0.05, ((r.y + r.h / 2) * f.scale) / height));
}
/** 無效尺寸時退回的比例 */
const ACADEMY_MOBILE_TOAST_FALLBACK_RATIO = 0.25;

/** 頂排高（回合卡） */
const HEAD_ROW_H = 76;
/** 頂排右側兩顆鈕（？、返回） */
const TOP_BTN = 52;
/** 課名紅帶 */
const RIBBON_W = 236;
const RIBBON_H = 54;
/** 五維格高、其上本次預覽列高 */
const STAT_H = 56;
const PREVIEW_H = 22;
/** 訓練圓鈕：沒選、選中、間距；扇形各顆往下沉的量 */
const CIRCLE = 64;
const CIRCLE_ON = 80;
const CIRCLE_GAP = 5;
const FAN_DROP = [0, 10, 14, 10, 0];
/** 選中課的失敗率＋精力兩行標籤高，與它上方要留的空間（五維格上緣往上讓出） */
const FAIL2_H = 34;
const FAIL2_ROOM = 42;
/** 決定列上的兩顆小開關（精簡版、快轉）：寬、高 */
const TOGGLE_W = 100;
/** 決定鈕、最下面功能列高 */
const DECIDE_H = 48;
const BAR_H = 48;
/** 陪練直排大頭上下限 */
const COLUMN_HEAD_MAX = 60;
const COLUMN_HEAD_MIN = 52;
/** 失敗率的紅 */
const RISK = '#c0362c';

/** 五顆訓練圓鈕扇形排開：置中、下緣對齊 bottom、中間的往下沉，選中的放大（純函式） */
export function fanCircleRects(count: number, selected: number, center: number, bottom: number): UxRect[] {
    const sizes = Array.from({ length: count }, (_, i) => (i === selected ? CIRCLE_ON : CIRCLE));
    let x = center - (sizes.reduce((sum, d) => sum + d, 0) + CIRCLE_GAP * Math.max(0, count - 1)) / 2;
    return sizes.map((d, i) => {
        const r = rectOf(x, bottom - Math.max(...FAN_DROP) - d + (FAN_DROP[i] ?? 0), d, d);
        x += d + CIRCLE_GAP;
        return r;
    });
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

    // ── 由下往上排：功能列 → 決定 → 圓鈕扇形 → 五維格 ──
    const { barY, decideY, circleBottom, statsY, previewY } = dockRows(f);

    // ── 大立繪占滿整頁（最先畫，四周的資訊壓在它上面） ──
    const top = sy + 4;
    out.push(studentImage(opts.art, mobile, rectOf(sx, top + HEAD_ROW_H, sw, Math.max(1, sy + sh - top - HEAD_ROW_H))));

    // ── 頂排：剩餘回合、目標與精力、？、返回 ──
    const backX = sx + sw - 6 - TOP_BTN;
    const helpX = backX - 4 - TOP_BTN;
    const turnR = rectOf(sx + 6, top, 66, HEAD_ROW_H - 4);
    card(out, turnR, false, { ...CARD, radius: 24 });
    out.push({ k: 'box', style: 'tag', paint: flat('#2f8fc0', 14), ...rectOf(turnR.x + 3, turnR.y + 3, turnR.w - 6, 22) });
    txt(out, T('rounds_left', '剩餘回合'), 14, SKIN.white, rectOf(turnR.x + 4, turnR.y + 4, turnR.w - 8, 20));
    txt(out, String(mobile.turnsLeft), 30, SKIN.ink, rectOf(turnR.x + 4, turnR.y + 28, turnR.w - 8, 38));
    reg('turn', turnR);

    const goalR = rectOf(turnR.x + turnR.w + 4, top, helpX - 4 - turnR.x - turnR.w - 4, 48);
    const goalAll = (ex.goalLines ?? []).map((g) => g.text).join('\n');
    const goalFirst = (ex.goalLines ?? [])[0]?.text ?? '';
    const gw = goalR.w - 12;
    const fitAll = uxFitText(goalAll, gw, goalR.h - 6, 14, 14);
    const two = goalTwoLines(goalFirst);
    const twoFits = !!two && uxFitText(two, gw, goalR.h - 6, 14, 14).fits;
    const goalText = fitAll.fits ? goalAll : twoFits ? two : sessionClip(goalFirst, 14, gw * 2 - 14);
    if (goalText) {
        card(out, goalR, false, { ...CARD, radius: 24 });
        out.push({ k: 'text', text: goalText, size: 14, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, valign: 'middle', align: 'left', x: goalR.x + 7, y: goalR.y + 3, w: gw, h: goalR.h - 6 });
    }
    reg('goal', goalR);

    const er = rectOf(goalR.x, goalR.y + goalR.h + 4, goalR.w, 20);
    const ratio = mobile.energyMax > 0 ? Math.max(0, Math.min(1, mobile.energy / mobile.energyMax)) : 0;
    out.push({ k: 'box', style: 'bar', paint: flat(SKIN.track), ...er });
    if (ratio > 0) out.push({ k: 'box', style: 'barFill', paint: flat(ratio < 0.35 ? SKIN.gold : '#7fd3c0'), ...rectOf(er.x + 2, er.y + 2, Math.max(er.h - 4, (er.w - 4) * ratio), er.h - 4) });
    txt(out, `${T('energy', '精力')} ${mobile.energy}/${mobile.energyMax}`, 14, SKIN.ink, rectOf(er.x + 4, er.y + 1, er.w - 8, 18), { outline: SKIN.white });
    reg('energy', er);

    helpButton(out, rectOf(helpX, top, TOP_BTN, TOP_BTN));
    reg('help', rectOf(helpX, top, TOP_BTN, TOP_BTN));
    backButton(out, T('back', '返回'), rectOf(backX, top, TOP_BTN, TOP_BTN));
    reg('back', rectOf(backX, top, TOP_BTN, TOP_BTN));
    if (ex.mood) {
        const label = sessionClip(ex.mood.label, 14, 70);
        const w = 34 + Math.ceil(uxTextWidth(label, 14));
        const chip = rectOf(sx + sw - 6 - w, top + TOP_BTN + 4, w, 22);
        out.push({ k: 'box', style: 'paper', paint: CHIP, ...chip });
        out.push({ k: 'dot', color: SKIN.mood[ex.mood.id] ?? SKIN.teal, ...rectOf(chip.x + 3, chip.y + 1, 20, 20) });
        out.push(...glyph(moodFace(ex.mood.id), rectOf(chip.x + 5, chip.y + 3, 16, 16), SKIN.white, 0.09));
        txt(out, label, 14, SKIN.ink, rectOf(chip.x + 27, chip.y + 2, chip.w - 30, 18));
        reg('mood', chip);
    }

    // ── 課名紅帶（屬性色）：還沒選課就先帶出第一堂 ──
    const headStat: AcademyStatKey = selStat ?? ((ex.courses[0]?.stat ?? 'str') as AcademyStatKey);
    const headCourse = course(headStat);
    const ribbon = rectOf(sx + 6, top + HEAD_ROW_H + 4, RIBBON_W, RIBBON_H);
    if (headCourse) {
        out.push({ k: 'box', style: 'tag', paint: flat(STAT_DEEP[headStat], 16), ...ribbon });
        const iconR = rectOf(ribbon.x + 6, ribbon.y + 8, 38, 38);
        out.push({ k: 'dot', color: SKIN.white, ...rectOf(iconR.x - 2, iconR.y - 2, 42, 42) });
        out.push({ k: 'dot', color: SKIN.stat[headStat], ...iconR });
        out.push(...glyph(headStat, rectOf(iconR.x + 8, iconR.y + 8, 22, 22), SKIN.white, 0.11));
        statIcon(out, headStat, iconR);
        const tx = iconR.x + iconR.w + 8;
        const tw = ribbon.x + ribbon.w - 8 - tx;
        const title = `${headCourse.name} ${T('lv', 'Lv{0}', mobile.facilityLevel ?? 0)}`;
        const size = fitOneLineSize(title, tw, 21, 14);
        txt(out, sessionClip(title, size, tw), size, SKIN.white, rectOf(tx, ribbon.y + 4, tw, 26), { align: 'left' });
        const place = `${T(`place_${headStat}`, PLACE_NAME[headStat])}　${T('preview_mentor', '教官 +{0}%', headCourse.bonusPct)}`;
        txt(out, sessionClip(place, 14, tw), 14, SKIN.white, rectOf(tx, ribbon.y + 31, tw, 18), { align: 'left' });
    }
    reg('banner', ribbon);

    // 休息結算（沒有上課前五圍）：學員臉旁彈一個開心的音符
    const midX = sx + sw / 2;
    if (panelKind === 'confirm' && !opts.settleFrom) {
        fx.push({ key: `pop:rest:${mobile.turnNo}`, kind: 'pop', ...rectOf(midX + 44, ribbon.y + 70, 48, 48), text: '♪', size: 40, color: SKIN.teal });
    }

    const sheet = panelKind === 'confirm';
    const shownMentors = courseRoster(mobile, selStat);
    if (view.dialogue && !sheet) {
        // 阿米的引導句：泡泡上方畫阿米的頭像與名字；其他學生台詞照舊
        const amiSays = view.dialogueSpeaker === 'ami';
        const bw = 148;
        const fit = uxFitText(view.dialogue, bw - 20, 84, 14, 14);
        const textH = Math.min(fit.height, 84) + 4;
        const headerH = amiSays ? AMI_HEADER_H : 0;
        const bh = textH + 12 + headerH;
        const by = Math.max(ribbon.y + ribbon.h + 8, Math.min(sy + sh * 0.36, previewY - 8 - bh));
        out.push({ k: 'box', style: 'paper', paint: { ...CARD, radius: 28 }, tail: 9, ...rectOf(sx + PAD, by, bw, bh) });
        if (amiSays) {
            out.push({ k: 'head', id: AMI_GENERAL_ID, shared: true, x: sx + PAD + 8, y: by + 6, w: 30, h: 30 });
            txt(out, T('ami_name', '阿米'), 16, SKIN.tealDeep, rectOf(sx + PAD + 44, by + 6, bw - 52, 28), { align: 'left' });
        }
        out.push({ k: 'text', text: view.dialogue, size: fit.size, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, valign: 'middle', align: 'left', x: sx + PAD + 10, y: by + 6 + headerH, w: bw - 20, h: textH });
        reg('bubble', rectOf(sx + PAD, by, bw, bh));
    }
    // 右側一直排教官大頭（分鏡格 1）；結算時不擺在主角旁
    if (!sheet) columnHeads(out, fx, regions, opts.art, shownMentors, sx + sw - 10, top + TOP_BTN + 34, statsY - 4, T('full', '滿'));

    // ── 五維＋學識點（選中課那格上方寫本次預覽）──
    const statR = rectOf(sx + 6, statsY, sw - 12, STAT_H);
    statRow(out, regions, mobile, panel ? undefined : selCourse, statR, T);
    if (!selCourse && !sheet) {
        const hint = T('pick_hint', '點選一堂課，再按一次開始上課');
        const w = Math.min(statR.w, Math.ceil(uxTextWidth(hint, 14)) + 16);
        const hr = rectOf(midX - w / 2, previewY, w, 20);
        out.push({ k: 'box', style: 'paper', paint: CHIP, ...hr });
        txt(out, sessionClip(hint, 14, w - 10), 14, SKIN.ink, rectOf(hr.x + 5, hr.y + 1, w - 10, 18));
    }

    if (!sheet) {
        // ── 五顆訓練圓鈕扇形排開 ──
        const at = ex.courses.findIndex((c) => c.selected);
        const circles = fanCircleRects(ex.courses.length, at, midX, circleBottom);
        ex.courses.forEach((c, i) => {
            const mc = course(c.stat ?? 'str');
            const r = circles[i];
            trainCircle(out, fx, i, c, mc, r, mobile.facilityLevel ?? 0, T, `MobileCourse${i}`, i === at);
            if (mc?.aptitude) {
                const [key, fallback] = APT_TEXT[mc.aptitude];
                aptitudeLabel(out, r, sessionText(opts.lookup, key, fallback));
            }
            reg(`course${i}`, r);
            const fail = mc?.failPct ?? 0;
            if (i !== at && fail > 0 && !mc?.blocked) {
                const tag = rectOf(r.x + 8, r.y - 22, r.w - 16, 20);
                out.push({ k: 'box', style: 'tag', paint: flat(RISK, 10), ...tag });
                txt(out, `${fail}%`, 14, SKIN.white, rectOf(tag.x + 1, tag.y + 1, tag.w - 2, 18));
            }
        });
        const on = at >= 0 ? circles[at] : undefined;
        if (on && selCourse) {
            const keep = (w: number): number => Math.max(sx + 4, Math.min(sx + sw - 4 - w, on.x + (on.w - w) / 2));
            const label = `${T('fail_rate', '失敗率')} ${selCourse.failPct}%`;
            // 引擎有給精力預覽就分兩行：失敗率在上、精力 −y 在下（y 取引擎的消耗上限）
            const energy = selCourse.energyCost !== undefined ? `${T('energy', '精力')} −${selCourse.energyCost}` : '';
            const w = Math.ceil(Math.max(uxTextWidth(label, 14), energy ? uxTextWidth(energy, 14) : 0)) + 14;
            const th = energy ? FAIL2_H : 22;
            const tag = rectOf(keep(w), on.y - th, w, th);
            out.push({ k: 'box', style: 'tag', paint: flat(selCourse.failPct >= 10 ? RISK : '#2f8fc0', 11), ...tag });
            if (energy) {
                txt(out, label, 14, SKIN.white, rectOf(tag.x + 4, tag.y + 1, tag.w - 8, 16));
                txt(out, energy, 14, SKIN.white, rectOf(tag.x + 4, tag.y + 17, tag.w - 8, 16));
            } else txt(out, label, 14, SKIN.white, rectOf(tag.x + 4, tag.y + 2, tag.w - 8, 18));
            reg('fail', tag);
            if (selCourse.burst) {
                const text = T('burst', '蓄勢爆發');
                const bw = Math.ceil(uxTextWidth(text, 14)) + 14;
                const br = rectOf(keep(bw) + (keep(w) < midX ? w + 4 : -w - 4), tag.y + 1, bw, 20);
                out.push({ k: 'box', style: 'tag', paint: flat(SKIN.gold, 10), ...br });
                txt(out, text, 14, SKIN.ink, rectOf(br.x + 4, br.y + 1, br.w - 8, 18));
                reg('burst', br);
            }
        }

        // 已選圓鈕下方的小提示：再點一次就開始
        if (on && selCourse && !selCourse.blocked) {
            const hint = T('tap_again', '再點開始');
            const w = Math.ceil(uxTextWidth(hint, 14)) + 14;
            // 決定列兩端是開關，「再點開始」放在決定列正中
            const hr = rectOf(midX - w / 2, decideY + (DECIDE_H - 22) / 2, w, 22);
            out.push({ k: 'box', style: 'tag', paint: flat(SKIN.gold, 11), ...hr });
            txt(out, hint, 14, SKIN.ink, rectOf(hr.x + 4, hr.y + 2, hr.w - 8, 18));
            reg('tapAgain', hr);
        }

        // 決定列兩端的小開關：精簡版（左）、快轉（右）；填色＋勾勾表示開
        const toggle = (name: string, action: string, label: string, on: boolean, x: number): void => {
            const r = rectOf(x, decideY, TOGGLE_W, DECIDE_H);
            const paint: UxButton['paint'] = on ? { fill: SKIN.tealDeep, edge: SKIN.white, line: 3, radius: PILL, text: SKIN.white } : { fill: SKIN.white, edge: SKIN.tealDeep, line: 3, radius: PILL, text: SKIN.ink };
            out.push({ k: 'button', name, action, style: 'row', paint, label, size: 14, ...r });
            reg(action.replace(':', '_'), r);
            const box = rectOf(r.x + 8, r.y + (r.h - 16) / 2, 16, 16);
            out.push({ k: 'box', style: 'paper', paint: { fill: SKIN.white, edge: SKIN.tealDeep, line: 2, radius: 4 }, ...box });
            if (on) out.push({ k: 'shape', color: SKIN.tealDeep, paths: [[0.18, 0.52, 0.42, 0.76, 0.84, 0.26]], stroke: 3, ...box });
        };
        toggle('MobileBrief', 'toggle:brief', T('brief_toggle', '精簡版'), academyLessonPrefs.brief, sx + 6);
        toggle('MobileFast', 'toggle:fast', T('fast_toggle', '快轉'), academyLessonPrefs.fast, sx + sw - 6 - TOGGLE_W);

        // 最下面功能列：選單、紀錄、商店、休息，右下角固定大「開始上課」
        let bx = sx + 6;
        const add = (name: string, id: string, action: string, label: string, w: number, paint: UxButton['paint'], disabled: boolean, why = ''): void => {
            const r = rectOf(bx, barY, w, BAR_H);
            out.push({ k: 'button', name, action, style: 'row', paint, offPaint: BUTTON.off, label, size: 18, ...(why ? { sub: why, subSize: 14 } : {}), disabled, ...r });
            reg(id, r);
            bx += w + 6;
        };
        // 前四顆至少 56 CSS px 寬（手指好按）；開始上課仍最大、放最右
        add('MobileMenu', 'menu', 'menu', T('menu', '選單'), 56, BUTTON.white, false);
        // 紀錄：開進度回顧（只讀，返回後仍在選課）
        add('MobileRecord', 'record', 'record', T('record', '紀錄'), 56, BUTTON.white, false);
        if (ex.shopEntry.visible) add('MobileShop', 'shop', 'shop', T('shop', '商店'), 56, BUTTON.white, !ex.shopEntry.enabled);
        const [restLabel, restWhy] = view.rest.label.split('\n');
        // 休息原因放不下就不畫第二行（不壓到開始鈕）
        const startW = Math.max(120, Math.round(sw * 0.3));
        add('MobileRest', 'rest', 'rest', restLabel, sx + sw - 6 - startW - 6 - bx, BUTTON.gold, !view.rest.enabled, restWhy ? sessionClip(restWhy, 14, sx + sw - 12 - startW - bx - 8) : '');
        const dr = rectOf(sx + sw - 6 - startW, barY, startW, BAR_H);
        glossButton(out, { k: 'button', name: 'MobileDecide', action: 'train', style: 'gold', paint: BUTTON.green, label: T('start_class', '開始上課'), size: 22, disabled: !selected || !view.train.enabled || !!selCourse?.blocked, ...dr });
        reg('decide', dr);
    }

    // 疊層（確認結算矮卡、選單）開著：底下的按鈕、點圖、區域全部拿掉，只留疊層自己的可點項
    if (panelKind === 'confirm' && panel) {
        stripUnderlying(out, regions);
        settleStrip(out, fx, regions, panel, mobile, rectOf(0, 0, f.w, f.h), sx + PAD, sw - PAD * 2, sy + sh - 4, opts);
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

/** 頭像下方好感條高、彩圈外擴 */
const GAUGE_H = 18;
const RING = 5;
/** 彩圈的顏色（順時針一圈） */
const RING_COLORS = ['#ff5a5f', '#ffb020', '#3cc47c', '#2c9fdc', '#8b6bd8', '#f2799c'];

/** 彩圈：六段不同顏色的弧 */
function rainbowRing(out: UxItem[], r: UxRect): void {
    const n = RING_COLORS.length;
    RING_COLORS.forEach((color, i) => {
        const path: number[] = [];
        for (let k = 0; k <= 5; k++) {
            const a = ((i + k / 5) / n) * Math.PI * 2 - Math.PI / 2;
            path.push(0.5 + 0.47 * Math.cos(a), 0.5 + 0.47 * Math.sin(a));
        }
        out.push({ k: 'shape', color, paths: [path], stroke: RING, ...r });
    });
}

/** 一顆陪練大頭：蓄勢彩圈、頭像、專長章、好感條（滿了寫 fullText）；compact＝只留靜態頭像。直拿直排與橫拿橫排共用 */
export function mentorBadge(
    out: UxItem[], fx: MobileFxAnchor[], art: MobileArt, m: MobileMentor, r: UxRect, fxKey: string, fullText: string, compact: boolean,
): void {
    const { x, y, w: head } = r;
    if (mentorRingLit(m) && !compact) rainbowRing(out, rectOf(x - RING, y - RING, head + RING * 2, head + RING * 2));
    // 頭像圖載到才畫（圓盤與性別圈一起）；載不到就留空，不畫灰影
    const item: UxHead = { k: 'head', id: m.id, hideIfMissing: true, x, y, w: head, h: head };
    if (mentorRingLit(m) && !compact) fx.push({ key: fxKey, kind: 'column', x, y, w: head, h: head, head: item });
    else mentorHead(out, art, item);
    if (compact) return;
    const gy = y + head + 3;
    // 專長章放在好感條左端：不與頭像框重疊（蓄勢頭像由 fx 另外畫，會蓋過重疊的部分）
    const badge = m.specialty ? 18 : 0;
    if (m.specialty) {
        out.push({ k: 'dot', color: SKIN.white, x: x - 2, y: gy - 1, w: 20, h: 20 });
        out.push({ k: 'dot', color: SKIN.stat[m.specialty], x: x - 1, y: gy, w: 18, h: 18 });
        out.push(...glyph(m.specialty, rectOf(x + 3, gy + 4, 10, 10), SKIN.white, 0.13));
        statIcon(out, m.specialty, rectOf(x - 2, gy - 1, 20, 20));
    }
    const gx = x + badge;
    const gw = head - badge;
    if (m.bond >= 100) {
        out.push({ k: 'box', style: 'badge', paint: flat(SKIN.gold), x: gx, y: gy, w: gw, h: GAUGE_H });
        txt(out, fullText, FONT, SKIN.ink, rectOf(gx, gy - 1, gw, GAUGE_H + 2));
    } else {
        out.push({ k: 'box', style: 'bar', paint: flat(SKIN.white), x: gx, y: gy + 4, w: gw, h: 10 });
        const fill = Math.min(gw - 4, Math.max(6, (gw - 4) * (m.bond / 100)));
        out.push({ k: 'box', style: 'barFill', paint: flat(SKIN.pink), x: gx + 2, y: gy + 6, w: fill, h: 6 });
    }
}

/** 右側陪練大頭一直排：蓄勢中的套彩圈，下方好感條（滿了寫「滿」）與專長章；放不下的標「+N」 */
function columnHeads(
    out: UxItem[], fx: MobileFxAnchor[], regions: MobileRegion[], art: MobileArt, mentors: readonly MobileMentor[],
    rightX: number, top: number, bottom: number, fullText: string,
): void {
    if (mentors.length === 0) return;
    const avail = Math.max(0, bottom - top);
    const head = Math.max(COLUMN_HEAD_MIN, Math.min(COLUMN_HEAD_MAX, Math.floor(avail / mentors.length) - GAUGE_H - RING));
    const slot = head + GAUGE_H + RING;
    let n = Math.min(mentors.length, Math.floor(avail / slot));
    if (n < mentors.length) n = Math.max(0, Math.min(n, Math.floor((avail - 20) / slot)));
    const x = rightX - head;
    for (let i = 0; i < n; i++) mentorBadge(out, fx, art, mentors[i], rectOf(x, top + RING + i * slot, head, head), `col:${i}:${mentors[i].id}`, fullText, false);
    const moreH = n < mentors.length ? 20 : 0;
    if (n > 0) regions.push({ name: 'heads', rect: rectOf(x - RING, top, head + RING, n * slot + moreH) });
    if (moreH > 0) txt(out, `+${mentors.length - n}`, FONT, SKIN.ink, rectOf(x, top + n * slot, head, moreH), { outline: SKIN.white });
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

/** 這次結算有增加的能力 */
export function settledGains(mobile: AcademyMobileData, from: readonly { stat: AcademyStatKey; value: number }[] | undefined): { stat: AcademyStatKey; name: string; value: number; gain: number }[] {
    return mobile.stats
        .map((s) => ({ stat: s.stat, name: s.name, value: s.value, gain: s.value - (from?.find((b) => b.stat === s.stat)?.value ?? s.value) }))
        .filter((s) => s.gain > 0);
}

/** 結算細條的字級（大字／小字） */
const STRIP_FONT = 18;
const STRIP_NOTE = 14;
const BONUS_TINT = '#1f6fc4';

/** 中文避頭：自己先斷行，收尾標點不落在行首，「（1）」這種括號整組不拆 */
export function kinsokuWrap(text: string, size: number, width: number): string {
    const units = text.match(/（[^（）]{0,6}）[，。；：、！？]*|[0-9A-Za-z+\-%]+[，。；：、！？）」』]*|[\s\S][，。；：、！？）」』]*/g) ?? [];
    let out = '';
    let line = '';
    for (const u of units) {
        if (line && uxTextWidth(line + u, size) > width) { out += `${line.trimEnd()}\n`; line = ''; }
        line += u;
    }
    return out + line;
}

/**
 * 分鏡格 3：下方一條細條「武力 +12（友情加成 +4）」＋能力條＋其餘紀錄；不用大卡、不用按鈕，點任何地方就繼續。
 * bottom 是細條下緣；full 是整個畫面（擋點擊兼「繼續」）。
 */
export function settleStrip(out: UxItem[], fx: MobileFxAnchor[], regions: MobileRegion[], panel: NonNullable<AcademySessionExtra['panel']>, mobile: AcademyMobileData, full: UxRect, x: number, w: number, bottom: number, opts: AcademyMobileOptions): void {
    const pad = 12;
    const gains = settledGains(mobile, opts.settleFrom);
    const [main, ...rest] = gains;
    const shown = mobile.stats.map((s) => `${s.name} +${s.value - (opts.settleFrom?.find((b) => b.stat === s.stat)?.value ?? s.value)}`);
    const lines = panel.body.split('\n').map((line) => line.trim()).filter((line) => line && shown.indexOf(line) < 0);
    const title = lines.length > 1 ? lines[0] : '';
    // 稿上是細條：只帶其他能力的增加；沒有任何能力增加時才顯示結果文字
    const note = (main ? rest.map((s) => `${s.name} +${s.gain}`) : lines.slice(title ? 1 : 0)).join('　');
    const inner = w - pad * 2;
    const wrapped = kinsokuWrap(note, STRIP_NOTE, inner);
    const noteH = note ? Math.min(Math.ceil(uxFitText(wrapped, inner, 400, STRIP_NOTE, STRIP_NOTE).height) + 4, 84) : 0;
    const h = 8 + 26 + (main ? 14 : 0) + noteH + 20 + 6;
    const r = rectOf(x, bottom - h, w, h);
    out.push({ k: 'image', path: '', bright: 1, ...full, action: panel.buttons[0]?.enabled ? panel.buttons[0].action : 'noop' });
    card(out, r, true, { ...CARD, fill: SKIN.white });
    let y = r.y + 8;
    let tx = x + pad;
    if (main) {
        const nw = Math.ceil(uxTextWidth(main.name, STRIP_FONT)) + 4;
        txt(out, main.name, STRIP_FONT, SKIN.ink, rectOf(tx, y + 1, nw, 24), { align: 'left' });
        tx += nw + 4;
        const num = `+${main.gain}`;
        const pw = Math.ceil(uxTextWidth(num, 22)) + 8;
        fx.push({ key: `pop:${main.stat}:${mobile.turnNo}:${main.gain}`, kind: 'pop', ...rectOf(tx, y, pw, 26), text: num, size: 22, color: SKIN.stat[main.stat] });
        tx += pw + 4;
        const bonus = opts.settleBonus ?? 0;
        if (bonus > 0 && bonus <= main.gain) {
            const label = sessionText(opts.lookup, 'ui.academy.mobile.settle_bonus', '（友情加成 +{0}）', bonus);
            const lw = Math.min(x + w - pad - tx, Math.ceil(uxTextWidth(label, STRIP_NOTE)) + 4);
            txt(out, sessionClip(label, STRIP_NOTE, lw), STRIP_NOTE, BONUS_TINT, rectOf(tx, y + 2, lw, 22), { align: 'left' });
            tx += lw + 4;
        }
    }
    const titleW = x + w - pad - tx;
    if (title && titleW > 40) txt(out, sessionClip(title, STRIP_NOTE, titleW), STRIP_NOTE, SKIN.dim, rectOf(tx, y + 2, titleW, 22), { align: 'right' });
    y += 26;
    if (main) {
        const bar = rectOf(x + pad, y + 2, inner, 8);
        out.push({ k: 'box', style: 'bar', paint: flat(SKIN.track), ...bar });
        const pct = mobile.statCap > 0 ? Math.max(0, Math.min(1, main.value / mobile.statCap)) : 0;
        if (pct > 0) out.push({ k: 'box', style: 'barFill', paint: flat(SKIN.stat[main.stat]), ...rectOf(bar.x, bar.y, Math.max(bar.h, bar.w * pct), bar.h) });
        y += 14;
    }
    if (note) {
        const fit = uxFitText(wrapped, inner, noteH, STRIP_NOTE, STRIP_NOTE);
        out.push({ k: 'text', text: wrapped, size: fit.size, color: 'ink', tint: SKIN.ink, bold: true, wrap: true, valign: 'middle', align: 'center', x: x + pad, y, w: inner, h: noteH });
        y += noteH;
    }
    txt(out, sessionText(opts.lookup, 'ui.academy.mobile.tap_continue', '點任意處繼續'), STRIP_NOTE, SKIN.tealDeep, rectOf(x + pad, y, inner, 20));
    regions.push({ name: 'panel', rect: r });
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
