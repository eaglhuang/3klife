// @spec-source → 背包新畫面（PROG-2-12430），設計圖 橫式／直式 04～07
/** BagText — 背包的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12430.json 與這張表同值（測試會比對）。 */
import { uxText, type UxLookup, type UxT } from './UxText';

/** 翻譯總檔還沒有的新字（申請中）的繁中後備 */
const BAG_PENDING_ZH = {
    'ui.bag.where.admission_next_year': '明年春天入學用。',
} as const;

export const BAG_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.portrait.hud.wish': '許願',
    'ui.academy.shop.page': '第 {0}／{1} 頁',
    'ui.academy.ux.deck_filter_all': '全部',
    'shopChoose.owned': '手上有 {0} 個',
    'ui.bag.title': '背包',
    'ui.bag.sub': '{0} 種道具',
    'ui.bag.wishReady': '許願有 {0} 個可以領取',
    'ui.bag.tab.consumable': '消耗品',
    'ui.bag.tab.material': '材料',
    'ui.bag.tab.special': '特殊',
    'ui.bag.tab.currency': '貨幣',
    'ui.bag.tab.treasure': '寶物',
    'ui.bag.prev': '上一頁',
    'ui.bag.next': '下一頁',
    'ui.bag.use': '使用',
    'ui.bag.pickWho': '選給誰吃',
    'ui.bag.cannotUse': '這裡不能用',
    'ui.bag.about.refresh': '手動刷新傭兵池與地下城。',
    'ui.bag.about.fertility': '吃下去，下一次結緣的成功率變高。',
    'ui.bag.about.longevity': '吃下去，壽命 +{0} 歲。要先選給誰吃。',
    'ui.bag.about.keep': '先收著，之後會用到。',
    'ui.bag.about.other': '要到用得到的畫面才會用上。',
    'ui.bag.where.oracle': '找名士占卜的時候會用掉 1 個。',
    'ui.bag.where.admission': '培育子嗣入學的時候用。',
    ...BAG_PENDING_ZH,
    'ui.bag.where.job': '武將 20 歲轉職的時候用。',
    'ui.bag.where.pill': '到培育畫面，對子嗣使用。',
    'ui.bag.where.trial': '招募傭兵的時候用。',
    'ui.bag.where.diplomacy': '送禮給他國的時候附上。',
    'ui.bag.where.merge': '血脈歸宗的時候用。',
    'ui.bag.where.mentoring': '請傳奇教官指導的時候用。',
    'ui.bag.where.wishSpeed': '到許願祭壇加速的時候用。',
    'ui.bag.note.cannot': '這個不能在背包裡用。',
    'ui.bag.note.use': '按使用後，會再問你一次。',
    'ui.bag.note.pick': '按使用後，先選一位武將。',
    'ui.bag.empty.title': '這裡還沒有東西',
    'ui.bag.empty.sub': '換一頁看看，或到商城逛逛。',
    'ui.bag.toShop': '去商城',
    'ui.bag.pick.title': '{0}給誰吃？',
    'ui.bag.pick.age': '{0} 歲',
    'ui.bag.pick.close': '關掉',
    'ui.bag.pick.chosen': '已選',
    'ui.bag.pick.go': '給{0}吃',
    'ui.bag.pick.goSub': '壽命 +{0} 歲，{1}用掉 1 個',
    'ui.bag.pick.none': '現在沒有可以吃的武將。',
    'ui.bag.confirm.title': '用 1 個{0}？',
    'ui.bag.confirm.line': '用掉就沒了。',
    'ui.bag.confirm.for': '給{0}用，用掉就沒了。',
    'ui.bag.confirm.no': '先不用',
    'ui.bag.confirm.yes': '用掉',
    'ui.bag.res.used': '用了{0}。',
    'ui.bag.res.fertility': '安胎藥服下，下一次結緣成功率大增。',
    'ui.bag.res.armed': '安胎藥已經在生效，下一次結緣成功才會用掉。',
    'ui.bag.res.lack': '{0}不夠了。',
    'ui.bag.res.cannot': '現在用不了這個。',
    'ui.bag.res.error': '用{0}時出了問題，請再試一次。',
} as const);

export type BagTextKey = keyof typeof BAG_TEXT;
export type BagT = UxT<BagTextKey>;

export function bagText(lookup?: UxLookup): BagT {
    return uxText(BAG_TEXT, lookup);
}
