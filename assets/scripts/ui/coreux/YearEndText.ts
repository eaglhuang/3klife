// @spec-source → 年終典禮三頁（PROG-2-12406），設計圖 antigravity-1217/redraw 01～03
/**
 * YearEndText — 年終典禮三頁的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12406.json 與這張表同值（測試會比對）。
 * 不是 ui.yearEnd 開頭的是沿用的既有文字。
 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const YEAR_END_TEXT = Object.freeze({
    'ui.ceremony.skip': '跳過典禮',
    'ui.guide.name': '阿米',
    'UI_DAILY_REPORT_CLOSE': '知道了',
    'ui.ceremony.podium.speech.1.1': '感謝主辦、感謝家人，最感謝我自己——{0}真的沒想到能站最高這一格！',
    'ui.ceremony.podium.speech.1.2': '這座{1}的獎盃，{0}要放在家裡最顯眼的地方，順便擋住漏水的那面牆。',
    'ui.ceremony.podium.speech.1.3': '第一名的風景果然不一樣，腳下這塊台座還挺穩的，沒有晃。',
    'ui.ceremony.podium.speech.1.4': '謝謝評審團沒看走眼，{0}明年繼續站在這裡，位置先幫我留著。',
    'ui.ceremony.podium.speech.1.5': '得獎感言太長會被敲鑼，所以：謝謝大家，{0}先去吃宵夜了！',
    'ui.resource.grain': '糧草',
    'ui.hallMission.report.res.gold': '黃金',
    'mission.proj.res.fame': '名聲',
    'mission.proj.res.troops': '兵力',
    'ui.yearEnd.title': '年終典禮',
    'ui.yearEnd.review.sub': '今年大家做了什麼',
    'ui.yearEnd.battle': '上場打仗',
    'ui.yearEnd.battle.num': '{0} 人次',
    'ui.yearEnd.battle.top': '最常上場：{0}',
    'ui.yearEnd.battle.none': '今年沒有打仗',
    'ui.yearEnd.school': '學府畢業',
    'ui.yearEnd.school.num': '{0} 位',
    'ui.yearEnd.school.who': '恭喜{0}',
    'ui.yearEnd.school.more': '恭喜{0}等人',
    'ui.yearEnd.school.none': '今年沒有人畢業',
    'ui.yearEnd.gov': '內政收成',
    'ui.yearEnd.gov.top': '最出力：{0}',
    'ui.yearEnd.gov.also': '還有{0}',
    'ui.yearEnd.gov.more': '還有{0}等',
    'ui.yearEnd.gov.none': '今年沒有派人管內政',
    'ui.yearEnd.review.say': '大家都忙了一整年，帳本我都幫你記好啦！',
    'ui.yearEnd.review.sayIdle': '今年過得很悠閒，明年再一起努力吧！',
    'ui.yearEnd.toAwards': '看誰得獎',
    'ui.yearEnd.awards.sub': '今年的怪怪獎，得獎的是…',
    'ui.yearEnd.award.kills': '手最癢獎',
    'ui.yearEnd.award.kills.num': '斬敵 {0}',
    'ui.yearEnd.award.scholar': '最會讀書獎',
    'ui.yearEnd.award.scholar.num': '畢業評級 {0}',
    'ui.yearEnd.award.gov': '算盤最響獎',
    'ui.yearEnd.award.gov.num': '收成{0}',
    'ui.yearEnd.award.battle': '最愛出門獎',
    'ui.yearEnd.award.battle.num': '出戰 {0} 場',
    'ui.yearEnd.toLot': '抽一支明年的籤',
    'ui.yearEnd.lot.tube': '求籤',
    'ui.yearEnd.lot.got': '抽到{0}籤！',
    'ui.yearEnd.lot.note': '籤只是討個好彩頭，不會加減什麼。',
    'ui.yearEnd.lot.keep': '收下這支籤',
} as const);

export type YearEndTextKey = keyof typeof YEAR_END_TEXT;
export type YearEndT = UxT<YearEndTextKey>;

export function yearEndText(lookup?: UxLookup): YearEndT {
    return uxText(YEAR_END_TEXT, lookup);
}
