// @spec-source → 大廳「更多」整頁（PROG-2-12433）
/**
 * MoreMenuText — 「更多」整頁的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12433.json 與這張表同值（測試會比對）。
 * ui.portrait.menu 等開頭的是沿用的既有文字。
 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const MORE_MENU_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.portrait.menu.title': '更多',
    'ui.portrait.menu.silver': '銀兩',
    'ui.portrait.menu.troops': '兵',
    'ui.portrait.menu.group.domestic': '內政',
    'ui.portrait.menu.group.records': '紀錄',
    'ui.portrait.menu.item.domestic': '內政',
    'ui.portrait.menu.item.recruitHall': '招賢館',
    'ui.portrait.menu.item.governorHall': '太守府',
    'ui.portrait.menu.item.sandtable': '天下沙盤',
    'ui.portrait.menu.item.outing': '出巡',
    'ui.portrait.menu.item.dailyReport': '日報',
    'ui.portrait.menu.item.honorWall': '榮譽牆',
    'ui.portrait.menu.item.rankingBoard': '風雲榜',
    'ui.portrait.menu.item.settings': '設定',
    'ui.lords.title': '諸侯榜',
    'battle.review.title': '戰報',
    'ui.more.group.other': '其他',
    'prison.title': '監獄',
    'ui.more.item.dojo': '道場總覽',
    'ui.more.item.tournament': '名將挑戰賽',
    'ui.season_digest.unread': '新',
    'ui.more.locked': '還沒開放',
    'ui.more.sub.domestic': '有事要處理',
    'ui.more.sub.recruitHall': '花黃金招名將',
    'ui.more.sub.prison': '關了 {0} 位',
    'ui.more.sub.prisonEmpty': '現在沒有人',
    'ui.more.sub.prisonTodo': '有人等你決定',
    'ui.mailbox.note.dailySub': '今天的消息',
    'ui.more.sub.review': '回頭看打過的仗',
    'ui.more.sub.reviewNone': '還沒有戰報',
    'ui.more.sub.settings': '聲音、動態、存檔',
    'ui.more.sub.tourReward': '有獎可以領',
    'ui.more.sub.tourLeft': '今天還能打 {0} 場',
    'ui.more.sub.tourDone': '今天打完了',
    'ui.more.sub.tourJoin': '現在可以報名',
    'ui.more.sub.tourWait': '報好名了，等開打',
    'ui.more.sub.tourEnd': '這一季比完了',
} as const);

export type MoreMenuTextKey = keyof typeof MORE_MENU_TEXT;
export type MoreMenuT = UxT<MoreMenuTextKey>;

export function moreMenuText(lookup?: UxLookup): MoreMenuT {
    return uxText(MORE_MENU_TEXT, lookup);
}
