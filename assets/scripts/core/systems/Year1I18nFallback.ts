// @spec-source → 首年目標條文字保底；PROG-2-12334（重新整理回大廳時語系字串還沒載完，條上顯示 year1.panel.* 鍵名）
/**
 * Year1I18nFallback — 首年目標條的中文預設與保底翻譯（純邏輯，不依賴 cc）
 *
 * 問題：I18nSystem.t 在語系字串尚未載入時回傳 key 本身；大廳重新整理後先畫面、後載字串，
 *       首年目標條就會顯示「year1.panel.progress」之類鍵名，且之後沒有重畫。
 * 做法：t 回傳 key（＝缺字）時改用這裡的中文預設（zh-TW 原文，與 i18n-src 一致）；語系載入完成後由呼叫端重畫。
 */
export type Year1Translate = (key: string, ...args: string[]) => string;

export const YEAR1_ZH_DEFAULTS: Readonly<Record<string, string>> = {
    'year1.panel.progress': '首年目標 {0}/{1}',
    'year1.panel.next': '下一步：{0}',
    'year1.panel.done': '首年目標全數達成，新手滿貫！下一步建議：推進一季，挑戰下一年的目標',
    'year1.panel.wrapup': '首年目標已結算，下一年繼續加油。下一步建議：推進一季，準備下一年的目標',
    'year1.panel.go': '前往',
    'year1.hint.step': '第 {0}/{1} 步：{2}',
    'year1.hint.done': '首年目標全數完成',
    'year1.hint.wrapup': '首年目標已結算',
    'year1.goal.first_battle.action': '打贏第一場戰鬥（別怕，對面比你還緊張！）',
    'year1.goal.first_recruit.action': '招募第一位武將（一個人打天下太累了，找個幫手！）',
    'year1.goal.first_affairs.action': '完成第一次內政（先賺點買菜錢，才能養娃呀！）',
    'year1.goal.first_talk.action': '和孩子互動一次（聽聽這娃又想偷吃什麼）',
    'year1.goal.first_spouse.action': '迎娶第一位配偶（紅娘都來敲門了，別再單身啦！）',
    'year1.goal.top3_sprint.action': '年終榜單衝進前三（衝一把！1,000 銀兩和 80 玉璧在招手！）',
};

const fill = (template: string, args: readonly string[]): string =>
    template.replace(/\{(\d+)\}/g, (match, index: string) => args[Number(index)] ?? match);

/** 包一層 t：回傳值等於 key（缺字／未載完）且有中文預設時，改回中文預設；其餘原樣 */
export function withYear1ZhFallback(t: Year1Translate): Year1Translate {
    return (key: string, ...args: string[]): string => {
        const text = t(key, ...args);
        if (text !== key) return text;
        const fallback = YEAR1_ZH_DEFAULTS[key];
        return fallback === undefined ? text : fill(fallback, args);
    };
}
