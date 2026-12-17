// @spec-source → 諸侯外交新版型（PROG-2-12468）
/** LordsDiplomacyText — 諸侯外交頁新增文字的繁中備援，其餘沿用 RivalText。申請檔 i18n-requests/PROG-2-12468.json 與此同值。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const LORDS_DIPLOMACY_TEXT = Object.freeze({
    'ui.lordsDiplo.title': '諸侯外交',
    'ui.lordsDiplo.sub': '選要找誰',
    'ui.lordsDiplo.relation': '關係：{0}',
    'ui.lordsDiplo.trade': '通商',
    'ui.lordsDiplo.gift': '贈禮',
    'ui.lordsDiplo.trade_sub': '黃金 {0} 換糧草 {1}',
    'ui.lordsDiplo.trade_limit': '這一季換過 {0} 次了',
    'ui.lordsDiplo.ask_alliance': '找{0}結盟？',
    'ui.lordsDiplo.ask_alliance_line': '對方可能不答應，{0} 季後才能再問。',
    'ui.lordsDiplo.ask_trade': '跟{0}換糧草？',
    'ui.lordsDiplo.ask_trade_line': '付黃金 {0}，拿糧草 {1}。',
    'ui.lordsDiplo.ask_trade_left': '這一季還能換 {0} 次。',
    'ui.lordsDiplo.ask_gift': '送禮給{0}？',
    'ui.lordsDiplo.ask_gift_line': '花黃金 {0}，交情變 {1}。',
    'ui.lordsDiplo.yes_alliance': '去問',
    'ui.lordsDiplo.yes_trade': '換',
    'ui.lordsDiplo.yes_gift': '送',
    'ui.lordsDiplo.traded': '換好了！付黃金 {0}，拿到糧草 {1}。',
    'ui.lordsDiplo.trade_failed': '這次沒換成，看看糧倉是不是滿了。',
    'ui.lordsDiplo.say.ally': '自己人來了！有事儘管說。',
    'ui.lordsDiplo.say.friendly': '你來啦，坐，茶剛泡好。',
    'ui.lordsDiplo.say.neutral': '找我有事？先說來聽聽。',
    'ui.lordsDiplo.say.cold': '我很忙，有話快說。',
    'ui.lordsDiplo.say.hostile': '你還敢來？膽子不小。',
    'ui.lordsDiplo.say.nemesis': '不想看到你，門在後面。',
    'ui.lordsDiplo.say.war': '仗還在打，有話戰場上說。',
    'ui.lordsDiplo.say.fallen': '這一家已經沒人了。',
} as const);

export type LordsDiplomacyKey = keyof typeof LORDS_DIPLOMACY_TEXT;
export type LordsDiplomacyT = UxT<LordsDiplomacyKey>;
export const lordsDiplomacyText = (lookup?: UxLookup): LordsDiplomacyT => uxText(LORDS_DIPLOMACY_TEXT, lookup);
