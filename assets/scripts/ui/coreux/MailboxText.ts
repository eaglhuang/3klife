// @spec-source → 季報信箱新畫面（PROG-2-12399）
/**
 * MailboxText — 新信箱的繁中備援文字；正式文字以四語系檔為準。
 * 翻譯申請檔 i18n-requests/PROG-2-12399.json 與這張表同值（測試會比對）。
 * 不是 ui.mailbox 開頭的是沿用的既有文字，不另外申請。
 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const MAILBOX_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.season_digest.mailbox_title': '季報信箱',
    'ui.season_digest.btn_open': '去看看',
    'ui.season_digest.btn_ack': '知道了',
    'ui.season_digest.unread': '新',
    'ui.season_digest.btn_full': '看完整版',
    'ui.season_digest.arrears_title': '欠薪警告',
    'ui.season_digest.waiting_title': '還有事等你',
    'ui.avatarTalk.format': '{0}：{1}',
    'ui.hallMission.report.title': '任務回報',
    'UI_DAILY_REPORT_NEWS_HEADER': '三國日報',
    'ui.chronicle.report.title': '季度戰報',
    'ui.seasonNews.title': '三國小報',
    'ui.season_digest.kind': '季報紀要',
    'ui.mailbox.back': '回信箱',
    'ui.mailbox.waiting': '{0} 封等你回',
    'ui.mailbox.waitingLeft': '還有 {0} 封等你回',
    'ui.mailbox.hasNews': '有新消息',
    'ui.mailbox.allDone': '都看完了',
    'ui.mailbox.tagWait': '等你回',
    'ui.mailbox.major': '重要',
    'ui.mailbox.next': '看下一封：{0}',
    'ui.mailbox.hint': '點一封打開來看。太久沒回的信，會當作沒有回音。',
    'ui.mailbox.pick': '點一封打開來看',
    'ui.mailbox.empty': '信箱空空的，沒有新消息',
    'ui.mailbox.kind.ASK_PROMOTE': '求封',
    'ui.mailbox.kind.ASK_BATTLE': '請戰',
    'ui.mailbox.kind.REDEEM': '雪恥',
    'ui.mailbox.kind.APOLOGIZE': '請罪',
    'ui.mailbox.kind.COMPLAIN_IDLE': '訴苦',
    'ui.mailbox.kind.ADVISE': '進言',
    'ui.mailbox.kind.DEFY_LETTER': '抗命信',
    'ui.mailbox.kind.life': '武將來信',
    'ui.mailbox.btn.find': '去見一面',
    'ui.mailbox.why.ASK_PROMOTE': '想要升官',
    'ui.mailbox.why.ASK_BATTLE': '想再打一場',
    'ui.mailbox.why.REDEEM': '想再試一次',
    'ui.mailbox.why.APOLOGIZE': '來認錯',
    'ui.mailbox.why.COMPLAIN_IDLE': '好久沒派差事了',
    'ui.mailbox.why.ADVISE': '有件事想說',
    'ui.mailbox.why.DEFY_LETTER': '這回不想聽命',
    'ui.mailbox.btn.approve': '准了',
    'ui.mailbox.btn.reject': '駁回',
    'ui.mailbox.btn.comfort': '寬慰',
    'ui.mailbox.btn.scold': '責備',
    'ui.mailbox.btn.soothe': '安撫',
    'ui.mailbox.btn.ignore': '不理',
    'ui.mailbox.btn.adopt': '採納',
    'ui.mailbox.done.approve': '已准',
    'ui.mailbox.done.reject': '已駁回',
    'ui.mailbox.done.comfort': '已寬慰',
    'ui.mailbox.done.scold': '已責備',
    'ui.mailbox.done.soothe': '已安撫',
    'ui.mailbox.done.ignore': '沒理會',
    'ui.mailbox.done.adopt': '已採納',
    'ui.mailbox.done.ack': '已閱',
    'ui.mailbox.done.expired': '沒有回音',
    'ui.mailbox.note.missionSub': '這季辦完的事',
    'ui.mailbox.note.chronicle': '本季大事',
    'ui.mailbox.note.chronicleSub': '天下和街上的消息',
    'ui.mailbox.note.dailySub': '今天的消息',
    'ui.mailbox.note.offer': '紅顏來信',
    'ui.mailbox.note.offerSub': '有人寫信給你',
} as const);

export type MailboxTextKey = keyof typeof MAILBOX_TEXT;
export type MailboxT = UxT<MailboxTextKey>;

/** 查不到翻譯時退回中文 */
export function mailboxText(lookup?: UxLookup): MailboxT {
    return uxText(MAILBOX_TEXT, lookup);
}
