// @spec-source → 三國季報兩頁（PROG-2-12412），設計圖 core-ux3 12～13
/**
 * ChronicleText — 三國季報的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12412.json 與這張表同值（測試會比對）。
 * ui.chronicle.trend／named／gossip 是 SeasonChronicle.ts 原文的白話版；{0} 是人名。不是 ui.chronicle 開頭的是沿用的既有文字。
 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const CHRONICLE_TEXT = Object.freeze({
    'life.panel.backToLobby': '回大廳',
    'ui.chronicle.title': '三國季報',
    'ui.chronicle.old': '{0}（以前的）',
    'ui.chronicle.backToNow': '回本季',
    'ui.chronicle.world': '天下大事',
    'ui.chronicle.ours': '我們這邊的新鮮事',
    'ui.chronicle.quiet': '這一季大家都乖乖的，沒有新鮮事。',
    'ui.chronicle.street': '本季街上有人找你',
    'ui.chronicle.streetGo': '去大街逛逛吧',
    'ui.chronicle.prev': '看上一季',
    'ui.chronicle.older': '更早一季',
    'ui.chronicle.newer': '新一季',
    'ui.chronicle.done': '看完了',
    'ui.chronicle.report.title': '季度戰報',
    'ui.chronicle.report.hero': '本季最出風頭的人',
    'ui.chronicle.report.next': '進入下一季',
    'ui.chronicle.report.street': '街上有人在等你，去看看是誰。',
    'ui.chronicle.trend.wei': '{0}在許昌加緊練兵，還貼出告示找人才。中原很多好手都跑去報到了。',
    'ui.chronicle.trend.shu': '{0}帶著大家暫時住在新野，從不拿百姓的東西，附近的人都很喜歡他。',
    'ui.chronicle.trend.wu': '{0}在江東一路打贏，連拿六個郡，大家都叫他小霸王。',
    'ui.chronicle.trend.lvbu': '{0}守著下邳，騎著赤兔馬到處跑，各地諸侯看了都有點怕。',
    'ui.chronicle.trend.yuan': '{0}占了河北四個州，手下有一大堆謀士，眼睛一直盯著黃河對岸。',
    'ui.chronicle.trend.liuzhang': '{0}把益州的大門關好，山路又難走，裡面的人日子過得很平靜。',
    'ui.chronicle.trend.mateng': '{0}在西涼帶著騎兵跑來跑去，風沙滿天，附近的部族都聽他的。',
    'ui.chronicle.trend.nanman': '{0}在南中集合了一群藤甲兵，躲在樹林裡，邊境的人都很緊張。',
    'ui.chronicle.trend.dongzhuo': '{0}帶著皇帝占住洛陽，騎兵在街上橫衝直撞，大臣都氣在心裡不敢說。',
    'ui.chronicle.trend.sunjian': '{0}帶兵往北走，一路打個不停，大家都叫他江東猛虎。',
    'ui.chronicle.trend.liubiao': '{0}在荊州蓋學校、請老師，那一帶暫時很安穩。',
    'ui.chronicle.trend.gongsunzan': '{0}帶著一隊白馬騎兵守幽州，跑過去就是一陣沙。',
    'ui.chronicle.trend.taoqian': '{0}守著徐州，勸大家好好種田，只希望人人有飯吃。',
    'ui.chronicle.trend.kongrong': '{0}在北海天天請客，家裡坐滿人，酒杯沒空過。',
    'ui.chronicle.trend.none': '天下亂糟糟的，各地諸侯都在等機會，誰也不敢先動。',
    'ui.chronicle.named.zhang_fei': '昨晚在酒館跟人比力氣，連拍壞三張石桌。',
    'ui.chronicle.named.zhuge_liang': '在溪邊研究陣法，把螢火蟲帶回來當燈。',
    'ui.chronicle.named.mi_furen': '帶著大家織布，分給受傷士兵的家人。',
    'ui.chronicle.gossip.Loyal.0': '天還沒亮就去巡城牆，大家都很安心。',
    'ui.chronicle.gossip.Loyal.1': '把自己的薪水分給陣亡弟兄的家人。',
    'ui.chronicle.gossip.Brave.0': '在校場一個人舉起大石鼎，全場拍手。',
    'ui.chronicle.gossip.Brave.1': '晚上出城抓到一隻大老虎，扛著走回來。',
    'ui.chronicle.gossip.Wise.0': '關在房裡讀了三天兵書，出來才喊肚子餓。',
    'ui.chronicle.gossip.Wise.1': '跟城裡的名人下棋聊天，對方聽得直點頭。',
    'ui.chronicle.gossip.Playful.0': '偷溜去逛廟會，抱回一隻會學話的鸚鵡。',
    'ui.chronicle.gossip.Playful.1': '在後院請客划拳，輸了就扮鬼臉給大家看。',
} as const);

export type ChronicleTextKey = keyof typeof CHRONICLE_TEXT;
export type ChronicleT = UxT<ChronicleTextKey>;

export function chronicleText(lookup?: UxLookup): ChronicleT {
    return uxText(CHRONICLE_TEXT, lookup);
}
