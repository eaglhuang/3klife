/**
 * LifeWorkZh — 打工相關文字的中文後備（翻譯鍵還沒進 i18n 前用）。
 * 內容與 i18n-requests/life-work-1223.json 的 zhTW 相同（tests/LifeWorkPlayerScene 鎖住）。
 * 查不到翻譯時依序用：這裡 → 台詞／故事資料（life-work-jobs.json）→ 鍵本身。
 */
import { LIFE_WORK } from '../../../core/life/work/LifeWork';
import type { LifeWorkResult } from '../../../core/life/work/LifeWork';
import { parseWorkEvents, WORK_EVENTS_RAW } from '../../../core/life/work/WorkEvents';
import { GENERAL_WORK } from '../../../core/life/work/GeneralShift';

export const LIFE_WORK_ZH: Readonly<Record<string, string>> = {
    'life.work.come': '來打工',
    'life.work.send': '派人來打工',
    'life.work.send.title': '派誰去打工',
    'life.work.send.back': '返回',
    'life.work.send.go': '派去',
    'life.work.send.more': '更多',
    'life.work.send.none': '沒有可以派的家臣',
    'life.work.send.skill': '{0} {1} 級',
    'life.work.send.going': '{0}出發去打工了',
    'life.work.send.mood.warm': '心情：熱絡',
    'life.work.send.mood.neutral': '心情：平常',
    'life.work.send.mood.cold': '心情：冷淡',
    'life.work.send.mood.angry': '心情：在生氣',
    'life.work.send.mood.drunk': '心情：喝醉了',
    'life.work.left': '本季還能打工 {0} 次',
    'life.work.pay': '{0}領到工錢 {1} 金，收進私房錢',
    'life.work.errand.pay': '{0}領到工錢 {1} 銀兩，收進家裡',
    'life.work.grade.great': '做得漂亮',
    'life.work.grade.ok': '中規中矩',
    'life.work.grade.flop': '搞砸了',
    'life.work.no.no_job': '這家店現在不缺人手',
    'life.work.no.closed': '第一次發薪後，店家才開始招工',
    'life.work.block.on_mission': '正在出任務',
    'life.work.no.busy': '人不在城裡，叫不回來打工',
    'life.work.no.tired': '累癱了，先去睡一覺',
    'life.work.no.quota': '這季已經打滿工了',
};

/** 店門頁打工鈕的中文後備；內容與 i18n-requests/life-workbtn-1224.json 相同 */
export const LIFE_WORK_ENTER_ZH: Readonly<Record<string, string>> = {
    'life.work.enter.left': '打工賺錢\n工錢{0}金 剩{1}次',
    'life.work.enter.nobody': '打工賺錢 工錢{0}金\n要有家臣在店裡',
    'life.work.enter.need_hand': '打工賺錢 工錢{0}金\n要先派一位家臣進店',
    'life.work.errand.enter.left': '打工賺錢\n工錢{0}銀兩 剩{1}次',
    'life.work.errand.enter.need_hand': '打工賺錢 工錢{0}銀兩\n要先派一位家臣進店',
    'life.work.errand.enter.nobody': '打工賺錢 工錢{0}銀兩\n要有家臣在店裡',
};

/** 打工小事件資料用的工作中文名（鍵＝life-general-work.json 的工作代號） */
export const WORK_JOB_ZH: Readonly<Record<string, string>> = GENERAL_WORK.jobNames;

const WORK_EVENTS = parseWorkEvents(WORK_EVENTS_RAW, new Set(Object.values(WORK_JOB_ZH))).events;
const WORK_EVENT_ZH: Record<string, string> = { 'ui.payroll.work.event': '「{0}」{1}' };
for (const e of WORK_EVENTS) {
    WORK_EVENT_ZH[`life.workevent.${e.id}.title`] = e.title;
    WORK_EVENT_ZH[`life.workevent.${e.id}.summary`] = e.summary;
}

/** 親派打工的小事件副標（依這家店的工作與實際成績固定挑一則）；招牌橋段或沒資料回 null */
export function workEventSubtitle(r: LifeWorkResult, text: (key: string) => string): string | null {
    if (r.quirkId) return null;
    const jobs = Object.keys(WORK_JOB_ZH).filter((id) => GENERAL_WORK.jobs[id]?.workVenueId === r.venueId).map((id) => WORK_JOB_ZH[id]);
    const pool = WORK_EVENTS.filter((e) => e.grade === r.grade && jobs.indexOf(e.job) >= 0);
    if (pool.length === 0) return null;
    const seed = `${r.generalId}|${r.lineKey}|${r.storyKey}`;
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (Math.imul(h, 31) + seed.charCodeAt(i)) >>> 0;
    const event = pool[h % pool.length];
    return text('ui.payroll.work.event')
        .replace('{0}', text(`life.workevent.${event.id}.title`))
        .replace('{1}', text(`life.workevent.${event.id}.summary`));
}

/** 點當班武將時的一句（格式同打工副標）；那份工作沒有事件資料回 null */
export function dutyEventSpeech(event: { readonly id: string } | null, text: (key: string) => string): string | null {
    if (!event) return null;
    return text('ui.payroll.work.event')
        .replace('{0}', text(`life.workevent.${event.id}.title`))
        .replace('{1}', text(`life.workevent.${event.id}.summary`));
}

/** 取中文後備：先看本表，再看台詞／故事資料，最後才是鍵本身 */
export function workZhOf(key: string): string {
    if (Object.prototype.hasOwnProperty.call(LIFE_WORK_ZH, key)) return LIFE_WORK_ZH[key];
    if (Object.prototype.hasOwnProperty.call(LIFE_WORK.lines, key)) return LIFE_WORK.lines[key];
    if (Object.prototype.hasOwnProperty.call(LIFE_WORK.stories, key)) return LIFE_WORK.stories[key].zh;
    if (Object.prototype.hasOwnProperty.call(WORK_EVENT_ZH, key)) return WORK_EVENT_ZH[key];
    return key;
}
