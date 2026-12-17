// @spec-source → 諸侯榜（PROG-2-12410），設計圖 antigravity-1217/redraw 12
/**
 * LordsBoardText — 諸侯榜的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12410.json 與這張表同值（測試會比對）。
 * 不是 ui.lords 開頭的是沿用的既有文字。
 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const LORDS_BOARD_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.guide.name': '阿米',
    'ui.lords.title': '諸侯榜',
    'ui.lords.sub': '比比看誰家最強',
    'ui.lords.first': '第一名　{0}',
    'ui.lords.me': '我',
    'ui.lords.cities': '城池',
    'ui.lords.go': '去天下沙盤',
    'ui.lords.line.me': '我們家，慢慢來比較快',
    'ui.lords.line.cities': '城最多，搬家都要挑半天',
    'ui.lords.line.troops': '兵最多，吃飯要排很久的隊',
    'ui.lords.line.generals': '武將最多，開會椅子不夠坐',
    'ui.lords.line.MILITARIST': '整天練兵，鄰居都睡不好',
    'ui.lords.line.DIPLOMAT': '到處交朋友，見面先問好',
    'ui.lords.line.GUARDIAN': '守得很穩，門都鎖兩道',
    'ui.lords.line.WARLORD': '脾氣很大，大家都繞路走',
    'ui.lords.line.EXPANSIONIST': '看到空地就想搬過去',
    'ui.lords.line.PASSIVE': '在家過日子，不太出門',
    'ui.lords.line.CAVALRY_LORD': '馬養得好，跑得特別快',
    'ui.lords.line.RAIDER': '神出鬼沒，記得把門關好',
    'ui.lords.say.top': '你排第 1！{0}就在後面追，別太放鬆喔。',
    'ui.lords.say.alone': '天下只剩我們一家了，好安靜喔。',
    'ui.lords.say.cities': '你排第 {0}，前面的{1}多你 {2} 座城！',
    'world_map.lord_hl.01': '地圖又要重畫一張了。',
    'world_map.lord_hl.02': '到哪都能多交個朋友。',
    'world_map.lord_hl.03': '走到哪都有人請吃飯。',
    'world_map.lord_hl.04': '借個地方坐坐就走啦。',
    'world_map.lord_hl.05': '江東這一塊大家都熟。',
    'world_map.lord_hl.06': '找喝酒隨時找得到人。',
    'world_map.lord_hl.07': '看到他先跑再說。',
    'world_map.lord_hl.08': '換老大跟換衣服一樣。',
    'world_map.lord_hl.09': '家底厚得花不完呢。',
    'world_map.lord_hl.10': '地盤大到管不過來。',
    'world_map.lord_hl.11': '家裡有吃有喝很安穩。',
    'world_map.lord_hl.12': '見誰都客客氣氣的。',
    'world_map.lord_hl.13': '騎馬打仗快得很呢。',
    'world_map.lord_hl.14': '西北漢子講義氣呀。',
    'world_map.lord_hl.15': '山裡繞來繞去真行。',
    'world_map.lord_hl.16': '不打不相識交個友。',
    'world_map.lord_hl.17': '好地方都被他佔了。',
    'world_map.lord_hl.18': '金銀財寶堆滿屋子。',
    'world_map.lord_hl.19': '打起架來拚命得很。',
    'world_map.lord_hl.20': '江東老家就在他那邊。',
    'world_map.lord_hl.21': '荊州日子過得滋潤。',
    'world_map.lord_hl.22': '天天喝茶看書度日。',
    'world_map.lord_hl.23': '白馬騎兵跑得飛快。',
    'world_map.lord_hl.24': '邊境蓋了好多碉堡。',
    'world_map.lord_hl.25': '老好人見誰都笑瞇瞇。',
    'world_map.lord_hl.26': '徐州土產多得很呢。',
    'world_map.lord_hl.27': '錢都拿去請客吃飯了。',
    'world_map.lord_hl.28': '見人就送梨真客氣。',
    'ui.lords.say.army': '你排第 {0}，前面的{1}贏在兵和武將比較多！',
} as const);

export type LordsBoardTextKey = keyof typeof LORDS_BOARD_TEXT;
export type LordsBoardT = UxT<LordsBoardTextKey>;

export function lordsBoardText(lookup?: UxLookup): LordsBoardT {
    return uxText(LORDS_BOARD_TEXT, lookup);
}
