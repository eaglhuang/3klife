// @spec-source → 日報與派人出去新畫面（PROG-2-12399）
/**
 * DailyDispatchText — 日報與派遣的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12399-daily.json 與這張表同值（測試會比對）。
 * 不是 ui.daily／ui.dispatch 開頭的是沿用的既有文字（ui.mailbox 的在 PROG-2-12399.json 申請）。
 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const DAILY_DISPATCH_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'UI_DAILY_REPORT_NEWS_HEADER': '三國日報',
    'UI_DAILY_REPORT_CLOSE': '知道了',
    'ui.stat.str': '武力',
    'ui.stat.int': '智力',
    'ui.stat.lea': '統率',
    'ui.stat.pol': '政治',
    'ui.stat.cha': '魅力',
    'ui.resource.grain': '糧草',
    'ui.hallMission.report.res.gold': '黃金',
    'mission.proj.res.fame': '名聲',
    'ui.mailbox.note.dailySub': '今天的消息',
    'ui.kit.back': '返回',
    'ui.daily.news': '大家在忙什麼',
    'ui.daily.night': '昨夜的事',
    'ui.daily.none': '今天沒有新消息',
    'ui.daily.revenge': '復仇取回',
    'ui.daily.dispatch': '派人出去',
    'ui.dispatch.back': '回日報',
    'ui.dispatch.sub': '挑一件事，再挑一個人',
    'ui.dispatch.hours': '{0} 小時',
    'ui.dispatch.brief': '{0}　{1}',
    'ui.dispatch.reward': '帶回{0} {1} 上下',
    'ui.dispatch.stat': '看{0}',
    'ui.dispatch.stat2': '看{0}和{1}',
    'ui.dispatch.self': '要親自派・{0}',
    'ui.dispatch.choose': '選這件',
    'ui.dispatch.onRoad': '{0}在路上',
    'ui.dispatch.left': '還要 {0} 小時',
    'ui.dispatch.who': '派誰去？',
    'ui.ceremony.podium.score': '{0} 分',
    'ui.dispatch.picked': '就選這位',
    'ui.dispatch.q.POOR': '欠佳',
    'ui.dispatch.q.NORMAL': '普通',
    'ui.dispatch.q.GOOD': '良好',
    'ui.dispatch.q.EXCELLENT': '極佳',
    'ui.dispatch.go': '派{0}去',
    'ui.dispatch.goGain': '{0} 小時後帶回{1} {2}',
    'ui.dispatch.noOne': '現在沒有人手，等他們回來或休息好再派。',
    'ui.dispatch.hint': '派出去的人回來後，日報會告訴你。',
} as const);

export type DailyDispatchTextKey = keyof typeof DAILY_DISPATCH_TEXT;
export type DailyDispatchT = UxT<DailyDispatchTextKey>;

export function dailyDispatchText(lookup?: UxLookup): DailyDispatchT {
    return uxText(DAILY_DISPATCH_TEXT, lookup);
}
