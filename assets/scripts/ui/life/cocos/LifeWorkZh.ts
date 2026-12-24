/**
 * LifeWorkZh — 打工相關文字的中文後備（翻譯鍵還沒進 i18n 前用）。
 * 內容與 i18n-requests/life-work-1223.json 的 zhTW 相同（tests/LifeWorkPlayerScene 鎖住）。
 * 查不到翻譯時依序用：這裡 → 台詞／故事資料（life-work-jobs.json）→ 鍵本身。
 */
import { LIFE_WORK } from '../../../core/life/work/LifeWork';

export const LIFE_WORK_ZH: Readonly<Record<string, string>> = {
    'life.work.come': '來打工',
    'life.work.send': '派人來打工',
    'life.work.left': '本季還能打工 {0} 次',
    'life.work.pay': '{0}領到工錢 {1} 金，收進私房錢',
    'life.work.grade.great': '做得漂亮',
    'life.work.grade.ok': '中規中矩',
    'life.work.grade.flop': '搞砸了',
    'life.work.no.no_job': '這家店現在不缺人手',
    'life.work.no.closed': '第一次發薪後，店家才開始招工',
    'life.work.no.busy': '人不在城裡，叫不回來打工',
    'life.work.no.tired': '累癱了，先去睡一覺',
    'life.work.no.quota': '這季已經打滿工了',
};

/** 店門頁打工鈕的中文後備；內容與 i18n-requests/life-workbtn-1224.json 相同 */
export const LIFE_WORK_ENTER_ZH: Readonly<Record<string, string>> = {
    'life.work.enter.left': '打工賺錢\n工錢{0}金 剩{1}次',
    'life.work.enter.nobody': '打工賺錢 工錢{0}金\n要有家臣在店裡',
};

/** 取中文後備：先看本表，再看台詞／故事資料，最後才是鍵本身 */
export function workZhOf(key: string): string {
    if (Object.prototype.hasOwnProperty.call(LIFE_WORK_ZH, key)) return LIFE_WORK_ZH[key];
    if (Object.prototype.hasOwnProperty.call(LIFE_WORK.lines, key)) return LIFE_WORK.lines[key];
    if (Object.prototype.hasOwnProperty.call(LIFE_WORK.stories, key)) return LIFE_WORK.stories[key].zh;
    return key;
}
