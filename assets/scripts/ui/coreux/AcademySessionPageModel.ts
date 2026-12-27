// @spec-source → 學府修業主畫面（巡檢-2218 左兩欄：第1季四週格、教官對話、三顆按鈕）；派工 12/17 傳承組
/**
 * AcademySessionPageModel — 學府修業主畫面的純資料模型（不依賴 cc）。
 *
 * 文字一律先用 i18n 鍵（ui.academy.session.*）查字串，查不到就用中文備援（讀取端缺譯顯示中文，見 i18n 規則）。
 * 輸入是修業狀態已算好的數字與名字，輸出是版面要畫的文字與按鈕狀態；版面排布在 AcademySessionLayout.ts。
 */

import type { AcademyMobileData } from './AcademyMobileTypes';
import type { AcademyClinicExtra } from './AcademyClinicModel';

export const SESSION_WEEK_COUNT = 4;

export type SessionWeekState = 'done' | 'current' | 'todo';

/** 文字查詢：有譯文回譯文，沒有回 undefined（由呼叫端決定備援） */
export type SessionTextLookup = (key: string) => string | undefined;

/** 課程卡一列（五維各一張）：文字都由流程端用語系鍵組好，頁面只排版 */
export interface SessionCourseMentor {
    id: string;
    name: string;
    bond: number;
}

export interface SessionCourseInput {
    /** 點下去送出的動作，例：course:str */
    action: string;
    /** 屬性名與目前值，例：武力 45 */
    label: string;
    /** 預估成長／失敗率／加成 */
    detail: string;
    /** 第二行：教官名字（沒有教官時為空氣文字）；羈絆以頭像外圈呈現，不再寫在文字裡 */
    sub: string;
    /** 列內畫頭像用的教官（最多 2 位）；羈絆值決定頭像外圈級別 */
    mentors?: SessionCourseMentor[];
    /** 有彩圈或友情訓練 */
    rainbow: boolean;
    selected: boolean;
    enabled: boolean;
    /** 五維代號（str／int／lea／pol／cha）；有這個欄位課程列才用「圖示＋放大數字」排法，沒有就走舊的文字排法 */
    stat?: string;
    /** 單字簡稱（圖示缺圖時退回的文字） */
    statShort?: string;
    /** 該維目前數值 */
    value?: number;
    /** 預估成長（例：+3），放大顯示 */
    gain?: string;
    /** 失敗率文字（次要資訊，沒有就空字串） */
    fail?: string;
    /** 教官加成文字（次要資訊，沒有就空字串） */
    bonus?: string;
}

/** 目前心情一檔：id 是心情檔代號（EXCELLENT／GOOD／NORMAL／LOW），label 是缺圖時退回的文字 */
export interface SessionMood { id: string; label: string }

/** 目標與倒數的一行：goal＝目前目標與期中倒數，summer＝夏訓剩餘回合；沒有資料的行不產生 */
export interface SessionGoalLine { kind: 'goal' | 'summer'; text: string }

/** 訓練後某一維的「+N」 */
export interface SessionDelta { stat: string; text: string }

/** 面板上的一顆按鈕；effect 是選填的效果文字（手機版事件面板放右側），沒有就整句放 label */
export interface SessionPanelButton { action: string; label: string; enabled: boolean; picked?: boolean; effect?: string; /** 按過一次、再按才執行的危險鈕：紅底白字 */ confirming?: boolean; /** 清談手牌類型：SKY／EARTH／PEOPLE */ kind?: string }

/** 蓋在課程區的面板：事件抉擇、結算確認、祈禱結果、清談選牌、打斷繼續 */
export interface SessionPanelInput {
    title: string;
    body: string;
    buttons: SessionPanelButton[];
    /** 清談手牌（排在按鈕上方一列一張） */
    cards?: SessionPanelButton[];
}

/** 技能提示商店一列 */
export interface SessionShopRow { name: string; price: string; orig: string; note: string; reason: string; actionLabel: string; actionEnabled: boolean }

export interface SessionShopInput {
    title: string;
    balance: string;
    seasonLine: string;
    tabs: { action: string; label: string; on: boolean }[];
    rows: SessionShopRow[];
    empty: string;
    pageInfo: string;
    prev: SessionPanelButton;
    next: SessionPanelButton;
    close: SessionPanelButton;
}

/** 修業頁入口鈕（外出、食堂、夏訓、學識帳本）：label 是短名，sub 是第二行說明 */
export interface SessionEntryButton {
    action: string; label: string; sub: string; enabled: boolean; visible: boolean;
    /** 第二行的兩段資料（食堂：菜名、效果）；排版放不下整句時依序捨棄效果，不用正規式切譯文 */
    subName?: string;
    subEffect?: string;
}

/** 選單面板一列（外出去處、夏訓方針）：標題、說明、效果、不能選的原因 */
export interface SessionMenuRow { action: string; title: string; desc: string; effect: string; reason: string; enabled: boolean }

/** 蓋在課程區的選單：外出與療養、夏訓方針、學識帳本（rows 為空時只顯示 lines） */
export interface SessionMenuInput {
    title: string;
    /** 標題下的說明或帳本明細，一項一行（可含換行） */
    lines: string[];
    rows: SessionMenuRow[];
    close: SessionPanelButton;
}

/** 修業頁除了四週格與台詞之外的內容（疲勞字、課程卡、商店、事件面板），舊修業畫面有、新頁原本沒有的部分 */
/** 外出結果小視窗的一枚數字：group 為圖示群組（stat／mood），text 組沒有圖示時只畫文字 */
export interface SessionOutingChip { group: 'stat' | 'mood' | 'text'; key: string; text: string }

/** 外出結果小視窗（文字都已由呼叫端查好語系）；開著時蓋在整頁最上層，點關閉才輪到下一個彈窗 */
export interface SessionOutingResult {
    heading: string;
    title: string;
    line: string;
    /** academy-icon-map 的 outing 群組鍵 */
    placeIconKey: string;
    chips: SessionOutingChip[];
    /** 相遇一行；沒有相遇為空字串 */
    encounter: string;
    helpOpen: boolean;
    helpBody: string;
    closeLabel: string;
}

export interface AcademySessionExtra {
    /** 第一次入學的第一堂課：點一下課就訓練，不用按第二次 */
    tapTrains?: boolean;
    /** 精力、心情與疲勞提示字（連續訓練、同校加成、夏訓提示都在這一行或下一行） */
    energyLine: string;
    /** 師承提示行（含折扣百分比） */
    hintLine: string;
    notice: string;
    /** 目前選中課程的預估提示或操作提示 */
    guide: string;
    courses: SessionCourseInput[];
    panel: SessionPanelInput | null;
    shop: SessionShopInput | null;
    /** 技能提示商店入口鈕 */
    shopEntry: { label: string; enabled: boolean; visible: boolean };
    /** 外出／食堂／夏訓／學識帳本入口鈕（直屏修業頁補齊的四項）；沒給就不畫 */
    entries?: SessionEntryButton[];
    /** 外出、夏訓、帳本選單；開著時蓋住課程卡 */
    menu?: SessionMenuInput | null;
    /** 目前心情（一張臉）；沒給就不畫 */
    mood?: SessionMood | null;
    /** 目標與倒數各自一行；已過期、沒有夏訓的行不會出現在陣列裡 */
    goalLines?: SessionGoalLine[];
    /** 孩子立繪的人物代號；空字串不畫 */
    portraitId?: string;
    /** 剛訓練完、尚未確認結算時的五維「+N」；平常為空陣列 */
    trainDeltas?: SessionDelta[];
    /** 外出結果小視窗（旗標開且剛外出完才有）；開著時其他按鈕不動作 */
    outingResult?: SessionOutingResult | null;
    /** 扭傷看診頁（打開且仍受傷才有）；有就畫看診頁，沒有照常 */
    clinic?: AcademyClinicExtra;
    /** 手機版選課畫面要的資料（陪練、預估、五圍、學識點）；沒給就走舊版面 */
    mobile?: AcademyMobileData;
}

export interface AcademySessionInput {
    /** 第幾季（從 1 起） */
    seasonNo: number;
    /** 本季第幾週（1～4） */
    currentWeek: number;
    /** 教官名；沒有教官時為 null */
    mentorName: string | null;
    /** 教官（或武將）這一句台詞，已由呼叫端取好文字 */
    dialogue: string;
    /** 這一句是誰說的；'ami'＝阿米（泡泡上畫阿米的頭像與名字），沒給＝學生台詞維持原樣 */
    dialogueSpeaker?: 'ami';
    /** 能否訓練（修習）；本週已做過或不能操作時為 false */
    canTrain: boolean;
    /** 能否休息 */
    canRest: boolean;
    /** 目前心情下休息只回體力 */
    restEnergyOnly?: boolean;
    /** 新頁完整內容；沒給時只畫四週格、台詞與三顆按鈕（舊行為） */
    extra?: AcademySessionExtra;
}

/** 由流程控制器的唯讀快照（AcademySessionReadout 的結構）換成畫面輸入；快照為 null 時給安全預設 */
export function academySessionInputOf(r: { seasonNo: number; currentWeek: number; mentorName: string | null; lineText: string; lineSpeaker?: 'ami'; canTrain: boolean; canRest: boolean; restEnergyOnly?: boolean; extra?: AcademySessionExtra } | null): AcademySessionInput {
    if (!r) return { seasonNo: 1, currentWeek: 1, mentorName: null, dialogue: '', canTrain: false, canRest: false };
    return { seasonNo: r.seasonNo, currentWeek: r.currentWeek, mentorName: r.mentorName, dialogue: r.lineText, ...(r.lineSpeaker ? { dialogueSpeaker: r.lineSpeaker } : {}), canTrain: r.canTrain, canRest: r.canRest, ...(r.restEnergyOnly ? { restEnergyOnly: true } : {}), ...(r.extra ? { extra: r.extra } : {}) };
}

export interface SessionWeekView { label: string; stateLabel: string; state: SessionWeekState }

export interface SessionButtonView { label: string; enabled: boolean }

export interface AcademySessionPageView {
    title: string;
    weeks: SessionWeekView[];
    speakerLabel: string;
    dialogue: string;
    /** 泡泡的說話者（'ami'＝阿米）；原樣帶入輸入 */
    dialogueSpeaker?: 'ami';
    rest: SessionButtonView;
    train: SessionButtonView;
    leave: SessionButtonView;
    /** 原樣帶入輸入的完整內容 */
    extra?: AcademySessionExtra;
}

/** 依鍵查譯文；查不到用備援，並把 {0}、{1} 換成參數 */
export function sessionText(lookup: SessionTextLookup, key: string, fallback: string, ...args: (string | number)[]): string {
    const raw = lookup(key) ?? fallback;
    return raw.replace(/\{(\d+)\}/g, (m, i) => (Number(i) < args.length ? String(args[Number(i)]) : m));
}

/** 週狀態：本週之前為已完成，本週為本週，之後為未到 */
export function sessionWeekStates(currentWeek: number): SessionWeekState[] {
    const cur = Math.min(SESSION_WEEK_COUNT, Math.max(1, Math.floor(currentWeek)));
    return Array.from({ length: SESSION_WEEK_COUNT }, (_, i) => (i + 1 < cur ? 'done' : i + 1 === cur ? 'current' : 'todo'));
}

export function academySessionPageView(input: AcademySessionInput, lookup: SessionTextLookup): AcademySessionPageView {
    const t = (key: string, fallback: string, ...args: (string | number)[]) => sessionText(lookup, key, fallback, ...args);
    const stateLabelOf: Record<SessionWeekState, string> = {
        done: t('ui.academy.session.week_done', '已完成'),
        current: t('ui.academy.session.week_now', '本週'),
        todo: t('ui.academy.session.week_todo', '未到'),
    };
    const weeks = sessionWeekStates(input.currentWeek).map((state, i) => ({
        label: t('ui.academy.session.week', '第 {0} 週', i + 1),
        stateLabel: stateLabelOf[state],
        state,
    }));
    return {
        title: t('ui.academy.session.title', '學府修業・第 {0} 季', input.seasonNo),
        weeks,
        speakerLabel: input.mentorName !== null
            ? t('ui.academy.session.mentor', '教官：{0}', input.mentorName)
            : t('ui.academy.session.mentor_none', '無教官'),
        dialogue: input.dialogue,
        ...(input.dialogueSpeaker ? { dialogueSpeaker: input.dialogueSpeaker } : {}),
        rest: {
            label: t('ui.academy.session.btn_rest', '休息')
                + (input.restEnergyOnly ? `\n${t('ui.academy.flow.sess.rest_energy_only', '心情普通時只回體力')}` : ''),
            enabled: input.canRest,
        },
        train: { label: t('ui.academy.session.btn_train', '修習'), enabled: input.canTrain },
        leave: { label: t('ui.academy.flow.leave', '暫離（進度保留）'), enabled: true },
        ...(input.extra ? { extra: input.extra } : {}),
    };
}
